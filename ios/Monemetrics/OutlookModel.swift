import Foundation

/// What could happen next, worked out from this setup's own trades, the
/// way the trading service works out its outlook tables: each trade wins
/// with chance p (paying +winFraction of the stake after fees) or loses the
/// whole stake; Monte Carlo over many runs; Typical is the median, Bad the
/// 10th percentile, Good the 90th. Only profit and loss are shown, never a
/// balance.
enum Horizon: Int, CaseIterable, Identifiable {
    case hour, day, week, month
    var id: Int { rawValue }

    var label: String {
        switch self {
        case .hour: return "Hour"
        case .day: return "Day"
        case .week: return "Week"
        case .month: return "Month"
        }
    }

    var period: String {
        switch self {
        case .hour: return "Next hour"
        case .day: return "Next 24 hours"
        case .week: return "Next 7 days"
        case .month: return "Next 30 days"
        }
    }

    /// Trades in this horizon at `perDay` trades a day.
    func trades(perDay: Double) -> Int {
        switch self {
        case .hour: return max(1, Int((perDay / 24).rounded()))
        case .day: return max(1, Int(perDay.rounded()))
        case .week: return max(1, Int((perDay * 7).rounded()))
        case .month: return max(1, Int((perDay * 30).rounded()))
        }
    }
}

enum BetMode: Int, CaseIterable, Identifiable {
    case flat, ladder
    var id: Int { rawValue }
    var label: String { self == .flat ? "Flat $0.50" : "Ladder · $1,000" }
}

/// One outcome: profit or loss in cents.
struct Outcome: Equatable {
    var typical: Double
    var bad: Double
    var good: Double
    /// Share of runs that end below zero, 0 to 1.
    var chanceDown: Double
}

/// This setup's figures that the outlook needs.
struct SetupStats: Equatable {
    /// Wins over trades (a win is profit after fees above zero).
    var winRate: Double
    var trades: Int
    var wins: Int
    /// What a win pays, as a share of the stake (mean profit / cost over
    /// winning trades).
    var winFraction: Double
    /// Trades per day at this setup's pace.
    var perDay: Double
    /// Average win and average loss in cents, for today's chart.
    var avgWinCents: Double
    var avgLossCents: Double

    /// The win rate where a win's gain covers a loss: 1 / (1 + winFraction).
    var breakEven: Double { 1 / (1 + winFraction) }

    static let flatStakeCents = 50.0
    /// No projection until this setup has at least this many trades.
    static let minTrades = 10

    /// This setup's measured figures, or nil while there are too few real
    /// trades to measure them. Nothing here is assumed: no stand-in win
    /// size, trade rate or win rate.
    static func from(_ trades: [Trade], since start: Date, now: Date) -> SetupStats? {
        guard trades.count >= minTrades else { return nil }
        let winners = trades.filter(\.won)
        let losers = trades.filter { $0.profit < 0 }
        let fractions = winners.compactMap { t -> Double? in
            guard let cost = t.costCents, cost > 0 else { return nil }
            return t.profit / cost
        }
        guard !fractions.isEmpty else { return nil }
        let winFraction = fractions.reduce(0, +) / Double(fractions.count)
        // The pace: from the setup's start (or midnight) to now, measured
        // over at least half an hour.
        let hours = now.timeIntervalSince(start) / 3600
        guard hours >= 0.5 else { return nil }
        let perDay = Double(trades.count) / hours * 24
        let avgWin = winners.reduce(0) { $0 + $1.profit } / Double(winners.count)
        // A loss loses the stake: the measured average loss, or with no
        // losses yet, the measured average stake.
        let costs = trades.compactMap { t -> Double? in
            guard let c = t.costCents, c > 0 else { return nil }
            return c
        }
        let avgLoss: Double
        if !losers.isEmpty {
            avgLoss = losers.reduce(0) { $0 + abs($1.profit) } / Double(losers.count)
        } else if !costs.isEmpty {
            avgLoss = costs.reduce(0, +) / Double(costs.count)
        } else {
            return nil
        }
        return SetupStats(
            winRate: Double(winners.count) / Double(trades.count),
            trades: trades.count,
            wins: winners.count,
            winFraction: winFraction,
            perDay: perDay,
            avgWinCents: avgWin,
            avgLossCents: avgLoss
        )
    }

    /// The Wilson 95% interval for the win rate.
    var wilson: (low: Double, high: Double) {
        guard trades > 0 else { return (0, 1) }
        let n = Double(trades), p = Double(wins) / n, z = 1.96
        let denom = 1 + z * z / n
        let centre = (p + z * z / (2 * n)) / denom
        let half = z * ((p * (1 - p) / n + z * z / (4 * n * n)).squareRoot()) / denom
        return (max(0, centre - half), min(1, centre + half))
    }
}

