import Foundation

/// NSRegularExpression 的小包裝（Linux 與 iOS 行為一致）
public struct Re: @unchecked Sendable {
    public let ns: NSRegularExpression

    public init(_ pattern: String, ignoreCase: Bool = false) {
        // 樣式都寫在程式裡，錯了就是程式錯誤
        ns = try! NSRegularExpression(pattern: pattern, options: ignoreCase ? [.caseInsensitive] : [])
    }

    private func range(_ s: String) -> NSRange { NSRange(s.startIndex..., in: s) }

    public func matches(_ s: String) -> Bool {
        guard let m = ns.firstMatch(in: s, range: range(s)) else { return false }
        return m.range.location == 0 && m.range.length == (s as NSString).length
    }

    public func contains(_ s: String) -> Bool { ns.firstMatch(in: s, range: range(s)) != nil }

    /// 第一個符合處的各群組（0 = 整體）；未參與的群組為空字串
    public func firstGroups(_ s: String) -> [String]? {
        guard let m = ns.firstMatch(in: s, range: range(s)) else { return nil }
        return groups(m, in: s)
    }

    /// 整串完全符合時的群組
    public func entireGroups(_ s: String) -> [String]? {
        guard let m = ns.firstMatch(in: s, range: range(s)),
              m.range.location == 0, m.range.length == (s as NSString).length else { return nil }
        return groups(m, in: s)
    }

    /// 第一個符合處的 UTF-16 範圍
    public func firstRange(_ s: String) -> Range<String.Index>? {
        guard let m = ns.firstMatch(in: s, range: range(s)) else { return nil }
        return Range(m.range, in: s)
    }

    func groups(_ m: NSTextCheckingResult, in s: String) -> [String] {
        (0..<m.numberOfRanges).map { k in
            let r = m.range(at: k)
            guard r.location != NSNotFound, let rr = Range(r, in: s) else { return "" }
            return String(s[rr])
        }
    }

    public func replace(_ s: String, with template: String) -> String {
        ns.stringByReplacingMatches(in: s, range: range(s), withTemplate: template)
    }

    /// 用閉包取代每個符合處（參數為群組陣列）
    public func replace(_ s: String, _ transform: ([String]) -> String) -> String {
        let ms = ns.matches(in: s, range: range(s))
        if ms.isEmpty { return s }
        var out = ""
        var last = s.startIndex
        for m in ms {
            guard let r = Range(m.range, in: s) else { continue }
            out += s[last..<r.lowerBound]
            out += transform(groups(m, in: s))
            last = r.upperBound
        }
        out += s[last...]
        return out
    }

    public func split(_ s: String) -> [String] {
        var parts: [String] = []
        var last = s.startIndex
        for m in ns.matches(in: s, range: range(s)) {
            guard let r = Range(m.range, in: s) else { continue }
            parts.append(String(s[last..<r.lowerBound]))
            last = r.upperBound
        }
        parts.append(String(s[last...]))
        return parts
    }
}

extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    var isBlank: Bool { trimmed.isEmpty }
    func removingPrefix(_ p: String) -> String { hasPrefix(p) ? String(dropFirst(p.count)) : self }
    func removingSuffix(_ p: String) -> String { hasSuffix(p) ? String(dropLast(p.count)) : self }
}
