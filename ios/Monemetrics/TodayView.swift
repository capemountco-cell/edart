import SwiftUI

/// Today: the day's net after fees in big numbers, trades by tier, trades
/// each hour, each tier's results and the latest trades.
struct TodayView: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        let today = store.today
        let table = tierTable(today)
        let tiers = tiersShown(today)
        let net = today.reduce(0) { $0 + $1.profit }
        let wins = today.filter(\.won).count
        let hours = buckets(today, range: .day, size: RangeKey.day.sizes[1], now: store.now)
        let scale = chartScale(hours.map(\.total).max() ?? 0)

        Page {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text("Today, after fees").font(.system(size: 15)).foregroundColor(Theme.summaryMuted)
                    Spacer()
                    if store.loading {
                        ProgressView().tint(Theme.summaryMuted)
                    } else if let updated = store.updated {
                        Text("Updated \(Format.clock(updated))").font(.system(size: 13)).foregroundColor(Theme.summaryMuted)
                    }
                }
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(today.isEmpty ? "$0.00" : Format.signed(net))
                        .font(.system(size: 52, weight: .semibold))
                        .foregroundColor(Theme.text)
                        .minimumScaleFactor(0.6)
                        .lineLimit(1)
                    Text("\(today.count) \(today.count == 1 ? "trade" : "trades")")
                        .font(.system(size: 17)).foregroundColor(Theme.summaryMuted)
                }
                TierSplitBar(table: table, tiers: tiers)
                HStack {
                    Text("Won \(wins) · lost \(today.count - wins)")
                    Spacer()
                    if let last = today.first?.time { Text("Last trade \(Format.clock(last))") }
                }
                .font(.system(size: 14))
                .foregroundColor(Theme.summaryMuted)
                StackedBars(buckets: hours, top: scale.top, futureColor: Color(hex: 0x4A3A31))
                    .frame(height: 56)
                    .padding(.horizontal, 8)
                    .padding(.top, 8)
                    .background(Theme.summaryInner)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                    .accessibilityLabel("Trades each hour today")
                Text(sentence(today: today, table: table, net: net))
                    .font(.system(size: 14)).foregroundColor(Theme.summaryText)
            }
            .padding(.horizontal, 20)
            .padding(.top, 20)
            .padding(.bottom, 22)
            .background(Theme.summary)

            VStack(spacing: 0) {
                if !store.hasToken {
                    Notice(text: "Add your Monemetrics token in More to see your trades.").padding(.top, 18)
                } else if let error = store.error {
                    Notice(text: error).padding(.top, 18)
                }

                SectionLabel(text: "By confidence").padding(.top, 18)
                ForEach(tiers) { tier in
                    TierRow(tier: tier, figures: table[tier] ?? TierFigures())
                    if tier != tiers.last { Divider().overlay(Theme.line) }
                }

                if !today.isEmpty {
                    Divider().overlay(Theme.line).padding(.vertical, 8)
                    SectionLabel(text: "Latest trades").padding(.top, 6)
                    ForEach(Array(today.prefix(5))) { trade in
                        TradeRow(trade: trade, showSentence: false)
                        Divider().overlay(Theme.line)
                    }
                }

                Text("Trading runs on its own on the server. This app only shows what it did.")
                    .font(.system(size: 13))
                    .foregroundColor(Theme.faint)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 18)
            }
            .padding(.horizontal, 20)
        }
    }

    private func sentence(today: [Trade], table: [Tier: TierFigures], net: Double) -> String {
        if today.isEmpty { return "No trades yet today." }
        let high = table[.high] ?? TierFigures()
        let direction = net > 0 ? "Up \(Format.dollars(net)) today." : net < 0 ? "Down \(Format.dollars(net)) today." : "Even today."
        if high.count == 0 { return direction }
        return "\(direction) High confidence won \(high.wins) of \(high.count)."
    }
}
