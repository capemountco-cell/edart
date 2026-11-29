import Foundation

/// Trades counted by tier in buckets over a range: the same buckets as the
/// Mac app's dashboard (src/lib/dashboard.ts).
enum RangeKey: String, CaseIterable, Identifiable {
    case hour, day, week, month
    var id: String { rawValue }

    var label: String {
        switch self {
        case .hour: return "Hour"
        case .day: return "Day"
        case .week: return "Week"
        case .month: return "Month"
        }
    }

    var caption: String {
        switch self {
        case .hour: return "Last 60 minutes"
        case .day: return "Today"
        case .week: return "Last 7 days"
        case .month: return "Last 30 days"
        }
    }

    var sizes: [BucketSize] {
        switch self {
        case .hour: return [BucketSize(label: "Each minute", secs: 60), BucketSize(label: "Every 5 min", secs: 300)]
        case .day: return [BucketSize(label: "Every 15 min", secs: 900), BucketSize(label: "Each hour", secs: 3600)]
        case .week: return [BucketSize(label: "Each day", days: 1), BucketSize(label: "Every 6 hours", secs: 21600)]
        case .month: return [BucketSize(label: "Each day", days: 1), BucketSize(label: "Each week", days: 7)]
        }
    }
}

struct BucketSize: Hashable {
    let label: String
    var secs: TimeInterval? = nil
    var days: Int? = nil
}

struct Bucket: Identifiable {
    let start: Date
    let end: Date
    var counts: [Tier: Int]
    var label: String
    let future: Bool
    var id: Date { start }
    var total: Int { counts.values.reduce(0, +) }

    /// "2:00 PM–2:15 PM · 2 trades (1 high, 1 medium, 0 low)"
    var spoken: String = ""
}

private func startOfDay(_ date: Date) -> Date { Calendar.current.startOfDay(for: date) }

private func addDays(_ date: Date, _ days: Int) -> Date {
    Calendar.current.date(byAdding: .day, value: days, to: startOfDay(date)) ?? date
}

private func span(_ range: RangeKey, _ size: BucketSize, _ now: Date) -> (Date, Date) {
    switch range {
    case .hour:
        let step = size.secs ?? 60
        let end = Date(timeIntervalSince1970: (now.timeIntervalSince1970 / step).rounded(.down) * step + step)
        return (end.addingTimeInterval(-3600), end)
    case .day:
        return (startOfDay(now), addDays(now, 1))
    case .week:
        return (addDays(now, -6), addDays(now, 1))
    case .month:
        return (addDays(now, -29), addDays(now, 1))
    }
}

private func edges(_ start: Date, _ end: Date, _ size: BucketSize) -> [Date] {
    var out = [start]
    var at = start
    while at < end {
        if let d = size.days {
            at = min(end, Calendar.current.date(byAdding: .day, value: d, to: at) ?? end)
        } else {
            at = min(end, at.addingTimeInterval(size.secs ?? 3600))
        }
        out.append(at)
    }
    return out
}

func tierWords(_ c: [Tier: Int]) -> String {
    var parts = ["\(c[.high] ?? 0) high", "\(c[.medium] ?? 0) medium", "\(c[.low] ?? 0) low"]
    if let a = c[.addon], a > 0 { parts.append("\(a) add-on") }
    if let n = c[.none], n > 0 { parts.append("\(n) not marked") }
    return parts.joined(separator: ", ")
}

func buckets(_ trades: [Trade], range: RangeKey, size: BucketSize, now: Date) -> [Bucket] {
    let (start, end) = span(range, size, now)
    let cuts = edges(start, end, size)
    let n = cuts.count - 1
    let every = n <= 8 ? 1 : Int((Double(n) / 6).rounded(.up))
    var out: [Bucket] = []
    for i in 0..<max(0, n) {
        let a = cuts[i], b = cuts[i + 1]
        let keep = (range == .week && size.days == nil) ? i % 4 == 0 : i % every == 0
        var label = ""
        if keep {
            if size.days == 1 {
                label = range == .month ? Format.monthDay(a) : Format.dayWord(a)
            } else if size.days != nil {
                label = Format.monthDay(a)
            } else if range == .week {
                label = Calendar.current.component(.hour, from: a) == 0 ? Format.dayWord(a) : ""
            } else {
                label = Format.shortClock(a)
            }
        }
        out.append(Bucket(start: a, end: b, counts: [:], label: label, future: a > now))
    }
    for t in trades {
        guard let at = t.time, at >= start, at < end else { continue }
        if let i = out.firstIndex(where: { at >= $0.start && at < $0.end }) {
            out[i].counts[t.tier, default: 0] += 1
        }
    }
    for i in out.indices {
        let b = out[i]
        let name: String
        if size.days == 1 {
            name = Format.dayWord(b.start)
        } else if size.days != nil {
            name = "\(Format.monthDay(b.start))–\(Format.monthDay(b.end.addingTimeInterval(-1)))"
        } else {
            let clocks = "\(Format.clock(b.start))–\(Format.clock(b.end))"
            name = range == .week ? "\(Format.dayWord(b.start)) \(clocks)" : clocks
        }
        let total = b.total
        out[i].spoken = b.future
            ? "\(name), still to come"
            : "\(name), \(total) \(total == 1 ? "trade" : "trades")" + (total > 0 ? " (\(tierWords(b.counts)))" : "")
    }
    return out
}

/// The chart's top value and gridlines: round numbers, at most 4 steps.
func chartScale(_ maxValue: Int) -> (top: Int, ticks: [Int]) {
    let want = max(maxValue, 3)
    let steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]
    let step = steps.first { Double(want) / Double($0) <= 4 } ?? Int((Double(want) / 4).rounded(.up))
    let top = step * Int((Double(want) / Double(step)).rounded(.up))
    return (top, Array(stride(from: 0, through: top, by: step)))
}
