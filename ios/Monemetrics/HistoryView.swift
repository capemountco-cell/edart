import SwiftUI

/// History: trades since this setup started (today, for now), or over
/// yesterday, 7 days, 30 days or everything, grouped by day.
struct HistoryView: View {
    @EnvironmentObject private var store: Store
    @State private var choice: Choice = .setup

    enum Choice: String, CaseIterable, Identifiable {
        case setup, yesterday, week, month, all
        var id: String { rawValue }

        var label: String {
            switch self {
            case .setup: return "This setup"
            case .yesterday: return "Yesterday"
            case .week: return "7 days"
            case .month: return "30 days"
            case .all: return "All"
            }
        }

        /// How the sentence starts: "Since this setup started", "Yesterday"…
        var lead: String {
            switch self {
            case .setup: return "Since this setup started"
            case .yesterday: return "Yesterday"
            case .week: return "Over the last 7 days"
            case .month: return "Over the last 30 days"
            case .all: return "Over everything on record"
            }
        }
    }

    var body: some View {
        let shown = trades(for: choice)
        let net = shown.reduce(0) { $0 + $1.profit }
        let wins = shown.filter(\.won).count
        let fees = shown.reduce(0) { $0 + ($1.feesCents ?? 0) }
        let days = groupByDay(shown)

        Page {
            VStack(alignment: .leading, spacing: 6) {
                Text("History").font(.system(size: 32, weight: .bold)).foregroundColor(Theme.text)
                Text(choice == .setup ? "Since this setup started · today at 12:00 AM" : choice.label)
                    .font(.system(size: 15)).foregroundColor(Theme.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 20)
            .padding(.top, 20)
            .padding(.bottom, 14)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(Choice.allCases) { c in
                        Pill(label: c.label, selected: c == choice) {
                            choice = c
                            if c == .all { Task { await store.want(days: 365) } }
                        }
                    }
                }
                .padding(.horizontal, 20)
            }
            .padding(.bottom, 16)

            VStack(alignment: .leading, spacing: 14) {
                Text(sentence(count: shown.count, wins: wins, net: net))
                    .font(.system(size: 19, weight: .semibold))
                    .foregroundColor(Theme.text)
                    .fixedSize(horizontal: false, vertical: true)
                HStack {
                    figure("Trades", "\(shown.count)")
                    figure("Won", Format.percent(wins, shown.count))
                    figure("Fees", Format.dollars(fees))
                }
            }
            .padding(18)
            .background(Theme.summary)
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .padding(.horizontal, 20)

            VStack(spacing: 0) {
                if !store.hasToken {
                    Notice(text: "Add your Monemetrics token in More to see your trades.").padding(.top, 18)
                } else if let error = store.error {
                    Notice(text: error).padding(.top, 18)
                }
                ForEach(days, id: \.day) { group in
                    HStack(alignment: .firstTextBaseline) {
                        Text(Format.dayTitle(group.day, now: store.now)).font(.system(size: 15)).foregroundColor(Theme.muted)
                        Spacer()
                        let dayNet = group.trades.reduce(0) { $0 + $1.profit }
                        Text(Format.signed(dayNet))
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundColor(dayNet >= 0 ? Theme.win : Theme.lose)
                    }
                    .padding(.top, 20)
                    .padding(.bottom, 6)
                    ForEach(group.trades) { trade in
                        Divider().overlay(Theme.line)
                        TradeRow(trade: trade)
                    }
                }
            }
            .padding(.horizontal, 20)
        }
    }

    private func figure(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.system(size: 13)).foregroundColor(Theme.summaryMuted)
            Text(value).font(.system(size: 24, weight: .bold)).foregroundColor(Theme.text)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func sentence(count: Int, wins: Int, net: Double) -> String {
        if count == 0 { return "\(choice.lead), no trades finished." }
        let verb = net >= 0 ? "made" : "lost"
        return "\(choice.lead), Monemetrics \(verb) \(Format.dollars(net)) after fees: \(wins) \(wins == 1 ? "win" : "wins"), \(count - wins) \(count - wins == 1 ? "loss" : "losses")."
    }

    private func trades(for choice: Choice) -> [Trade] {
        let cal = Calendar.current
        let today = cal.startOfDay(for: store.now)
        let from: Date
        var to = Date.distantFuture
        switch choice {
        case .setup:
            from = today
        case .yesterday:
            from = cal.date(byAdding: .day, value: -1, to: today) ?? today
            to = today
        case .week:
            from = cal.date(byAdding: .day, value: -6, to: today) ?? today
        case .month:
            from = cal.date(byAdding: .day, value: -29, to: today) ?? today
        case .all:
            from = .distantPast
        }
        return store.trades.filter { t in
            guard let at = t.time else { return choice == .all }
            return at >= from && at < to
        }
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