/// A small fast random generator (SplitMix64), seeded so a screen shows
/// the same numbers each time it is drawn.
struct SplitMix: RandomNumberGenerator {
    var state: UInt64
    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
    mutating func unit() -> Double { Double(next() >> 11) / Double(1 << 53) }
}

enum Simulation {
    /// Share of the balance bet at each ladder level; start at L3, up one
    /// per win (to L12), back to L3 after any loss.
    static let ladder: [Double] = [0.045, 0.0675, 0.09, 0.10, 0.12, 0.14, 0.16, 0.18, 0.20, 0.22, 0.24, 0.26]
    static let ladderStartCents = 100_000.0

    /// `runs` simulated periods of `n` trades at win rate `p`.
    static func outcome(p: Double, n: Int, winFraction: Double, mode: BetMode, runs: Int) -> Outcome {
        var rng = SplitMix(state: UInt64(abs(p * 10_000).rounded()) &* 31 &+ UInt64(n) &* 7 &+ UInt64(mode.rawValue))
        var results = [Double](repeating: 0, count: runs)
        let stake = SetupStats.flatStakeCents
        for r in 0..<runs {
            switch mode {
            case .flat:
                var wins = 0
                for _ in 0..<n {
                    if rng.unit() < p { wins += 1 }
                }
                results[r] = Double(wins) * winFraction * stake - Double(n - wins) * stake
            case .ladder:
                var balance = ladderStartCents
                var level = 2
                for _ in 0..<n {
                    let bet = ladder[level] * balance
                    if rng.unit() < p {
                        balance += bet * winFraction
                        level = min(ladder.count - 1, level + 1)
                    } else {
                        balance -= bet
                        level = 2
                    }
                }
                results[r] = balance - ladderStartCents
            }
        }
        results.sort()
        func at(_ q: Double) -> Double { results[min(results.count - 1, Int(q * Double(results.count)))] }
        var down = 0
        for v in results where v < 0 { down += 1 }
        return Outcome(typical: at(0.5), bad: at(0.1), good: at(0.9), chanceDown: Double(down) / Double(runs))
    }
}

/// Everything the Outlook screen shows for one horizon and bet mode.
struct OutlookResult: Equatable {
    var here: Outcome
    /// The "If the win rate is" rows: 90, 92, 94 and 96%.
    var rows: [(rate: Double, outcome: Outcome)]
    var trades: Int

    static func == (a: OutlookResult, b: OutlookResult) -> Bool {
        a.here == b.here && a.trades == b.trades
            && a.rows.map { $0.rate } == b.rows.map { $0.rate }
            && a.rows.map { $0.outcome } == b.rows.map { $0.outcome }
    }

    static let rowRates: [Double] = [0.90, 0.92, 0.94, 0.96]

    static func compute(stats: SetupStats, horizon: Horizon, mode: BetMode) -> OutlookResult {
        let n = horizon.trades(perDay: stats.perDay)
        let here = Simulation.outcome(p: stats.winRate, n: n, winFraction: stats.winFraction, mode: mode, runs: 20_000)
        let rows = rowRates.map { rate in
            (rate, Simulation.outcome(p: rate, n: n, winFraction: stats.winFraction, mode: mode, runs: 8_000))
        }
        return OutlookResult(here: here, rows: rows, trades: n)
    }
}

/// The rest of today, by the normal approximation: where the day typically
/// ends and the range 8 days in 10 land in.
struct TodayCone {
    var nowCents: Double
    var typical: Double
    var bad: Double
    var good: Double
    /// Trades still to come today.
    var tradesLeft: Double

    static let z = 1.2816

    static func compute(stats: SetupStats, todayNet: Double, now: Date) -> TodayCone {
        let midnight = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: now)) ?? now
        let hoursLeft = max(0, midnight.timeIntervalSince(now) / 3600)
        let n = stats.perDay / 24 * hoursLeft
        let p = stats.winRate
        let mean = p * stats.avgWinCents - (1 - p) * stats.avgLossCents
        let sd = (p * (1 - p)).squareRoot() * (stats.avgWinCents + stats.avgLossCents)
        let typical = todayNet + n * mean
        let spread = z * sd * n.squareRoot()
        return TodayCone(nowCents: todayNet, typical: typical, bad: typical - spread, good: typical + spread, tradesLeft: n)
    }

    /// The cone at `fraction` of the way from now to midnight (0 to 1).
    func at(_ fraction: Double) -> (typical: Double, low: Double, high: Double) {
        let n = tradesLeft * fraction
        let typ = nowCents + (typical - nowCents) * fraction
        let full = (good - typical)
        let spread = tradesLeft > 0 ? full * (n / tradesLeft).squareRoot() : 0
        return (typ, typ - spread, typ + spread)
    }
}
