import Foundation

/// 選項洗牌：每次出題時把選項換到不同位置，避免「背位置」而不是背內容。
///
/// 順序以「顯示位置 → 原始索引」表示：order[display] = original。
/// 作答、批改一律使用原始索引，只有畫面上的字母跟著顯示位置走。
public enum OptionShuffle {
    /// 會指涉其他選項的寫法（例如「以上皆是」），打亂後意思會跑掉，這類題目維持原順序
    static let refersToOthers = Re(
        "以上\\s*(皆|都|均|全|所述|選項|各項|說法)|上述\\s*(皆|都|均|全|選項|各項|說法)|皆是|皆非|皆正確|皆錯誤|全部正確|全部錯誤|"
            + "all of the above|none of the above|both of the above|neither of the above",
        ignoreCase: true)
    /// 「A 和 B」「選項 C」這類直接點名其他選項字母的寫法（只認大寫，避免誤判一般英文）
    static let namesLetter = Re("(?<![A-Za-z])[A-H]\\s*[和與及、,，&]\\s*[A-H](?![A-Za-z])|選項\\s*[A-H](?![A-Za-z])|both [A-H] and [A-H]")

    public static func canShuffle(_ options: [String]) -> Bool {
        options.count >= 2 && !options.contains { refersToOthers.contains($0) || namesLetter.contains($0) }
    }

    /// 產生新的顯示順序。可以打亂時保證與 avoid（預設為原始順序）不同。
    public static func order<G: RandomNumberGenerator>(_ options: [String], using rng: inout G, avoid: [Int]? = nil) -> [Int] {
        let identity = Array(options.indices)
        guard canShuffle(options) else { return identity }
        let bad = avoid ?? identity
        for _ in 0..<20 {
            let o = identity.shuffled(using: &rng)
            if o != bad { return o }
        }
        // 保底：整體往後輪轉一格，必定與原順序不同
        return Array(identity.dropFirst()) + [identity[0]]
    }

    public static func order(_ options: [String], avoid: [Int]? = nil) -> [Int] {
        var g = SystemRandomNumberGenerator()
        return order(options, using: &g, avoid: avoid)
    }

    /// 原始索引 → 顯示字母（A、B、C…）
    public static func displayLetter(_ original: Int, _ order: [Int]?) -> String {
        let display = order?.firstIndex(of: original) ?? original
        return String(UnicodeScalar(UInt8(65 + display)))
    }

    /// 解析裡常會寫「(B) 錯在…」「選項 C」「答案是 A」，選項換位置後要把字母一起換掉。
    public static func remapLetters(_ text: String, _ order: [Int]?, optionCount: Int) -> String {
        guard let order, order != Array(order.indices) else { return text }
        func map(_ c: Character) -> String {
            let up = Character(c.uppercased())
            guard let v = up.asciiValue, v >= 65, Int(v) - 65 < optionCount else { return String(c) }
            return displayLetter(Int(v) - 65, order)
        }
        // 1) 括號：(A)、（A）
        var out = Re("([(（])([A-Ha-h])([)）])").replace(text) { g in g[1] + map(Character(g[2])) + g[3] }
        // 2) 「選項 A」「選 A」「答案是 A」「答案：A、C」
        out = Re("((?:選項|選|答案(?:是|為|應為|應該是)?)[:：]?\\s*)([A-H](?:\\s*[、,，和與及/]\\s*[A-H])*)(?![A-Za-z])").replace(out) { g in
            g[1] + g[2].map { ("A"..."H").contains(String($0)) ? map($0) : String($0) }.joined()
        }
        // 3) 「A 選項」
        out = Re("(?<![A-Za-z])([A-H])(\\s*選項)").replace(out) { g in map(Character(g[1])) + g[2] }
        return out
    }
}
