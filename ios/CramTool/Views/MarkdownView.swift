import SwiftUI
import CramCore

/// 行內 Markdown → AttributedString（粗體、斜體、刪除線、程式碼、數學、連結）
func attributed(_ text: String) -> AttributedString {
    var out = AttributedString()
    for span in Inline.spans(text) {
        var a = AttributedString(span.text)
        var intent: InlinePresentationIntent = []
        for s in span.styles {
            switch s {
            case .bold: intent.insert(.stronglyEmphasized)
            case .italic: intent.insert(.emphasized)
            case .strike: intent.insert(.strikethrough)
            case .code, .math: intent.insert(.code)
            case .link(let url): if let u = URL(string: url) { a.link = u }
            case .plain: break
            }
        }
        if !intent.isEmpty { a.inlinePresentationIntent = intent }
        out += a
    }
    return out
}

/// 一個 Markdown 區塊
struct BlockView: View {
    let block: MdBlock
    let scale: Double
    /// 小測驗區塊的動作（nil = 不顯示按鈕）
    var quiz: QuizCardInfo? = nil

    private func size(_ base: Double) -> Font { .system(size: base * scale) }

    var body: some View {
        switch block {
        case let .heading(level, text):
            let sizes: [Double] = [28, 23, 20, 18, 17, 16]
            Text(attributed(text))
                .font(.system(size: sizes[min(level, 6) - 1] * scale, weight: .bold))
                .padding(.top, level <= 2 ? 10 : 4)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityAddTraits(.isHeader)
        case let .paragraph(text):
            Text(attributed(text)).font(size(17)).lineSpacing(5)
                .frame(maxWidth: .infinity, alignment: .leading)
                .textSelection(.enabled)
        case let .listItem(depth, marker, text, checked):
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                if let checked {
                    Image(systemName: checked ? "checkmark.square.fill" : "square").foregroundStyle(.tint)
                } else {
                    Text(marker ?? (depth == 0 ? "•" : "◦")).font(size(17)).foregroundStyle(.secondary)
                }
                Text(attributed(text)).font(size(17)).lineSpacing(4)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.leading, Double(depth) * 18)
        case let .quote(text):
            HStack(spacing: 10) {
                RoundedRectangle(cornerRadius: 2).fill(.tint).frame(width: 4)
                Text(attributed(text)).font(size(16)).lineSpacing(4).frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(12)
            .background(Color.accentColor.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
        case let .code(language, code):
            VStack(alignment: .leading, spacing: 4) {
                if !language.isEmpty { Text(language).font(.caption2).foregroundStyle(.secondary) }
                ScrollView(.horizontal, showsIndicators: false) {
                    Text(code).font(.system(size: 14 * scale, design: .monospaced)).textSelection(.enabled)
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.cardBackground, in: RoundedRectangle(cornerRadius: 10))
        case let .math(tex):
            ScrollView(.horizontal, showsIndicators: false) {
                Text(tex).font(.system(size: 16 * scale, design: .serif)).italic()
            }
            .padding(12)
            .frame(maxWidth: .infinity)
            .background(Color.cardBackground, in: RoundedRectangle(cornerRadius: 10))
        case let .table(header, rows):
            ScrollView(.horizontal, showsIndicators: false) {
                Grid(alignment: .leading, horizontalSpacing: 0, verticalSpacing: 0) {
                    GridRow {
                        ForEach(Array(header.enumerated()), id: \.offset) { _, h in
                            cell(h).fontWeight(.semibold).background(Color.accentColor.opacity(0.12))
                        }
                    }
                    ForEach(Array(rows.enumerated()), id: \.offset) { r, row in
                        GridRow {
                            ForEach(Array(row.enumerated()), id: \.offset) { _, c in
                                cell(c).background(r % 2 == 1 ? Color.cardBackground : .clear)
                            }
                        }
                    }
                }
                .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color(.separator)))
            }
        case .rule:
            Divider().padding(.vertical, 6)
        case let .image(alt, _):
            Label(alt.isEmpty ? "圖片" : alt, systemImage: "photo").font(.caption).foregroundStyle(.secondary)
        case .quiz:
            if let quiz { QuizCard(info: quiz) }
        }
    }

    private func cell(_ s: String) -> some View {
        Text(attributed(s)).font(size(15))
            .padding(.horizontal, 10).padding(.vertical, 8)
            .frame(minWidth: 80, maxWidth: 260, alignment: .leading)
            .border(Color(.separator), width: 0.5)
    }
}

struct QuizCardInfo {
    let section: String
    let count: Int
    let start: () -> Void
}

struct QuizCard: View {
    let info: QuizCardInfo
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("本節小測驗", systemImage: "checklist").font(.headline)
            Text(info.count > 0 ? "\(info.count) 題，檢驗「\(info.section)」學到的內容。" : "這個小測驗的格式有誤，無法出題。")
                .font(.callout).foregroundStyle(.secondary)
            if info.count > 0 {
                Button(action: info.start) { Label("開始測驗", systemImage: "play.fill").frame(maxWidth: .infinity) }
                    .buttonStyle(.borderedProminent)
                    .accessibilityIdentifier("startSectionQuiz")
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.accentColor.opacity(0.08), in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.accentColor.opacity(0.4)))
        .padding(.top, 8)
    }
}
