import Foundation

/// Markdown 解析後的區塊；閱讀器每個區塊是一列，方便用大綱跳轉
public enum MdBlock: Equatable, Sendable {
    case heading(level: Int, text: String)
    case paragraph(String)
    /// marker：有序清單的「1.」，無序為 nil；checked 為待辦清單狀態
    case listItem(depth: Int, marker: String?, text: String, checked: Bool?)
    case quote(String)
    case code(language: String, code: String)
    case math(String)
    case table(header: [String], rows: [[String]])
    case rule
    case image(alt: String, src: String)
    /// 小節小測驗：```quiz 區塊，內容是題庫 JSON（題目陣列）
    case quiz(String)

    public var isHeading: Bool { if case .heading = self { true } else { false } }
    public var isRule: Bool { if case .rule = self { true } else { false } }
}

public struct OutlineEntry: Equatable, Sendable {
    public let level: Int
    public let title: String
    public let blockIndex: Int
}

public enum Markdown {
    static let heading = Re(#"^(#{1,6})\s+(.*?)\s*#*\s*$"#)
    static let setextH1 = Re(#"^=+\s*$"#)
    static let rule = Re(#"^\s{0,3}([-*_])(\s*\1){2,}\s*$"#)
    static let bullet = Re(#"^(\s*)[-*+]\s+(.*)$"#)
    static let ordered = Re(#"^(\s*)(\d{1,3})[.)]\s+(.*)$"#)
    static let task = Re(#"^\[([ xX])]\s+(.*)$"#)
    static let fence = Re(#"^\s*(```|~~~)\s*([\w+#.-]*).*$"#)
    static let image = Re(#"^!\[([^\]]*)]\(([^)\s]+)\)$"#)
    static let tableSep = Re(#"^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$"#)

    public static func parse(_ src: String) -> [MdBlock] {
        let lines = src.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\t", with: " ")
            .components(separatedBy: "\n")
        var out: [MdBlock] = []
        var para = ""

        func flushPara() {
            if !para.isBlank { out.append(.paragraph(para.trimmed)) }
            para = ""
        }

        var i = 0
        while i < lines.count {
            let line = lines[i]
            let trimmed = line.trimmed

            // 程式碼區塊
            if let g = fence.entireGroups(line) {
                flushPara()
                let f = g[1], lang = g[2]
                var body: [String] = []
                i += 1
                while i < lines.count, !lines[i].trimmed.hasPrefix(f) { body.append(lines[i]); i += 1 }
                i += 1
                let code = body.joined(separator: "\n").replacingOccurrences(of: #"\s+$"#, with: "", options: .regularExpression)
                out.append(lang.lowercased() == "quiz" ? .quiz(code) : .code(language: lang, code: code))
                continue
            }

            // 數學區塊 $$ ... $$
            if trimmed.hasPrefix("$$") {
                flushPara()
                let first = trimmed.removingPrefix("$$")
                if first.hasSuffix("$$"), first.count >= 2 {
                    out.append(.math(first.removingSuffix("$$").trimmed)); i += 1; continue
                }
                var body = [first]
                i += 1
                while i < lines.count, !lines[i].trimmed.hasSuffix("$$") { body.append(lines[i]); i += 1 }
                if i < lines.count { body.append(lines[i].trimmed.removingSuffix("$$")) }
                i += 1
                out.append(.math(body.joined(separator: "\n").trimmed))
                continue
            }

            if trimmed.isEmpty { flushPara(); i += 1; continue }

            if let g = heading.entireGroups(trimmed) {
                flushPara()
                out.append(.heading(level: g[1].count, text: g[2]))
                i += 1; continue
            }

            // Setext 標題：上一行是段落、這一行是 ===（不支援 ---，LLM 常把 --- 當分隔線緊接在段落後）
            if !para.isBlank, !para.contains("\n"), setextH1.matches(trimmed) {
                let text = para.trimmed
                para = ""
                out.append(.heading(level: 1, text: text))
                i += 1; continue
            }

            if rule.matches(line) { flushPara(); out.append(.rule); i += 1; continue }

            if let g = image.entireGroups(trimmed) {
                flushPara(); out.append(.image(alt: g[1], src: g[2])); i += 1; continue
            }

            // 表格：本行有 | 且下一行是分隔線
            if trimmed.contains("|"), i + 1 < lines.count, tableSep.matches(lines[i + 1]) {
                flushPara()
                let header = splitRow(trimmed)
                var rows: [[String]] = []
                i += 2
                while i < lines.count, lines[i].trimmed.contains("|"), !lines[i].isBlank {
                    let r = splitRow(lines[i].trimmed)
                    rows.append((0..<header.count).map { $0 < r.count ? r[$0] : "" })
                    i += 1
                }
                out.append(.table(header: header, rows: rows))
                continue
            }

            if trimmed.hasPrefix(">") {
                flushPara()
                var body: [String] = []
                while i < lines.count, lines[i].trimmed.hasPrefix(">") {
                    body.append(lines[i].trimmed.removingPrefix(">").removingPrefix(" "))
                    i += 1
                }
                out.append(.quote(body.joined(separator: "\n").trimmed))
                continue
            }

            let b = bullet.entireGroups(line)
            let o = ordered.entireGroups(line)
            if b != nil || o != nil {
                flushPara()
                let indent = (b ?? o!)[1].count
                var text = b?[2] ?? o![3]
                let marker = o.map { "\($0[2])." }
                var checked: Bool? = nil
                if let t = task.entireGroups(text) { checked = t[1] != " "; text = t[2] }
                // 接續行（縮排且非新清單項）併入同一項
                i += 1
                while i < lines.count, !lines[i].isBlank,
                      bullet.entireGroups(lines[i]) == nil, ordered.entireGroups(lines[i]) == nil,
                      lines[i].hasPrefix("  "), !lines[i].trimmed.hasPrefix("```") {
                    text += " " + lines[i].trimmed; i += 1
                }
                out.append(.listItem(depth: min(indent / 2, 5), marker: marker, text: text, checked: checked))
                continue
            }

            // 一般段落（保留換行：單一換行通常是 LLM 刻意分行）
            if !para.isEmpty { para += "\n" }
            para += trimmed
            i += 1
        }
        flushPara()
        return out
    }

    static func splitRow(_ row: String) -> [String] {
        var r = row.trimmed
        if r.hasPrefix("|") { r.removeFirst() }
        if r.hasSuffix("|") { r.removeLast() }
        return Re(#"(?<!\\)\|"#).split(r).map { $0.trimmed.replacingOccurrences(of: "\\|", with: "|") }
    }

    public static func outline(_ blocks: [MdBlock]) -> [OutlineEntry] {
        blocks.enumerated().compactMap { idx, b in
            if case let .heading(level, text) = b { return OutlineEntry(level: level, title: plainText(text), blockIndex: idx) }
            return nil
        }
    }

    /// 去掉行內標記，用於大綱與標題
    public static func plainText(_ s: String) -> String {
        var t = Re(#"\[([^\]]*)]\([^)]*\)"#).replace(s, with: "$1")
        t = Re(#"(\*\*|__|~~|`)"#).replace(t, with: "")
        t = Re(#"(?<![\w*])[*_](\S(?:.*?\S)?)[*_](?![\w*])"#).replace(t, with: "$1")
        return t.trimmed
    }

    /// 用第一個標題當筆記名稱，沒有就用第一行
    public static func guessTitle(_ src: String) -> String {
        let h = parse(src).lazy.compactMap { b -> String? in if case let .heading(_, t) = b { t } else { nil } }.first
        let t = h ?? src.components(separatedBy: "\n").map(\.trimmed).first { !$0.isEmpty } ?? ""
        let p = String(plainText(t).prefix(60))
        return p.isBlank ? "未命名筆記" : p
    }
}

/// 行內樣式片段：粗體、斜體、刪除線、行內程式碼、行內數學、連結
public struct InlineSpan: Equatable, Sendable {
    public enum Style: Equatable, Sendable { case plain, bold, italic, strike, code, math, link(String) }
    public let text: String
    public let styles: [Style]
}

public enum Inline {
    /// 把一行 Markdown 拆成樣式片段（畫面層再轉成 AttributedString）
    public static func spans(_ s: String) -> [InlineSpan] {
        var out: [InlineSpan] = []
        parse(Array(s), styles: [], into: &out)
        // 合併相鄰同樣式
        var merged: [InlineSpan] = []
        for sp in out where !sp.text.isEmpty {
            if let last = merged.last, last.styles == sp.styles {
                merged[merged.count - 1] = InlineSpan(text: last.text + sp.text, styles: sp.styles)
            } else { merged.append(sp) }
        }
        return merged
    }

    private static func find(_ c: [Character], _ token: [Character], from: Int) -> Int? {
        guard token.count <= c.count else { return nil }
        var i = from
        while i + token.count <= c.count {
            if Array(c[i..<i + token.count]) == token { return i }
            i += 1
        }
        return nil
    }

    private static func parse(_ c: [Character], styles: [InlineSpan.Style], into out: inout [InlineSpan]) {
        var buf = ""
        var i = 0
        func flush() { if !buf.isEmpty { out.append(InlineSpan(text: buf, styles: styles)); buf = "" } }
        while i < c.count {
            let ch = c[i]
            if ch == "\\", i + 1 < c.count, "*_`$~[]\\".contains(c[i + 1]) { buf.append(c[i + 1]); i += 2; continue }
            if ch == "`", let end = find(c, ["`"], from: i + 1) {
                flush(); out.append(InlineSpan(text: String(c[i + 1..<end]), styles: styles + [.code])); i = end + 1; continue
            }
            if ch == "$", i + 1 < c.count, c[i + 1] != " ", let end = find(c, ["$"], from: i + 1), end > i + 1, c[end - 1] != " " {
                flush(); out.append(InlineSpan(text: String(c[i + 1..<end]), styles: styles + [.math])); i = end + 1; continue
            }
            var matched = false
            for (tok, st) in [(["*", "*"], InlineSpan.Style.bold), (["_", "_"], .bold), (["~", "~"], .strike)] as [([Character], InlineSpan.Style)] {
                if i + 1 < c.count, Array(c[i...i + 1]) == tok, var end = find(c, tok, from: i + 2), end > i + 2 {
                    // 「***」結尾：最後兩個才是粗體的結束（前一個屬於內層斜體）
                    while end + 2 < c.count, c[end + 2] == tok[0] { end += 1 }
                    flush(); parse(Array(c[i + 2..<end]), styles: styles + [st], into: &out); i = end + 2
                    matched = true
                    break
                }
            }
            if matched { continue }
            if (ch == "*" || ch == "_"), i + 1 < c.count, c[i + 1] != " ", c[i + 1] != ch,
               ch == "*" || i == 0 || !(c[i - 1].isLetter || c[i - 1].isNumber),
               let end = find(c, [ch], from: i + 1), end > i + 1, c[end - 1] != " " {
                flush(); parse(Array(c[i + 1..<end]), styles: styles + [.italic], into: &out); i = end + 1; continue
            }
            if ch == "[", let close = find(c, ["]", "("], from: i + 1), let end = find(c, [")"], from: close + 2) {
                flush()
                let url = String(c[close + 2..<end])
                parse(Array(c[i + 1..<close]), styles: styles + [.link(url)], into: &out)
                i = end + 1; continue
            }
            buf.append(ch); i += 1
        }
        flush()
    }
}
