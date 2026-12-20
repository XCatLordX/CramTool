import Foundation

/// 寬鬆 JSON 值。物件保留鍵的順序。
public indirect enum JSONValue: Equatable, Sendable {
    case object([(String, JSONValue)])
    case array([JSONValue])
    case string(String)
    /// raw = 原始數字文字（判斷是否為整數）
    case number(Double, raw: String)
    case bool(Bool)
    case null

    public static func == (a: JSONValue, b: JSONValue) -> Bool {
        switch (a, b) {
        case let (.object(x), .object(y)): x.count == y.count && zip(x, y).allSatisfy { $0.0 == $1.0 && $0.1 == $1.1 }
        case let (.array(x), .array(y)): x == y
        case let (.string(x), .string(y)): x == y
        case let (.number(x, _), .number(y, _)): x == y
        case let (.bool(x), .bool(y)): x == y
        case (.null, .null): true
        default: false
        }
    }

    public subscript(key: String) -> JSONValue? {
        if case let .object(pairs) = self { return pairs.first { $0.0 == key }?.1 }
        return nil
    }

    public var objectPairs: [(String, JSONValue)]? { if case let .object(p) = self { p } else { nil } }
    public var arrayValue: [JSONValue]? { if case let .array(a) = self { a } else { nil } }
    public var isNull: Bool { if case .null = self { true } else { false } }
    public var boolValue: Bool? { if case let .bool(b) = self { b } else { nil } }
    public var isString: Bool { if case .string = self { true } else { false } }

    /// 原始值的文字內容（字串、數字、布林）；物件與陣列為 nil
    public var content: String? {
        switch self {
        case let .string(s): s
        case let .number(_, raw): raw
        case let .bool(b): b ? "true" : "false"
        default: nil
        }
    }

    public var intValue: Int? {
        if case let .number(d, _) = self, d == d.rounded(), abs(d) < 1e15 { return Int(d) }
        return nil
    }
}

public struct JSONSyntaxError: Error, CustomStringConvertible {
    public let description: String
}

/// 容忍 LLM 常見錯誤的 JSON 讀取器：多餘的結尾逗號、// 與 /* */ 註解、單引號字串、
/// 沒有引號的鍵、字串內直接換行。
public struct LenientJSON {
    private let s: [Unicode.Scalar]
    private var i = 0

    public static func parse(_ text: String) throws -> JSONValue {
        var p = LenientJSON(s: Array(text.unicodeScalars))
        p.skipWS()
        let v = try p.value()
        p.skipWS()
        if p.i < p.s.count { throw JSONSyntaxError(description: "第 \(p.i) 個字元之後還有多餘內容") }
        return v
    }

    private init(s: [Unicode.Scalar]) { self.s = s }

    private var peek: Unicode.Scalar? { i < s.count ? s[i] : nil }

    private mutating func skipWS() {
        while i < s.count {
            let c = s[i]
            if c == " " || c == "\n" || c == "\r" || c == "\t" || c == "\u{FEFF}" || c == "\u{00A0}" { i += 1; continue }
            if c == "/", i + 1 < s.count, s[i + 1] == "/" {
                while i < s.count, s[i] != "\n" { i += 1 }
                continue
            }
            if c == "/", i + 1 < s.count, s[i + 1] == "*" {
                i += 2
                while i + 1 < s.count, !(s[i] == "*" && s[i + 1] == "/") { i += 1 }
                i = min(i + 2, s.count)
                continue
            }
            break
        }
    }

    private func error(_ msg: String) -> JSONSyntaxError { JSONSyntaxError(description: "\(msg)（位置 \(i)）") }

    private mutating func value() throws -> JSONValue {
        guard let c = peek else { throw error("內容意外結束") }
        switch c {
        case "{": return try object()
        case "[": return try array()
        case "\"", "'": return .string(try string())
        case "t", "f", "n":
            if match("true") { return .bool(true) }
            if match("false") { return .bool(false) }
            if match("null") { return .null }
            throw error("無法辨識的值")
        default:
            if c == "-" || c == "+" || ("0"..."9").contains(c) || c == "." { return try number() }
            throw error("無法辨識的字元「\(Character(c))」")
        }
    }

