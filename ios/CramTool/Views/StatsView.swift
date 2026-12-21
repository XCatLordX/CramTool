import SwiftUI
import Charts
import CramCore

struct StatsView: View {
    @Environment(AppModel.self) private var app
    @Environment(Library.self) private var lib

    var body: some View {
        NavigationStack {
            let today = Date()
            let streak = StatsCalc.streak(lib.activeDays, today: today)
            let bars = StatsCalc.lastDays(lib.logs, today: today, days: 14)
            let total = lib.logs.count
            let correct = lib.logs.filter(\.correct).count
            let weak = StatsCalc.weakChapters(lib.chapterStats)
            let lesson = lib.lessonProgress
            ScrollView {
                VStack(spacing: 16) {
                    HStack(spacing: 12) {
                        Tile(value: "\(streak.current)", unit: "天", label: "連續學習", sub: "最佳 \(streak.best) 天")
                        Tile(value: "\(bars.last?.total ?? 0)", unit: "題", label: "今日作答", sub: nil)
                        Tile(value: total == 0 ? "—" : "\(Int((Double(correct) * 100 / Double(total)).rounded()))", unit: total == 0 ? "" : "%",
                             label: "總正確率", sub: "共 \(total) 次")
                    }
                    Card(title: "最近 14 天作答量") {
                        if bars.allSatisfy({ $0.total == 0 }) {
                            Text("還沒有作答紀錄").foregroundStyle(.secondary).frame(maxWidth: .infinity, minHeight: 120)
                        } else {
                            Chart(bars, id: \.day) { b in
                                BarMark(x: .value("日期", dayDate(b.day), unit: .day), y: .value("題數", b.total))
                                    .foregroundStyle(Color.accentColor)
                                    .cornerRadius(3)
                            }
                            .chartYScale(domain: 0...StatsCalc.niceMax(bars.map(\.total).max() ?? 0))
                            .chartXAxis {
                                // 每 3 天標一次日期，避免擠在一起
                                AxisMarks(values: .stride(by: .day, count: 3)) { _ in
                                    AxisGridLine()
                                    AxisValueLabel(format: .dateTime.month(.defaultDigits).day(), centered: true)
                                }
                            }
                            .frame(height: 160)
                        }
                    }
                    if !weak.isEmpty {
                        Card(title: "需要加強的章節") {
                            ForEach(weak, id: \.chapter) { c in
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(c.chapter)
                                        Text("\(c.bankName) · 正確率 \(Int((c.accuracy * 100).rounded()))%（\(c.attempts) 次）")
                                            .font(.caption).foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Button("練習") {
                                        let ids = lib.questions(bankId: c.bankId).filter { $0.chapter == c.chapter }.map(\.id).shuffled()
                                        app.startQuiz(QuizRequest(title: c.chapter, questionIds: ids))
                                    }
                                    .buttonStyle(.bordered)
                                }
                            }
                        }
                    }
                    if !lib.bankStats.isEmpty {
                        Card(title: "題庫進度") {
                            ForEach(lib.bankStats) { b in
                                VStack(alignment: .leading, spacing: 4) {
                                    HStack {
                                        Text(b.name).lineLimit(1)
                                        Spacer()
                                        Text("\(b.answered)/\(b.total)").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                                    }
                                    ProgressLine(done: b.answered, total: b.total)
                                    Text(b.attempts == 0 ? "尚未作答" : "正確率 \(Int((b.accuracy * 100).rounded()))% · 錯題 \(b.wrong)")
                                        .font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                    if lesson.total > 0 {
                        Card(title: "筆記學習進度") {
                            Text("已完成 \(lesson.done) / \(lesson.total) 節")
                            ProgressLine(done: lesson.done, total: lesson.total, tint: .correct)
                        }
                    }
                    if !lib.exams.isEmpty {
                        Card(title: "模擬考紀錄") {
                            ForEach(lib.exams.sorted { $0.finishedAt > $1.finishedAt }.prefix(10)) { e in
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(e.bankName).lineLimit(1)
                                        Text("\(relativeDate(e.finishedAt)) · \(e.correct)/\(e.total) 題 · \(formatClock(e.durationSec))")
                                            .font(.caption).foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Text("\(e.score) 分").font(.title3.bold().monospacedDigit())
                                        .foregroundStyle(e.score >= 60 ? Color.correct : Color.wrong)
                                }
                            }
                        }
                    }
                }
                .padding()
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("學習統計")
        }
    }
}

/// yyyy-MM-dd → 當天中午（避免時區邊界）
private func dayDate(_ key: String) -> Date {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd HH:mm"
    return f.date(from: key + " 12:00") ?? Date()
}

private struct Tile: View {
    let value: String
    let unit: String
    let label: String
    let sub: String?
    var body: some View {
        VStack(spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                Text(value).font(.title.bold().monospacedDigit())
                Text(unit).font(.caption).foregroundStyle(.secondary)
            }
            Text(label).font(.caption)
            if let sub { Text(sub).font(.caption2).foregroundStyle(.secondary) }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 12)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12))
    }
}

private struct Card<Content: View>: View {
    let title: String
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title).font(.headline)
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14))
    }
}
