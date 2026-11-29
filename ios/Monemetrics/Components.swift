import SwiftUI

/// Bars stacked by tier, high at the bottom. Buckets not reached yet show
/// as a thin mark.
struct StackedBars: View {
    let buckets: [Bucket]
    let top: Int
    var futureColor: Color = Theme.future

    private var gap: CGFloat {
        let n = buckets.count
        return n > 60 ? 1 : n > 30 ? 2 : n > 12 ? 3 : 8
    }

    var body: some View {
        GeometryReader { geo in
            HStack(alignment: .bottom, spacing: gap) {
                ForEach(buckets) { b in
                    VStack(spacing: 1) {
                        Spacer(minLength: 0)
                        if b.future {
                            RoundedRectangle(cornerRadius: 1).fill(futureColor).frame(height: 2)
                        } else {
                            ForEach(Array(Tier.stackOrder.reversed())) { tier in
                                let n = b.counts[tier] ?? 0
                                if n > 0 {
                                    RoundedRectangle(cornerRadius: 2)
                                        .fill(tier.color)
                                        .frame(height: max(2, geo.size.height * CGFloat(n) / CGFloat(max(top, 1)) - 1))
                                }
                            }
                        }
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .accessibilityElement()
                    .accessibilityLabel(b.spoken)
                }
            }
        }
    }
}

/// Labels under the bars, each starting at its bar.
struct BarLabels: View {
    let buckets: [Bucket]

    var body: some View {
        HStack(spacing: 0) {
            ForEach(buckets) { b in
                ZStack(alignment: .topLeading) {
                    Color.clear
                    if !b.label.isEmpty {
                        Text(b.label)
                            .font(.system(size: 11))
                            .foregroundColor(Theme.muted)
                            .fixedSize()
                    }
                }
                .frame(maxWidth: .infinity, minHeight: 16, maxHeight: 16)
            }
        }
        .accessibilityHidden(true)
    }
}

/// One bar split by tier.
struct TierSplitBar: View {
    let table: [Tier: TierFigures]
    let tiers: [Tier]
    var height: CGFloat = 8

    var body: some View {
        GeometryReader { geo in
            let total = tiers.reduce(0) { $0 + (table[$1]?.count ?? 0) }
            let shown = tiers.filter { (table[$0]?.count ?? 0) > 0 }
            let gaps = CGFloat(max(0, shown.count - 1)) * 2
            HStack(spacing: 2) {
                if total == 0 {
                    Rectangle().fill(Color.white.opacity(0.08))
                } else {
                    ForEach(shown) { tier in
                        Rectangle()
                            .fill(tier.color)
                            .frame(width: max(0, (geo.size.width - gaps) * CGFloat(table[tier]?.count ?? 0) / CGFloat(total)))
                    }
                }
            }
        }
        .frame(height: height)
        .clipShape(RoundedRectangle(cornerRadius: height / 2))
        .accessibilityElement()
        .accessibilityLabel(tiers.map { "\(table[$0]?.count ?? 0) \($0.name.lowercased())" }.joined(separator: ", "))
    }
}

struct TierChip: View {
    let tier: Tier
    var size: CGFloat = 10
    var body: some View {
        RoundedRectangle(cornerRadius: 3).fill(tier.color).frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

/// "High · 12 · won 33% · −$1.90" as a row.
struct TierRow: View {
    let tier: Tier
    let figures: TierFigures
    var shareOf: Int? = nil

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 12) {
                TierChip(tier: tier)
                Text(tier.name).font(.system(size: 17, weight: .semibold)).foregroundColor(Theme.text)
                Spacer()
                Text("\(figures.count) · won \(Format.percent(figures.wins, figures.count))")
                    .font(.system(size: 15)).foregroundColor(Theme.muted)
                Text(figures.count == 0 ? "—" : Format.signed(figures.profitCents))
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundColor(figures.count == 0 ? Theme.muted : figures.profitCents >= 0 ? Theme.win : Theme.lose)
                    .frame(width: 76, alignment: .trailing)
            }
            if let whole = shareOf {
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Theme.cardLine)
                        Capsule().fill(tier.color)
                            .frame(width: whole > 0 ? geo.size.width * CGFloat(figures.count) / CGFloat(whole) : 0)
                    }
                }
                .frame(height: 6)
            }
        }
        .padding(.vertical, 12)
        .accessibilityElement(children: .combine)
    }
}

struct SectionLabel: View {
    let text: String
    var body: some View {
        Text(text).font(.system(size: 15)).foregroundColor(Theme.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// A trade as a row: chip, title, result, sentence, time and tier.
struct TradeRow: View {
    let trade: Trade
    var showSentence = true

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            TierChip(tier: trade.tier).padding(.top, 6)
            VStack(alignment: .leading, spacing: 3) {
                HStack {
                    Text(trade.title).font(.system(size: 16, weight: .semibold)).foregroundColor(Theme.text)
                    Spacer()
                    Text(trade.profit == 0 ? "Even" : Format.arrowed(trade.profit))
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundColor(trade.profit > 0 ? Theme.win : trade.profit < 0 ? Theme.lose : Theme.muted)
                }
                if showSentence {
                    Text(trade.sentence).font(.system(size: 14)).foregroundColor(Theme.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Text(meta).font(.system(size: 13)).foregroundColor(Theme.faint)
            }
        }
        .padding(.vertical, 12)
        .accessibilityElement(children: .combine)
    }

    private var meta: String {
        var parts: [String] = []
        if let t = trade.time { parts.append(Format.clock(t)) }
        parts.append(trade.tier.name)
        return parts.joined(separator: " · ")
    }
}

/// Shown on every tab until a token is saved, and when a load fails.
struct Notice: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.system(size: 15))
            .foregroundColor(Theme.text)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14)
            .background(Theme.card)
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.cardLine))
            .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}

/// A rounded pill button for choices (ranges, bar sizes).
struct Pill: View {
    let label: String
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(label)
                .font(.system(size: 14, weight: .semibold))
                .padding(.horizontal, 14)
                .frame(minHeight: 36)
                .foregroundColor(selected ? Theme.ground : Theme.text)
                .background(selected ? Theme.text : Color.clear)
                .overlay(Capsule().stroke(selected ? Theme.text : Theme.cardLine))
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}