    private mutating func match(_ word: String) -> Bool {
        let w = Array(word.unicodeScalars)
        guard i + w.count <= s.count, Array(s[i..<i + w.count]) == w else { return false }
        if i + w.count < s.count, isIdent(s[i + w.count]) { return false }
        i += w.count
        return true
    }

    private func isIdent(_ c: Unicode.Scalar) -> Bool {
        c == "_" || c == "$" || CharacterSet.alphanumerics.contains(c) || c.value > 0x7F
    }

    private mutating func number() throws -> JSONValue {
        let start = i
        while let c = peek, "+-0123456789.eE".unicodeScalars.contains(c) { i += 1 }
        var raw = String(String.UnicodeScalarView(s[start..<i]))
        if raw.hasPrefix("+") { raw.removeFirst() }
        guard let d = Double(raw) else { throw error("數字格式錯誤") }
        return .number(d, raw: raw)
    }

    private mutating func string() throws -> String {
        let quote = s[i]
        i += 1
        var out = String.UnicodeScalarView()
        while i < s.count {
            let c = s[i]
            if c == quote { i += 1; return String(out) }
            if c == "\\" {
                i += 1
                guard i < s.count else { break }
                let e = s[i]
                switch e {
                case "n": out.append("\n")
                case "t": out.append("\t")
                case "r": out.append("\r")
                case "b": out.append("\u{08}")
                case "f": out.append("\u{0C}")
                case "u":
                    guard i + 4 < s.count, let v = UInt32(String(String.UnicodeScalarView(s[i + 1...i + 4])), radix: 16) else {
                        throw error("\\u 跳脫格式錯誤")
                    }
                    i += 4
                    // UTF-16 代理對
                    if (0xD800...0xDBFF).contains(v), i + 6 < s.count, s[i + 1] == "\\", s[i + 2] == "u",
                       let lo = UInt32(String(String.UnicodeScalarView(s[i + 3...i + 6])), radix: 16), (0xDC00...0xDFFF).contains(lo) {
                        i += 6
                        if let u = Unicode.Scalar(0x10000 + ((v - 0xD800) << 10) + (lo - 0xDC00)) { out.append(u) }
                    } else if let u = Unicode.Scalar(v) {
                        out.append(u)
                    }
                default: out.append(e) // \" \\ \/ \' 以及其他：保留字元本身
                }
                i += 1
                continue
            }
            out.append(c)
            i += 1
        }
        throw error("字串沒有結尾引號")
    }

    private mutating func key() throws -> String {
        if let c = peek, c == "\"" || c == "'" { return try string() }
        let start = i
        while let c = peek, isIdent(c) { i += 1 }
        if start == i { throw error("物件的鍵格式錯誤") }
        return String(String.UnicodeScalarView(s[start..<i]))
    }

    private mutating func object() throws -> JSONValue {
        i += 1
        var pairs: [(String, JSONValue)] = []
        while true {
            skipWS()
            guard let c = peek else { throw error("物件沒有結尾") }
            if c == "}" { i += 1; return .object(pairs) }
            let k = try key()
            skipWS()
            guard peek == ":" else { throw error("鍵「\(k)」後面缺少冒號") }
            i += 1
            skipWS()
            pairs.append((k, try value()))
            skipWS()
            if peek == "," { i += 1; continue }
            if peek == "}" { i += 1; return .object(pairs) }
            throw error("物件中缺少逗號")
        }
    }

    private mutating func array() throws -> JSONValue {
        i += 1
        var items: [JSONValue] = []
        while true {
            skipWS()
            guard let c = peek else { throw error("陣列沒有結尾") }
            if c == "]" { i += 1; return .array(items) }
            items.append(try value())
            skipWS()
            if peek == "," { i += 1; continue }
            if peek == "]" { i += 1; return .array(items) }
            throw error("陣列中缺少逗號")
        }
    }
}
