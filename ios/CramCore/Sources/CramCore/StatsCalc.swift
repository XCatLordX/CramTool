import Foundation

public struct DayBar: Equatable, Sendable {
    public let day: String   // yyyy-MM-dd
    public let total: Int
    public let correct: Int
    public var accuracy: Double { total == 0 ? 0 : Double(correct) / Double(total) }
}

public struct Streak: Equatable, Sendable { public let current: Int; public let best: Int }

public struct ChapterStat: Equatable, Sendable {
    public let bankId: Int64
    public let bankName: String
    public let chapter: String
    public let attempts: Int
    public let correct: Int
    public let questions: Int
    public var accuracy: Double { attempts == 0 ? 0 : Double(correct) / Double(attempts) }
}

/// 學習統計的純計算
public enum StatsCalc {
    public static var calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = .current
        return c
    }()

    public static func dayKey(_ d: Date, calendar cal: Calendar = calendar) -> String {
        let c = cal.dateComponents([.year, .month, .day], from: d)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }

    /// 最近 days 天（含今天），沒有作答的日子補 0
    public static func lastDays(_ logs: [AnswerLog], today: Date, days: Int = 14, calendar cal: Calendar = calendar) -> [DayBar] {
        var map: [String: (Int, Int)] = [:]
        for l in logs {
            let k = dayKey(Date(millis: l.answeredAt), calendar: cal)
            let v = map[k] ?? (0, 0)
            map[k] = (v.0 + 1, v.1 + (l.correct ? 1 : 0))
        }
        return (0..<days).reversed().map { back in
            let d = cal.date(byAdding: .day, value: -back, to: today)!
            let k = dayKey(d, calendar: cal)
            let v = map[k] ?? (0, 0)
            return DayBar(day: k, total: v.0, correct: v.1)
        }
    }

    /// 連續學習天數：今天有作答就從今天算起；今天還沒作答則從昨天算起
    public static func streak(_ activeDays: Set<String>, today: Date, calendar cal: Calendar = calendar) -> Streak {
        if activeDays.isEmpty { return Streak(current: 0, best: 0) }
        func key(_ back: Int) -> String { dayKey(cal.date(byAdding: .day, value: -back, to: today)!, calendar: cal) }
        var back = activeDays.contains(key(0)) ? 0 : 1
        var current = 0
        while activeDays.contains(key(back)) { current += 1; back += 1 }
        let fmt = DateFormatter()
        fmt.calendar = cal; fmt.timeZone = cal.timeZone; fmt.locale = Locale(identifier: "en_US_POSIX"); fmt.dateFormat = "yyyy-MM-dd"
        let sorted = activeDays.compactMap { fmt.date(from: $0) }.sorted()
        var best = 0, run = 0
        var prev: Date? = nil
        for d in sorted {
            if let p = prev, let next = cal.date(byAdding: .day, value: 1, to: p), cal.isDate(next, inSameDayAs: d) { run += 1 } else { run = 1 }
            best = max(best, run); prev = d
        }
        return Streak(current: current, best: best)
    }

    /// 需要加強的章節：作答次數夠多、正確率最低的前幾名
    public static func weakChapters(_ stats: [ChapterStat], minAttempts: Int = 3, limit: Int = 5) -> [ChapterStat] {
        Array(stats.filter { $0.attempts >= minAttempts && $0.accuracy < 1 }
            .sorted { $0.accuracy != $1.accuracy ? $0.accuracy < $1.accuracy : $0.attempts > $1.attempts }
            .prefix(limit))
    }

    /// 圖表 y 軸上限：取「好看」的整數
    public static func niceMax(_ v: Int) -> Int {
        if v <= 5 { return 5 }
        return [10, 20, 30, 50, 100, 150, 200, 300, 500, 1000].first { $0 >= v } ?? ((v + 999) / 1000 * 1000)
    }
}
