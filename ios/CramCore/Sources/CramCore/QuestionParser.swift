import Foundation

public struct ParsedQuestion: Equatable, Sendable {
    public var chapter: String
    public var type: QuestionType
    public var stem: String
    public var options: [String]
    public var answers: [String]
    public var explanation: String
}

public struct ParseResult: Sendable {
    public var bankName: String?
    public var description: String
    public var questions: [ParsedQuestion]
    public var warnings: [String]
    /// 內容被截斷（例如剪貼簿或 LLM 輸出長度限制），只救回完整的題目
    public var truncated: Bool = false
}

public struct ParseError: Error, LocalizedError, Equatable {
    public let message: String
    public init(_ m: String) { message = m }
    public var errorDescription: String? { message }
}

/// 寬鬆的題庫 JSON 解析器，盡量容忍 LLM 輸出的各種格式差異（與 Android 版規則相同）：
///  - 外層包了 ```json ... ``` 或前後有說明文字
///  - 根節點是物件（含 questions）或直接是陣列
///  - 欄位名稱中英文皆可（question / stem / 題目 …）
///  - 選項帶 "A. " "(B)" 前綴、或以 {"A": "...", "B": "..."} 物件表示
///  - 答案用字母、字母字串（"AC"）、選項原文、數字索引、布林值表示
public enum QuestionParser {
    public static let defaultChapter = "未分類"
    public static let trueFalseOptions = ["正確 (O)", "錯誤 (X)"]

    static let bankKeys = ["bank", "title", "name", "subject", "題庫", "科目"]
    static let descKeys = ["description", "desc", "說明"]
    static let listKeys = ["questions", "items", "data", "題目"]
    static let stemKeys = ["question", "stem", "q", "text", "prompt", "題目", "題幹"]
    static let optionKeys = ["options", "choices", "option", "選項"]
    static let answerKeys = ["answer", "answers", "correct", "correct_answer", "correctAnswer", "答案"]
    static let indexKeys = ["answerIndex", "answer_index", "correct_index", "correctIndex"]
    static let typeKeys = ["type", "question_type", "questionType", "kind", "題型"]
    static let chapterKeys = ["chapter", "section", "topic", "unit", "category", "章節", "範圍", "單元"]
    static let explainKeys = ["explanation", "analysis", "reason", "rationale", "solution", "解析", "詳解", "說明"]

