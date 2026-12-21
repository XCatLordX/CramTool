import SwiftUI
import CramCore

extension Color {
    static let correct = Color(.systemGreen)
    static let wrong = Color(.systemRed)
    static let cardBackground = Color(.secondarySystemBackground)
}

/// 正確答案文字（字母依畫面上的顯示順序）
func answerText(_ q: Question, order: [Int]?) -> String {
    switch q.type {
    case .single, .multiple:
        return q.correctIndices.sorted { OptionShuffle.displayLetter($0, order) < OptionShuffle.displayLetter($1, order) }
            .map { "(\(OptionShuffle.displayLetter($0, order))) \(q.options.indices.contains($0) ? q.options[$0] : "")" }
            .joined(separator: "、")
    case .trueFalse:
        return q.correctIndices.first.flatMap { q.options.indices.contains($0) ? q.options[$0] : nil } ?? ""
    case .fill: return q.answers.joined(separator: " ／ ")
    case .short: return q.answers.joined(separator: "\n")
    }
}

func explanationText(_ q: Question, order: [Int]?) -> String {
    OptionShuffle.remapLetters(q.explanation, order, optionCount: q.options.count)
}

struct AnswerTextView: View {
    let question: Question
    var order: [Int]? = nil
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("正確答案").font(.subheadline.weight(.semibold))
            Text(answerText(question, order: order)).font(.body.weight(.medium))
        }
    }
}

/// 選項＋答案＋解析的完整展開（瀏覽、錯題本、結果頁共用）
struct AnswerReveal: View {
    let question: Question
    var order: [Int]? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if question.type == .single || question.type == .multiple {
                let o = order ?? Array(question.options.indices)
                ForEach(Array(o.enumerated()), id: \.offset) { display, i in
                    let ok = question.correctIndices.contains(i)
                    Text("(\(OptionShuffle.displayLetter(i, o))) \(question.options[i])" + (ok ? "  ✓" : ""))
                        .foregroundStyle(ok ? Color.correct : .primary)
                        .fontWeight(ok ? .semibold : .regular)
                }
            }
            AnswerTextView(question: question, order: order).padding(.top, 2)
            if !question.explanation.isBlankText {
                Text("解析").font(.subheadline.weight(.semibold)).padding(.top, 4)
                Text(explanationText(question, order: order))
            }
        }
        .font(.callout)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

extension String {
    var isBlankText: Bool { trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
}

/// 畫面下方短暫出現的提示
struct ToastView: View {
    let message: String
    var body: some View {
        Text(message)
            .font(.callout)
            .padding(.horizontal, 16).padding(.vertical, 10)
            .background(.regularMaterial, in: Capsule())
            .shadow(radius: 4)
            .padding(.bottom, 70)
            .accessibilityIdentifier("toast")
    }
}

/// 簡單的進度條＋文字
struct ProgressLine: View {
    let done: Int
    let total: Int
    var tint: Color = .accentColor
    var body: some View {
        ProgressView(value: total == 0 ? 0 : Double(done), total: Double(max(total, 1)))
            .tint(tint)
    }
}

/// 一行文字輸入的對話框（重新命名、新資料夾）
struct NameAlert: ViewModifier {
    let title: String
    @Binding var isPresented: Bool
    @Binding var text: String
    let onSave: (String) -> Void

    func body(content: Content) -> some View {
        content.alert(title, isPresented: $isPresented) {
            TextField("名稱", text: $text)
            Button("取消", role: .cancel) {}
            Button("確定") {
                let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
                if !t.isEmpty { onSave(t) }
            }
        }
    }
}

extension View {
    func nameAlert(_ title: String, isPresented: Binding<Bool>, text: Binding<String>, onSave: @escaping (String) -> Void) -> some View {
        modifier(NameAlert(title: title, isPresented: isPresented, text: text, onSave: onSave))
    }
}

func relativeDate(_ millis: Millis) -> String {
    let f = RelativeDateTimeFormatter()
    f.locale = Locale(identifier: "zh_TW")
    f.unitsStyle = .short
    return f.localizedString(for: Date(millis: millis), relativeTo: Date())
}
