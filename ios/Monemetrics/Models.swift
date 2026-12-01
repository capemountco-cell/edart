import SwiftUI

/// The bot's confidence tiers, its add-on test trades, and trades the
/// trading service didn't mark.
enum Tier: String, CaseIterable, Identifiable {
    case high, medium, low, addon, none

    var id: String { rawValue }

    var name: String {
        switch self {
        case .high: return "High"
        case .medium: return "Medium"
        case .low: return "Low"
        case .addon: return "Add-on"
        case .none: return "Not marked"
        }
    }

    var color: Color {
        switch self {
        case .high: return Color(hex: 0x5EBF5E)
        case .medium: return Color(hex: 0x4C8DFF)
        case .low: return Color(hex: 0x8E939C)
        case .addon: return Color(hex: 0xFF8A3D)
        case .none: return Color(hex: 0x55555C)
        }
    }

    /// Bottom to top in a stacked bar.
    static let stackOrder: [Tier] = [.high, .medium, .addon, .low, .none]

    /// The tier the backend gave, in any of the words it might use.
    static func from(_ raw: String?) -> Tier {
        guard let raw else { return .none }
        let word = raw.lowercased().filter { $0.isLetter || $0.isNumber }
        switch word {
        case "high", "strong", "1", "tier1", "a", "top": return .high
        case "medium", "mid", "med", "2", "tier2", "b", "middle": return .medium
        case "low", "weak", "3", "tier3", "c", "bottom": return .low
        case "addon", "add": return .addon
        default: return .none
        }
    }
}

/// One closed trade from GET /api/kalshi/history (Kalshi's numbers, fees
/// included). Every field is optional: the backend may leave any out.
struct Trade: Decodable, Identifiable {
    let id = UUID()
    let coin: String?
    let ticker: String?
    let side: String?
    let contracts: Double?
    let boughtAtCents: Double?
    let soldAtCents: Double?
    let costCents: Double?
    let proceedsCents: Double?
    let feesCents: Double?
    let profitCents: Double?
    let openedAt: Date?
    let closedAt: Date?
    let how: String?
    let tier: Tier

    private enum CodingKeys: String, CodingKey {
        case coin, ticker, side, contracts, boughtAtCents, soldAtCents, costCents
        case proceedsCents, feesCents, profitCents, openedAt, closedAt, how, tier
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func string(_ key: CodingKeys) -> String? {
            if let s = try? c.decodeIfPresent(String.self, forKey: key) { return s }
            if let n = try? c.decodeIfPresent(Double.self, forKey: key) {
                return n == n.rounded() ? String(Int(n)) : String(n)
            }
            return nil
        }
        func number(_ key: CodingKeys) -> Double? {
            if let n = try? c.decodeIfPresent(Double.self, forKey: key) { return n }
            if let s = try? c.decodeIfPresent(String.self, forKey: key) { return Double(s) }
            return nil
        }
        coin = string(.coin)
        ticker = string(.ticker)
        side = string(.side)
        contracts = number(.contracts)
        boughtAtCents = number(.boughtAtCents)
        soldAtCents = number(.soldAtCents)
        costCents = number(.costCents)
        proceedsCents = number(.proceedsCents)
        feesCents = number(.feesCents)
        profitCents = number(.profitCents)
        openedAt = ISODate.parse(string(.openedAt))
        closedAt = ISODate.parse(string(.closedAt))
        how = string(.how)
        tier = Tier.from(string(.tier))
    }

    /// When the bot made the trade: when it bought, else when it ended.
    var time: Date? { openedAt ?? closedAt }

    var profit: Double { profitCents ?? 0 }
    var won: Bool { profit > 0 }

    /// "Bitcoin", from the coin or the ticker ("KXBTC15M-…").
    var coinName: String {
        var code = (coin ?? "").uppercased()
        if code.isEmpty, let t = ticker?.uppercased(), t.hasPrefix("KX") {
            code = String(t.dropFirst(2).prefix { $0.isLetter })
            if code.hasSuffix("M") { code = String(code.dropLast()) }
        }
        switch code {
        case "BTC": return "Bitcoin"
        case "ETH": return "Ethereum"
        case "SOL": return "Solana"
        case "XRP": return "XRP"
        case "DOGE": return "Dogecoin"
        case "ZEC": return "Zcash"
        case "": return "A coin"
        default: return code
        }
    }