    static let optionPrefix = Re(#"^\s*[(（\[]?\s*([A-Za-z])\s*[)）\].、:：．]\s*"#)

    public static func parse(_ raw: String) throws -> ParseResult {
        let root: JSONValue
        do {
            root = try LenientJSON.parse(try extractJSON(raw))
        } catch {
            // 整份解析失敗：多半是內容被截斷，嘗試救回完整的題目
            if let r = salvage(raw) { return r }
            if let e = error as? ParseError { throw e }
            throw ParseError("無法解析 JSON：\(error)")
        }

        var meta: JSONValue? = nil
        let list: [JSONValue]
        switch root {
        case let .array(a): list = a
        case .object:
            guard let a = listKeys.lazy.compactMap({ root[$0]?.arrayValue }).first ?? chaptersAsArray(root) else {
                throw ParseError("找不到題目陣列（請使用 \"questions\": [...]）")
            }
            meta = root; list = a
        default: throw ParseError("JSON 根節點必須是物件或陣列")
        }

        var warnings: [String] = []
        var questions: [ParsedQuestion] = []
        for (i, el) in list.enumerated() {
            guard case .object = el else { warnings.append("第 \(i + 1) 題：不是物件，已略過"); continue }
            do { questions.append(try parseQuestion(el)) } catch let e as ParseError {
                warnings.append("第 \(i + 1) 題：\(e.message)，已略過")
            }
        }
        if questions.isEmpty {
            throw ParseError("沒有可匯入的題目" + (warnings.isEmpty ? "" : "\n" + warnings.joined(separator: "\n")))
        }
        return ParseResult(
            bankName: meta.flatMap { str($0, bankKeys) }.flatMap { $0.isBlank ? nil : $0 },
            description: meta.flatMap { str($0, descKeys) } ?? "",
            questions: questions, warnings: warnings)
    }

    /// 截斷救援：找到題目陣列後，逐一取出「括號完整配對」的題目物件分別解析，遇到不完整的最後一題就停止。
    static func salvage(_ raw: String) -> ParseResult? {
        let s = Array(raw.removingPrefix("\u{FEFF}"))
        let str = String(s)
        // 找題目陣列的起點：優先找 "questions": [，否則第一個 [
        let keyRe = Re("\"(?:" + listKeys.joined(separator: "|") + ")\"\\s*:\\s*\\[")
        var arrStart: Int
        if let r = keyRe.firstRange(str) {
            arrStart = str.distance(from: str.startIndex, to: r.upperBound) - 1
        } else if let k = s.firstIndex(of: "[") {
            arrStart = k
        } else { return nil }
        var objects: [String] = []
        var depth = 0, inStr = false, esc = false, objStart = -1
        var i = arrStart + 1
        loop: while i < s.count {
            let c = s[i]
            if inStr {
                if esc { esc = false } else if c == "\\" { esc = true } else if c == "\"" { inStr = false }
            } else {
                switch c {
                case "\"": inStr = true
                case "{": if depth == 0 { objStart = i }; depth += 1
                case "}":
                    depth -= 1
                    if depth == 0, objStart >= 0 { objects.append(String(s[objStart...i])); objStart = -1 }
                case "]": if depth == 0 { break loop }
                default: break
                }
            }
            i += 1
        }
        let truncated = i >= s.count
        var warnings: [String] = []
        var questions: [ParsedQuestion] = []
        for (idx, text) in objects.enumerated() {
            guard let obj = try? LenientJSON.parse(text), case .object = obj else {
                warnings.append("第 \(idx + 1) 題：格式錯誤，已略過"); continue
            }
            do { questions.append(try parseQuestion(obj)) } catch let e as ParseError {
                warnings.append("第 \(idx + 1) 題：\(e.message)，已略過")
            } catch {}
        }
        if questions.isEmpty { return nil }
        if truncated { warnings.append("內容在第 \(objects.count + 1) 題被截斷，已救回前 \(questions.count) 題") }
        let head = String(s[0..<arrStart])
        func header(_ keys: [String]) -> String? {
            for k in keys {
                if let g = Re("\"\(k)\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"").firstGroups(head) {
                    if case let .string(v)? = try? LenientJSON.parse("\"\(g[1])\"") { return v }
                    return g[1]
                }
            }
            return nil
        }
        return ParseResult(
            bankName: header(bankKeys).flatMap { $0.isBlank ? nil : $0 },
            description: header(descKeys) ?? "",
            questions: questions, warnings: warnings, truncated: truncated)
    }

    /// 合併多段匯入結果（分批貼上時用）：題目文字相同的視為重複，略過。回傳合併結果與重複題數。
    public static func merge(_ a: ParseResult, _ b: ParseResult) -> (ParseResult, Int) {
        var seen = Set(a.questions.map { $0.stem.trimmed })
        let added = b.questions.filter { seen.insert($0.stem.trimmed).inserted }
        var r = a
        r.bankName = a.bankName ?? b.bankName
        r.questions = a.questions + added
        r.warnings = a.warnings.filter { !$0.contains("被截斷") } + b.warnings
        r.truncated = b.truncated
        return (r, b.questions.count - added.count)
    }

    /// 支援 {"chapters":[{"name":"Ch1","questions":[...]}]} 巢狀格式，攤平並帶入章節名稱
    static func chaptersAsArray(_ root: JSONValue) -> [JSONValue]? {
        guard let chapters = (root["chapters"] ?? root["sections"] ?? root["章節"])?.arrayValue else { return nil }
        return chapters.flatMap { c -> [JSONValue] in
            guard case .object = c else { return [] }
            let name = str(c, ["name", "title", "chapter", "章節"]) ?? defaultChapter
            guard let qs = listKeys.lazy.compactMap({ c[$0]?.arrayValue }).first else { return [] }
            return qs.map { q in
                if case let .object(pairs) = q, !chapterKeys.contains(where: { k in pairs.contains { $0.0 == k } }) {
                    return .object(pairs + [("chapter", .string(name))])
                }
                return q
            }
        }
    }

    /// 從可能夾雜說明文字或 markdown code fence 的字串中取出 JSON 部分
    static func extractJSON(_ raw: String) throws -> String {
        var s = raw.trimmed.removingPrefix("\u{FEFF}")
        if let g = Re("```(?:json|JSON)?\\s*([\\s\\S]*?)```").firstGroups(s) { s = g[1].trimmed }
        guard let start = s.firstIndex(where: { $0 == "{" || $0 == "[" }) else { throw ParseError("內容中找不到 JSON") }
        let close: Character = s[start] == "{" ? "}" : "]"
        guard let end = s.lastIndex(of: close), end > start else { throw ParseError("JSON 不完整（可能被截斷）") }
        return String(s[start...end])
    }

    static func parseQuestion(_ o: JSONValue) throws -> ParsedQuestion {
        guard let stem = str(o, stemKeys)?.trimmed, !stem.isEmpty else { throw ParseError("缺少題目文字") }

        let rawOptions = parseOptions(optionKeys.lazy.compactMap { o[$0] }.first)
        let options = stripOptionPrefixes(rawOptions)
        let answerEl = answerKeys.lazy.compactMap { k in o[k].flatMap { $0.isNull ? nil : $0 } }.first
        let indexEl = indexKeys.lazy.compactMap { o[$0] }.first
        let explicitType = str(o, typeKeys).flatMap(mapType)

        let type = explicitType ?? inferType(options, answerEl)
        let chapter = str(o, chapterKeys)?.trimmed.nonEmpty ?? defaultChapter
        let explanation = str(o, explainKeys)?.trimmed ?? ""

        switch type {
        case .trueFalse:
            guard let v = answerEl.flatMap(toBool) else { throw ParseError("是非題答案無法判讀") }
            return ParsedQuestion(chapter: chapter, type: type, stem: stem, options: trueFalseOptions,
                                  answers: [v ? "0" : "1"], explanation: explanation)
        case .single, .multiple:
            if options.count < 2 { throw ParseError("選擇題至少需要 2 個選項") }
            let idx: Set<Int>
            if let ie = indexEl { idx = toIndices(ie, options, zeroBasedNumbers: true) }
            else if let ae = answerEl { idx = toIndices(ae, options, zeroBasedNumbers: nil) }
            else { throw ParseError("缺少答案") }
            if idx.isEmpty { throw ParseError("答案無法對應到任何選項") }
            let finalType: QuestionType
            if explicitType == nil { finalType = idx.count > 1 ? .multiple : .single }
            else if type == .single && idx.count > 1 { finalType = .multiple }
            else { finalType = type }
            return ParsedQuestion(chapter: chapter, type: finalType, stem: stem, options: options,
                                  answers: idx.sorted().map(String.init), explanation: explanation)
        case .fill, .short:
            var ans: [String] = []
            switch answerEl {
            case let .array(a)?: ans = a.compactMap { $0.content?.trimmed }
            case let v?: ans = v.content.map { [$0.trimmed] } ?? []
            case nil: break
            }
            ans = ans.filter { !$0.isEmpty }
            if ans.isEmpty { throw ParseError("缺少答案") }
            return ParsedQuestion(chapter: chapter, type: type, stem: stem, options: [], answers: ans, explanation: explanation)
        }
    }

    static func parseOptions(_ el: JSONValue?) -> [String] {
        switch el {
        case let .array(a)?:
            return a.compactMap { e in
                if case .object = e { return str(e, ["text", "content", "label", "value"]) }
                return e.content
            }
        case let .object(pairs)?: // {"A": "...", "B": "..."}
            return pairs.sorted { $0.0 < $1.0 }.compactMap { $0.1.content }
        case let v?:
            return (v.content ?? "").split(separator: "\n").map { String($0).trimmed }.filter { !$0.isEmpty }
        case nil: return []
        }
    }

    /// 若所有選項皆以 A. B. C. … 依序開頭，就把前綴拿掉
    static func stripOptionPrefixes(_ options: [String]) -> [String] {
        if options.isEmpty { return options }
        let all = options.enumerated().allSatisfy { i, s in
            guard let g = optionPrefix.firstGroups(s), let ch = g[1].uppercased().unicodeScalars.first else { return false }
            return ch.value == 65 + UInt32(i)
        }
        guard all else { return options.map { $0.trimmed } }
        return options.map { s in
            guard let r = optionPrefix.firstRange(s) else { return s.trimmed }
            return String(s[r.upperBound...]).trimmed
        }
    }

    static func mapType(_ t: String) -> QuestionType? {
        let s = Re("[\\s_\\-]").replace(t.lowercased(), with: "")
        if ["single", "singlechoice", "mcq", "choice", "multiplechoice", "radio", "sc"].contains(s) || s.contains("單選") { return .single }
        if ["multiple", "multi", "multiselect", "multiplechoicemultiple", "checkbox", "multianswer", "mc", "multipleanswer", "multipleselect"].contains(s)
            || s.contains("多選") || s.contains("複選") { return .multiple }
        if ["truefalse", "tf", "boolean", "bool", "judge", "yesno"].contains(s) || s.contains("是非") || s.contains("判斷") { return .trueFalse }
        if ["fill", "blank", "fillin", "fillintheblank", "fillblank", "cloze"].contains(s) || s.contains("填空") { return .fill }
        if ["short", "shortanswer", "essay", "open", "openended", "text"].contains(s) || s.contains("簡答") || s.contains("問答") || s.contains("申論") { return .short }
        return nil
    }

    static func inferType(_ options: [String], _ answer: JSONValue?) -> QuestionType {
        if case .bool? = answer { return .trueFalse }
        if options.count >= 2 {
            var multi = false
            switch answer {
            case let .array(a)?: multi = a.count > 1
            case let v?:
                let c = (v.content ?? "").trimmed
                let letters = c.uppercased().filter { $0.isLetter }
                multi = Re("^[A-Za-z](\\s*[,，、/&]?\\s*[A-Za-z])+$").matches(c)
                    && letters.allSatisfy { ch in ch.isASCII && Int(ch.asciiValue ?? 0) - 65 < options.count && Int(ch.asciiValue ?? 0) >= 65 }
                    && !options.contains { $0.caseInsensitiveCompare(c) == .orderedSame }
            case nil: break
            }
            return multi ? .multiple : .single
        }
        if let a = answer, a.isString, toBool(a) != nil, (a.content ?? "").count <= 5 { return .trueFalse }
        let text = answer?.content ?? ""
        return text.count > 40 ? .short : .fill
    }

    static func toBool(_ el: JSONValue) -> Bool? {
        var p = el
        if case let .array(a) = el { guard let f = a.first else { return nil }; p = f }
        if case let .bool(b) = p { return b }
        guard let c = p.content else { return nil }
        switch c.trimmed.lowercased() {
        case "true", "t", "o", "○", "yes", "y", "對", "是", "正確", "√", "✓", "1": return true
        case "false", "f", "x", "×", "no", "n", "錯", "否", "錯誤", "✗", "0": return false
        default: return nil
        }
    }

    /// zeroBasedNumbers: true = 數字一律 0 起算；nil = 自動判斷（出現 0 → 0 起算；出現 size → 1 起算；否則 0 起算）
    static func toIndices(_ el: JSONValue, _ options: [String], zeroBasedNumbers: Bool?) -> Set<Int> {
        let prims: [JSONValue]
        if case let .array(a) = el { prims = a.filter { if case .object = $0 { false } else if case .array = $0 { false } else { true } } }
        else { prims = [el] }
        let n = options.count
        let numbers = prims.filter { !$0.isString }.compactMap { $0.intValue }
        let oneBased = zeroBasedNumbers == true ? false : (!numbers.contains(0) && numbers.contains(n))
        var result = Set<Int>()
        for p in prims {
            if !p.isString {
                if let v = p.intValue {
                    let k = oneBased ? v - 1 : v
                    if (0..<n).contains(k) { result.insert(k) }
                }
                continue
            }
            result.formUnion(stringToIndices((p.content ?? "").trimmed, options))
        }
        return result
    }

    static func stringToIndices(_ s: String, _ options: [String]) -> Set<Int> {
        let n = options.count
        if s.isEmpty { return [] }
        // 與選項原文完全相同
        if let exact = options.firstIndex(where: { $0.caseInsensitiveCompare(s) == .orderedSame }) { return [exact] }
        // 字母開頭但後面接選項內容，例如 "B. 堆疊"
        if let g = optionPrefix.firstGroups(s), let r = optionPrefix.firstRange(s) {
            let rest = String(s[r.upperBound...]).trimmed
            let i = Int(g[1].uppercased().unicodeScalars.first!.value) - 65
            if !rest.isEmpty, (0..<n).contains(i) { return [i] }
        }
        // 純字母：「B」「AC」「A, C」「(A)(C)」
        let up = s.uppercased()
        let letters = up.filter { $0.isLetter }
        let cleaned = Re("[\\s,，、/&()（）\\[\\]和及與]|AND").replace(up, with: "")
        if !letters.isEmpty, cleaned == letters,
           letters.allSatisfy({ $0.isASCII && ($0.asciiValue ?? 0) >= 65 && Int($0.asciiValue ?? 0) - 65 < n }) {
            return Set(letters.map { Int($0.asciiValue!) - 65 })
        }
        // 數字字串「2」視為 1 起算（人類習慣）
        if let v = Int(s), (1...max(n, 1)).contains(v), v <= n { return [v - 1] }
        // 選項內容包含
        if let c = options.firstIndex(where: { !$0.isBlank && (s.contains($0) || $0.contains(s)) }) { return [c] }
        return []
    }

    static func str(_ o: JSONValue, _ keys: [String]) -> String? {
        for k in keys {
            guard let v = o[k] else { continue }
            if let a = v.arrayValue {
                let j = a.compactMap { $0.content }.joined(separator: "\n")
                if !j.isEmpty { return j }
                continue
            }
            if case .object = v { continue }
            if let c = v.content { return c }
        }
        return nil
    }
}

extension String {
    var nonEmpty: String? { isEmpty ? nil : self }
}
