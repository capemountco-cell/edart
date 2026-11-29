import SwiftUI

/// Trends: trades by tier over the last hour, today, the last 7 days or
/// the last 30 days, two bar sizes each, and each tier's results.
struct TrendsView: View {
    @EnvironmentObject private var store: Store
    @State private var range: RangeKey = .day
    @State private var sizeIndex = 0

    var body: some View {
        let size = range.sizes[min(sizeIndex, range.sizes.count - 1)]
        let bars = buckets(store.trades, range: range, size: size, now: store.now)
        let scale = chartScale(bars.map(\.total).max() ?? 0)
        let inRange = rangeTrades(bars)
        let table = tierTable(inRange)
        let tiers = tiersShown(inRange)

        Page {
            VStack(alignment: .leading, spacing: 14) {
                Text("Trends").font(.system(size: 32, weight: .bold)).foregroundColor(Theme.text)

                HStack(spacing: 2) {
                    ForEach(RangeKey.allCases) { r in
                        Button {
                            range = r
                            sizeIndex = 0
                        } label: {
                            Text(r.label)
                                .font(.system(size: 14, weight: .semibold))
                                .frame(maxWidth: .infinity, minHeight: 34)
                                .foregroundColor(r == range ? Theme.ground : Theme.text)
                                .background(r == range ? Theme.text : Color.clear)
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(r == range ? .isSelected : [])
                    }
                }
                .padding(3)
                .background(Color(hex: 0x232326))
                .clipShape(RoundedRectangle(cornerRadius: 10))

                HStack(spacing: 8) {
                    ForEach(Array(range.sizes.enumerated()), id: \.offset) { i, s in
                        Pill(label: s.label, selected: i == sizeIndex) { sizeIndex = i }
                    }
                }

                if !store.hasToken {
                    Notice(text: "Add your Monemetrics token in More to see your trades.")
                } else if let error = store.error {
                    Notice(text: error)
                }

                VStack(alignment: .leading, spacing: 12) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(range.caption).font(.system(size: 15)).foregroundColor(Theme.muted)
                        Spacer()
                        Text("\(inRange.count) \(inRange.count == 1 ? "trade" : "trades")")
                            .font(.system(size: 22, weight: .bold)).foregroundColor(Theme.text)
                    }
                    HStack(alignment: .top, spacing: 6) {
                        ZStack(alignment: .bottomTrailing) {
                            ForEach(scale.ticks, id: \.self) { v in
                                Text("\(v)").font(.system(size: 11)).foregroundColor(Theme.muted)
                                    .offset(y: -CGFloat(v) / CGFloat(max(scale.top, 1)) * 200 + 6)
                            }
                        }
                        .frame(width: 22, height: 200, alignment: .bottomTrailing)
                        .accessibilityHidden(true)
                        VStack(spacing: 6) {
                            ZStack(alignment: .bottom) {
                                ForEach(scale.ticks, id: \.self) { v in
                                    Rectangle()
                                        .fill(v == 0 ? Color(hex: 0x3A3A40) : Color(hex: 0x2A2A2E))
                                        .frame(height: 1)
                                        .offset(y: -CGFloat(v) / CGFloat(max(scale.top, 1)) * 200)
                                }
                                StackedBars(buckets: bars, top: scale.top)
                            }
                            .frame(height: 200)
                            BarLabels(buckets: bars)
                        }
                    }
                    HStack(spacing: 14) {
                        ForEach(tiers) { tier in
                            HStack(spacing: 6) {
                                TierChip(tier: tier)
                                Text(tier.name).foregroundColor(Theme.muted)
                                Text("\(table[tier]?.count ?? 0)").fontWeight(.semibold).foregroundColor(Theme.text)
                            }
                            .font(.system(size: 13))
                        }
                    }
                }
                .padding(16)
                .background(Theme.card)
                .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.cardLine))
                .clipShape(RoundedRectangle(cornerRadius: 16))

                SectionLabel(text: "By confidence · \(range.caption.lowercased())").padding(.top, 6)
                VStack(spacing: 0) {
                    ForEach(tiers) { tier in
                        TierRow(tier: tier, figures: table[tier] ?? TierFigures(), shareOf: inRange.count)
                        Divider().overlay(Theme.line)
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.top, 20)
        }
    }

    private func rangeTrades(_ bars: [Bucket]) -> [Trade] {
        guard let first = bars.first, let last = bars.last else { return [] }
        return store.trades.filter { t in
            guard let at = t.time else { return false }
            return at >= first.start && at < last.end
        }
    }
}
