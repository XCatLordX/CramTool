import Foundation

/// 課程式分頁的一頁（一個小節）
public struct LessonPage: Equatable, Sendable {
    /// 頁面標題（小節名稱），也是完成紀錄的 key
    public let title: String
    /// 所屬章名（章節導讀頁本身為 nil）
    public let chapter: String?
    /// 0 = 導讀、1 = 章、2 = 節（用於目錄縮排）
    public let depth: Int
    public let blocks: [MdBlock]
}

/// 課程式分頁：把一篇筆記依標題切成一頁一頁的小節（規則與 Android 版相同）。
///  - 有「###」就以 ### 為一節；否則以「##」為一節；都沒有就整篇一頁。
///  - 章標題底下有導覽文字就自成「章節導讀」頁；沒有內容則併到下一頁最上方。
///  - 「#」課程標題與開頭簡介合成「導讀」頁；小節前後的分隔線會被去掉。
public enum Lesson {
    public static let introTitle = "導讀"

    public static func paginate(_ blocks: [MdBlock]) -> [LessonPage] {
        let levels = Set(blocks.compactMap { b -> Int? in if case let .heading(l, _) = b { l } else { nil } })
        let split: Int
        if levels.contains(3) { split = 3 } else if levels.contains(2) { split = 2 } else {
            return [LessonPage(title: firstHeading(blocks) ?? introTitle, chapter: nil, depth: 0, blocks: trimRules(blocks))]
        }
        let chapterLevel = split - 1

        var pages: [LessonPage] = []
        var cur: [MdBlock] = []
        var curTitle = introTitle
        var curChapter: String? = nil
        var curDepth = 0
        var chapter: String? = nil

        func hasContent(_ bs: [MdBlock]) -> Bool { bs.contains { !$0.isHeading && !$0.isRule } }

        func flush(force: Bool = false) -> [MdBlock] {
            if !force && !hasContent(cur) { return cur.filter(\.isHeading) }
            pages.append(LessonPage(title: curTitle, chapter: curChapter, depth: curDepth, blocks: trimRules(cur)))
            return []
        }

        for b in blocks {
            if case let .heading(level, text) = b, (2...split).contains(level) {
                let carry = flush()
                let title = Markdown.plainText(text)
                if level < split && level >= 2 && chapterLevel >= 2 {
                    chapter = title
                    curTitle = title; curChapter = nil; curDepth = 1
                } else {
                    curTitle = title; curChapter = chapter; curDepth = chapterLevel >= 2 ? 2 : 1
                }
                cur = carry + [b]
            } else {
                cur.append(b)
            }
        }
        if !cur.isEmpty { _ = flush(force: pages.isEmpty || hasContent(cur)) }
        return pages.isEmpty ? [LessonPage(title: introTitle, chapter: nil, depth: 0, blocks: [])] : pages
    }

    static func firstHeading(_ blocks: [MdBlock]) -> String? {
        for b in blocks { if case let .heading(_, t) = b { return Markdown.plainText(t) } }
        return nil
    }

    static func trimRules(_ bs: [MdBlock]) -> [MdBlock] {
        var r = Array(bs.drop(while: \.isRule))
        while r.last?.isRule == true { r.removeLast() }
        return r
    }

    /// LLM 常把整篇包在 ```markdown … ``` 裡，去掉外層 fence
    public static func stripOuterFence(_ text: String) -> String {
        guard let g = Re("^```(?:markdown|md|Markdown)?[ \\t]*\\n([\\s\\S]*?)\\n?```$").firstGroups(text.trimmed) else { return text }
        return g[1]
    }

    /// 「繼續」接續貼上：去掉原文結尾的「（未完…）」提示，再接上新內容
    public static func appendContinuation(_ existing: String, _ addition: String) -> String {
        var lines = existing.replacingOccurrences(of: #"\s+$"#, with: "", options: .regularExpression).components(separatedBy: "\n")
        while let l = lines.last, l.isBlank || l.contains("未完") { lines.removeLast() }
        let kept = lines.joined(separator: "\n")
        let add = stripOuterFence(addition).trimmed
        return kept.isBlank ? add : "\(kept)\n\n\(add)"
    }
}

/// 一個小節的小測驗
public struct SectionQuiz: Sendable {
    public let section: String
    public let questions: [ParsedQuestion]
    public let warnings: [String]
}

public enum NoteQuiz {
    /// 從筆記內容找出各小節的小測驗（章節 = 小節標題）
    public static func extract(_ content: String) -> [SectionQuiz] {
        Lesson.paginate(Markdown.parse(content)).compactMap { p in
            let raws = p.blocks.compactMap { b -> String? in if case let .quiz(r) = b { r } else { nil } }
            if raws.isEmpty { return nil }
            var qs: [ParsedQuestion] = [], warn: [String] = []
            for raw in raws {
                do {
                    let r = try QuestionParser.parse(raw)
                    qs += r.questions; warn += r.warnings
                } catch {
                    warn.append("「\(p.title)」的小測驗格式錯誤：\((error as? ParseError)?.message ?? "\(error)")")
                }
            }
            return SectionQuiz(section: p.title, questions: qs.map { var q = $0; q.chapter = p.title; return q }, warnings: warn)
        }
    }
}
