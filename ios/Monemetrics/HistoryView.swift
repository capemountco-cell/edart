import SwiftUI

/// History: every trade since the current setup began, grouped by day.
/// Nothing older: trades from earlier setups would skew every figure.
struct HistoryView: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        let shown = store.current
        let net = shown.reduce(0) { $0 + $1.profit }
        let wins = shown.filter(\.won).count
        let fees = shown.reduce(0) { $0 + ($1.feesCents ?? 0) }
        let days = groupByDay(shown)

        Page(requiresData: true) {
            VStack(alignment: .leading, spacing: 0) {
                AppHeader()

                VStack(alignment: .leading, spacing: 8) {
                    MonoLabel("Since this setup started")
                    BigMoney(cents: net, size: 48)
                    Text(startLine).font(.system(size: 14)).foregroundColor(Theme.muted)
                }
                .padding(.top, 26)
                .padding(.bottom, 18)

                StatusNotice()

                HStack(spacing: 0) {
                    figure("Trades", "\(shown.count)")
                    figure("Won", Format.percent(wins, shown.count))
                    figure("Fees", Format.dollars(fees))
                }
                .tile()

                if days.isEmpty {
                    Text("No trades yet in this setup.")
                        .font(.system(size: 14)).foregroundColor(Theme.muted)
                        .padding(.top, 18)
                }

                ForEach(days, id: \.day) { group in
                    let dayNet = group.trades.reduce(0) { $0 + $1.profit }
                    VStack(alignment: .leading, spacing: 0) {
                        HStack(alignment: .firstTextBaseline) {
                            MonoLabel(Format.dayTitle(group.day, now: store.now), size: 10)
                            Spacer()
                            Text(Format.arrowed(dayNet))
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundColor(Theme.tone(dayNet))
                        }
                        .padding(.bottom, 4)
                        ForEach(group.trades) { trade in
                            TradeRow(trade: trade)
                                .overlay(Rectangle().fill(Theme.line).frame(height: 1), alignment: .top)
                        }
                    }
                    .tile()
                    .padding(.top, 12)
                }
            }
            .padding(.horizontal, 20)
        }
    }

    /// "Began today at 3:27 AM" (or "Counting from midnight").
    private var startLine: String {
        guard let since = store.setupSince, since <= store.now else { return "Counting from midnight" }
        return "Began \(Format.dayTitle(since, now: store.now).lowercased() == "today" ? "today" : Format.dayTitle(since, now: store.now)) at \(Format.clock(since))"
    }

    private func figure(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            MonoLabel(label, size: 10)
            Text(value).font(.system(size: 22, weight: .semibold)).foregroundColor(Theme.text)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private struct DayGroup {
        let day: Date
        let trades: [Trade]
    }

    private func groupByDay(_ trades: [Trade]) -> [DayGroup] {
        let cal = Calendar.current
        var order: [Date] = []
        var map: [Date: [Trade]] = [:]
        for t in trades {
            let day = cal.startOfDay(for: t.time ?? .distantPast)
            if map[day] == nil { order.append(day) }
            map[day, default: []].append(t)
        }
        return order.map { DayGroup(day: $0, trades: map[$0] ?? []) }
    }
}
