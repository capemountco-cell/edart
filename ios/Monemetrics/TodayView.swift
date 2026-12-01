import SwiftUI

/// Today: the day's net after fees, trades by confidence tier, trades each
/// hour, and the latest trades. Only this setup's trades count.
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

        Page(requiresData: true) {
            VStack(alignment: .leading, spacing: 0) {
                AppHeader()

                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        MonoLabel("Today · after fees")
                        Spacer()
                        if store.loading {
                            ProgressView().tint(Theme.faint).scaleEffect(0.8)
                        } else if let updated = store.updated {
                            MonoLabel("Updated \(Format.clock(updated))", size: 10)
                        }
                    }
                    BigMoney(cents: net, size: 58)
                    Text(today.isEmpty
                        ? "No trades yet today"
                        : "\(today.count) \(today.count == 1 ? "trade" : "trades") · \(wins) won · \(today.count - wins) lost")
                        .font(.system(size: 14)).foregroundColor(Theme.muted)
                }
                .padding(.top, 26)
                .padding(.bottom, 18)

                StatusNotice()

                VStack(alignment: .leading, spacing: 12) {
                    MonoLabel("By confidence", size: 10)
                    TierSplitBar(table: table, tiers: tiers, height: 6)
                    VStack(spacing: 0) {
                        ForEach(tiers) { tier in
                            TierRow(tier: tier, figures: table[tier] ?? TierFigures())
                                .overlay(Rectangle().fill(Theme.line).frame(height: 1), alignment: .top)
                        }
                    }
                }
                .tile()

                VStack(alignment: .leading, spacing: 10) {
                    MonoLabel("Trades each hour", size: 10)
                    StackedBars(buckets: hours, top: scale.top)
                        .frame(height: 64)
                        .accessibilityLabel("Trades each hour today")
                    HStack {
                        MonoLabel("12 AM", size: 10)
                        Spacer()
                        MonoLabel("6 AM", size: 10)
                        Spacer()
                        MonoLabel("12 PM", size: 10)
                        Spacer()
                        MonoLabel("6 PM", size: 10)
                    }
                }
                .tile()
                .padding(.top, 12)

                if !today.isEmpty {
                    VStack(alignment: .leading, spacing: 0) {
                        MonoLabel("Latest trades", size: 10).padding(.bottom, 4)
                        ForEach(Array(today.prefix(5))) { trade in
                            TradeRow(trade: trade, showSentence: false)
                                .overlay(Rectangle().fill(Theme.line).frame(height: 1), alignment: .top)
                        }
                    }
                    .tile()
                    .padding(.top, 12)
                }

                Text("Trading runs on its own on the server. This app only shows what it did.")
                    .font(.system(size: 12))
                    .foregroundColor(Theme.faint)
                    .padding(.top, 14)
            }
            .padding(.horizontal, 20)
        }
    }
}
