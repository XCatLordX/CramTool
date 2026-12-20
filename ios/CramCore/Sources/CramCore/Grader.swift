import Foundation

public enum Grader {
    public static func gradeChoice(_ q: Question, selected: Set<Int>) -> Bool {
        !selected.isEmpty && selected == q.correctIndices
    }

    public static func gradeFill(_ q: Question, input: String) -> Bool {
        let n = normalize(input)
        if n.isEmpty { return false }
        return q.answers.contains { normalize($0) == n }
    }

    /// 全形轉半形、忽略大小寫、空白與結尾標點
    public static func normalize(_ s: String) -> String {
        var t = s.precomposedStringWithCompatibilityMapping.lowercased()
        t.removeAll { $0.isWhitespace }
        while let last = t.last, ".。,，;；".contains(last) { t.removeLast() }
        return t
    }
}