    /// "Bitcoin Up"
    var title: String { "\(coinName) \(side == "down" ? "Down" : "Up")" }

    /// "Bought at 49¢ a share for $0.98. Sold at 65¢, 6 minutes later."
    var sentence: String {
        var parts: [String] = []
        var cost: Double? = costCents
        if cost == nil, let n = contracts, let b = boughtAtCents { cost = n * b }
        var bought = "Bought"
        if let b = boughtAtCents { bought += " at \(Format.shareCents(b)) a share" }
        if let cost { bought += " for \(Format.dollars(cost))" }
        parts.append(bought + ".")
        let settled = (how ?? "").hasPrefix("settled")
        if settled {
            if how == "settled-won" || (how == "settled" && profit >= 0) {
                parts.append("Held to the end and won" + (proceedsCents.map { " \(Format.dollars($0))" } ?? "") + ".")
            } else {
                parts.append("Held to the end; it finished on the other side.")
            }
        } else if let s = soldAtCents {
            var sold = "Sold at \(Format.shareCents(s))"
            if let o = openedAt, let c = closedAt {
                let mins = Int((c.timeIntervalSince(o) / 60).rounded())
                sold += mins < 1 ? ", within a minute" : ", \(mins) minute\(mins == 1 ? "" : "s") later"
            }
            parts.append(sold + ".")
        }
        return parts.joined(separator: " ")
    }
}

/// The answer of GET /api/kalshi/history: the trades, and when the current
/// setup (the trading rules now in force) began. Any balance the answer
/// carries is never read.
struct HistoryAnswer: Decodable {
    let trades: [Trade]
    let setupSince: Date?

    private enum CodingKeys: String, CodingKey { case trades, setup }
    private enum SetupKeys: String, CodingKey { case since }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        trades = (try? c.decodeIfPresent([Trade].self, forKey: .trades)) ?? []
        if let setup = try? c.nestedContainer(keyedBy: SetupKeys.self, forKey: .setup),
           let since = try? setup.decodeIfPresent(String.self, forKey: .since) {
            setupSince = ISODate.parse(since)
        } else {
            setupSince = nil
        }
    }
}

/// ISO 8601 times with any number of fractional digits
/// ("2026-11-26T02:23:33.996192Z").
enum ISODate {
    private static let formatter: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    static func parse(_ text: String?) -> Date? {
        guard var s = text, !s.isEmpty else { return nil }
        var fraction = 0.0
        if let dot = s.firstIndex(of: ".") {
            var end = s.index(after: dot)
            while end < s.endIndex, s[end].isNumber { end = s.index(after: end) }
            fraction = Double("0" + s[dot..<end]) ?? 0
            s.removeSubrange(dot..<end)
        }
        return formatter.date(from: s)?.addingTimeInterval(fraction)
    }
}

/// Count, wins and profit for one tier.
struct TierFigures {
    var count = 0
    var wins = 0
    var profitCents = 0.0
}

func tierTable(_ trades: [Trade]) -> [Tier: TierFigures] {
    var out: [Tier: TierFigures] = [:]
    for t in Tier.allCases { out[t] = TierFigures() }
    for trade in trades {
        out[trade.tier]?.count += 1
        if trade.won { out[trade.tier]?.wins += 1 }
        out[trade.tier]?.profitCents += trade.profit
    }
    return out
}

/// The tiers worth a row: the three always, add-on and unmarked only when
/// there are some.
func tiersShown(_ trades: [Trade]) -> [Tier] {
    var shown: [Tier] = [.high, .medium, .low]
    if trades.contains(where: { $0.tier == .addon }) { shown.append(.addon) }
    if trades.contains(where: { $0.tier == .none }) { shown.append(.none) }
    return shown
}
