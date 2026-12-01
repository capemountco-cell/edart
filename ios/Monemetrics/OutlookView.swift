import SwiftUI

/// Outlook: today so far and where it is heading, then what could happen
/// over the next hour, day, week or month at this setup's win rate. Only
/// profit and loss, never a balance; nothing here trades.
struct OutlookView: View {
    @EnvironmentObject private var store: Store
    @State private var horizon: Horizon = .week
    @State private var mode: BetMode = .flat
    @State private var cache: [String: OutlookResult] = [:]

    var body: some View {
        let current = store.current
        let today = store.today
        let stats = SetupStats.from(current, since: store.setupStart, now: store.now)
        let net = today.reduce(0) { $0 + $1.profit }
        let key = stats.map(cacheKey) ?? "none"

        Page(requiresData: true) {
            VStack(alignment: .leading, spacing: 0) {
                AppHeader()

                VStack(alignment: .leading, spacing: 8) {
                    MonoLabel("Today · after fees")
                    BigMoney(cents: net, size: 58)
                    Text(todayLine(today))
                        .font(.system(size: 14)).foregroundColor(Theme.muted)
                }
                .padding(.top, 26)
                .padding(.bottom, 18)

                StatusNotice()

                if let stats {
                    projections(stats: stats, net: net, today: today, result: cache[key])
                } else {
                    waiting(count: current.count)
                }
            }
            .padding(.horizontal, 20)
        }
        .task(id: key) {
            if let stats { await computeIfNeeded(stats: stats, key: key) }
        }
    }

    /// Before there are enough real trades: say so, and show no figures.
    private func waiting(count: Int) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            MonoLabel("Outlook", size: 10)
            Text("Projections start after \(SetupStats.minTrades) trades in this setup (\(count) so far).")
                .font(.system(size: 16, weight: .semibold)).foregroundColor(Theme.text)
                .fixedSize(horizontal: false, vertical: true)
            Text("They use only this setup’s own trades: how often it wins, what a win pays and how fast it trades. Nothing is assumed.")
                .font(.system(size: 13)).foregroundColor(Theme.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .tile()
    }

    @ViewBuilder
    private func projections(stats: SetupStats, net: Double, today: [Trade], result: OutlookResult?) -> some View {
        let cone = TodayCone.compute(stats: stats, todayNet: net, now: store.now)
        VStack(alignment: .leading, spacing: 12) {
            TodayChart(trades: today, cone: cone, now: store.now)
                .frame(height: 120)
            HStack {
                MonoLabel("12 AM", size: 10)
                Spacer()
                MonoLabel("Now", size: 10)
                Spacer()
                MonoLabel("Midnight", size: 10)
            }
            Rectangle().fill(Theme.cardLine).frame(height: 1)
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    MonoLabel("Likely by midnight", size: 10)
                    Text(Format.money(cone.typical))
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundColor(Theme.tone(cone.typical))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .leading, spacing: 4) {
                    MonoLabel("8 in 10 land in", size: 10)
                    Text("\(Format.money(cone.bad)) to \(Format.money(cone.good))")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundColor(Theme.text)
                        .minimumScaleFactor(0.7)
                        .lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .tile()

        MonoLabel("Outlook").padding(.top, 28).padding(.bottom, 12)
        Segmented(options: Horizon.allCases.map(\.label), selected: horizon.rawValue) { i in
            horizon = Horizon(rawValue: i) ?? .week
        }
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .firstTextBaseline) {
                MonoLabel(horizon.period, size: 10)
                Spacer()
                Text("≈ \(result?.trades ?? horizon.trades(perDay: stats.perDay)) trades at this pace")
                    .font(.system(size: 12)).foregroundColor(Theme.faint)
            }
            if let result {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Likely").font(.system(size: 13)).foregroundColor(Theme.muted)
                    Text(Format.money(result.here.typical))
                        .font(.system(size: 40, weight: .semibold))
                        .tracking(-1.2)
                        .foregroundColor(Theme.tone(result.here.typical))
                        .minimumScaleFactor(0.6)
                        .lineLimit(1)
                }
                VStack(spacing: 8) {
                    RangeBar(bad: result.here.bad, good: result.here.good, typical: result.here.typical)
                        .frame(height: 12)
                    HStack {
                        (Text("Bad ").foregroundColor(Theme.muted)
                            + Text(Format.money(result.here.bad)).bold().foregroundColor(Theme.tone(result.here.bad)))
                        Spacer()
                        (Text("Good ").foregroundColor(Theme.muted)
                            + Text(Format.money(result.here.good)).bold().foregroundColor(Theme.tone(result.here.good)))
                    }
                    .font(.system(size: 13))
                }
                Rectangle().fill(Theme.cardLine).frame(height: 1)
                HStack {
                    Text("Chance it ends down").font(.system(size: 14)).foregroundColor(Theme.muted)
                    Spacer()
                    Text(percent(result.here.chanceDown))
                        .font(.system(size: 20, weight: .semibold)).foregroundColor(Theme.text)
                }
            } else {
                HStack(spacing: 10) {
                    ProgressView().tint(Theme.muted)
                    Text("Working it out…").font(.system(size: 14)).foregroundColor(Theme.muted)
                }
                .frame(maxWidth: .infinity, minHeight: 150)
            }
        }
        .tile(padding: 18, strong: true)
        .padding(.top, 12)

        HStack(spacing: 8) {
            ForEach(BetMode.allCases) { m in
                Button { mode = m } label: {
                    Text(m.label)
                        .font(.system(size: 14, weight: .medium))
                        .frame(maxWidth: .infinity, minHeight: 40)
                        .foregroundColor(m == mode ? Theme.gold : Theme.muted)
                        .background(m == mode ? Theme.gold.opacity(0.08) : Color.white.opacity(0.02))
                        .overlay(RoundedRectangle(cornerRadius: 10)
                            .stroke(m == mode ? Theme.gold.opacity(0.55) : Theme.cardLine))
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(m == mode ? .isSelected : [])
            }
        }
        .padding(.top, 12)

        VStack(alignment: .leading, spacing: 0) {
            HStack {
                MonoLabel("If the win rate is", size: 10)
                Spacer()
                Text("BREAK-EVEN \(percentOne(stats.breakEven))")
                    .font(.system(size: 10, weight: .medium, design: .monospaced))
                    .tracking(0.8)
                    .foregroundColor(Theme.gold)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(Theme.gold.opacity(0.45)))
            }
            .padding(.bottom, 10)
            ForEach(OutlookResult.rowRates, id: \.self) { rate in
                let outcome = result?.rows.first(where: { $0.rate == rate })?.outcome
                HStack(spacing: 10) {
                    HStack(spacing: 6) {
                        Text(percent(rate)).font(.system(size: 15, weight: .semibold)).foregroundColor(Theme.text)
                        if nearest(stats.winRate) == rate {
                            Circle().fill(Theme.gold).frame(width: 6, height: 6)
                                .accessibilityLabel("closest to this setup so far")
                        }
                    }
                    .frame(width: 76, alignment: .leading)
                    Text(outcome.map { Format.money($0.typical) } ?? "—")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundColor(outcome.map { Theme.tone($0.typical) } ?? Theme.faint)
                    Spacer()
                    Text(outcome.map { "\(percent($0.chanceDown)) down" } ?? "")
                        .font(.system(size: 13)).foregroundColor(Theme.muted)
                }
                .frame(minHeight: 48)
                .overlay(Rectangle().fill(Theme.line).frame(height: 1), alignment: .top)
                .accessibilityElement(children: .combine)
            }
        }
        .tile(padding: 16)
        .padding(.top, 16)

        (Text("● ").foregroundColor(Theme.gold) + Text(footnote(stats)).foregroundColor(Theme.faint))
            .font(.system(size: 12))
            .lineSpacing(3)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.top, 10)
    }

    private func cacheKey(_ s: SetupStats) -> String {
        "\(horizon.rawValue)-\(mode.rawValue)-\(s.trades)-\(s.wins)-\(Int(s.winFraction * 10_000))-\(Int(s.perDay * 10))"
    }

    /// The simulation, off the main thread; each (horizon, mode) once per
    /// change in the setup's figures.
    private func computeIfNeeded(stats: SetupStats, key: String) async {
        if cache[key] != nil { return }
        let h = horizon, m = mode
        let result = await Task.detached(priority: .userInitiated) {
            OutlookResult.compute(stats: stats, horizon: h, mode: m)
        }.value
        cache[key] = result
    }

    private func todayLine(_ today: [Trade]) -> String {
        if today.isEmpty { return "No trades yet today" }
        let wins = today.filter(\.won).count
        var line = "\(today.count) \(today.count == 1 ? "trade" : "trades") · \(wins) won"
        if let last = today.first?.time { line += " · last at \(Format.clock(last))" }
        return line
    }

    private func nearest(_ p: Double) -> Double {
        OutlookResult.rowRates.min { abs($0 - p) < abs($1 - p) } ?? 0.9
    }

    private func footnote(_ s: SetupStats) -> String {
        let w = s.wilson
        return "Now \(percent(s.winRate)) (\(s.wins) of \(s.trades)). Too few trades to be sure: the true rate could be \(percent(w.low))–\(percent(w.high)). What-ifs, not promises."
    }
}

private func percent(_ x: Double) -> String { "\(Int((x * 100).rounded()))%" }
private func percentOne(_ x: Double) -> String { String(format: "%.1f%%", x * 100) }

/// "Monemetrics" and the status chip, at the top of every tab: LIVE (gold
/// dot) only after a successful fetch in the last two minutes, otherwise
/// NOT CONNECTED.
struct AppHeader: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        let live = store.isLive
        HStack {
            Text("Monemetrics").font(.system(size: 17, weight: .semibold)).foregroundColor(Theme.text)
            Spacer()
            HStack(spacing: 7) {
                if live {
                    Circle().fill(Theme.gold).frame(width: 6, height: 6)
                        .overlay(Circle().stroke(Theme.gold.opacity(0.18), lineWidth: 3))
                }
                MonoLabel(live ? "Live" : "Not connected", color: live ? Theme.muted : Theme.faint)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(Color.white.opacity(0.02))
            .overlay(Capsule().stroke(Theme.cardLine))
            .clipShape(Capsule())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(live ? "Live: trades loaded in the last two minutes" : "Not connected")
        }
        .padding(.top, 12)
    }
}

/// A money figure in big type, the top bright and the bottom settling to grey.
struct BigMoney: View {
    let cents: Double
    var size: CGFloat = 58

    var body: some View {
        Text(Format.money(cents))
            .font(.system(size: size, weight: .semibold))
            .tracking(-size * 0.035)
            .foregroundStyle(
                LinearGradient(
                    colors: [Color.white, Color.white.opacity(0.92), Color.white.opacity(0.6)],
                    startPoint: .top,
                    endPoint: .bottom
                )
            )
            .minimumScaleFactor(0.5)
            .lineLimit(1)
    }
}

/// Hour / Day / Week / Month: a dark segmented control.
struct Segmented: View {
    let options: [String]
    let selected: Int
    let pick: (Int) -> Void

    var body: some View {
        HStack(spacing: 2) {
            ForEach(Array(options.enumerated()), id: \.offset) { i, label in
                Button { pick(i) } label: {
                    Text(label)
                        .font(.system(size: 14, weight: .medium))
                        .frame(maxWidth: .infinity, minHeight: 36)
                        .foregroundColor(i == selected ? Theme.text : Theme.faint)
                        .background(i == selected ? Theme.raised : Color.clear)
                        .overlay(RoundedRectangle(cornerRadius: 9).stroke(i == selected ? Theme.strongLine : Color.clear))
                        .clipShape(RoundedRectangle(cornerRadius: 9))
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(i == selected ? .isSelected : [])
            }
        }
        .padding(3)
        .background(Theme.surface)
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.cardLine))
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}

/// Bad to good as a bar, a mark at zero and a ring at typical.
struct RangeBar: View {
    let bad: Double
    let good: Double
    let typical: Double

    var body: some View {
        GeometryReader { geo in
            let lo = min(0, bad)
            let hi = max(0, good)
            let span = max(hi - lo, 0.0001)
            let x: (Double) -> CGFloat = { v in geo.size.width * CGFloat((v - lo) / span) }
            ZStack(alignment: .leading) {
                Capsule().fill(Color.white.opacity(0.08)).frame(height: 2)
                Capsule()
                    .fill(LinearGradient(colors: [Theme.tone(bad), Theme.tone(good)], startPoint: .leading, endPoint: .trailing))
                    .opacity(0.85)
                    .frame(width: max(2, x(good) - x(bad)), height: 4)
                    .offset(x: x(bad))
                Rectangle().fill(Color.white.opacity(0.35)).frame(width: 1, height: 16).offset(x: x(0))
                Circle()
                    .fill(Theme.ground)
                    .overlay(Circle().stroke(Theme.text, lineWidth: 2))
                    .frame(width: 12, height: 12)
                    .offset(x: x(typical) - 6)
            }
            .frame(maxHeight: .infinity)
        }
        .accessibilityElement()
        .accessibilityLabel("From \(Format.money(bad)) to \(Format.money(good)), likely \(Format.money(typical))")
    }
}

/// Today's running profit, then a dashed typical line and a faint gold
/// band to midnight.
struct TodayChart: View {
    let trades: [Trade]
    let cone: TodayCone
    let now: Date

    /// Where the day's running total stood after each trade: (share of the
    /// day, cents), from midnight to now.
    private var path: (points: [(Double, Double)], nowX: Double, running: Double) {
        let dayStart = Calendar.current.startOfDay(for: now)
        let dayLength: TimeInterval = 86_400
        let sorted = trades.compactMap { t -> (Date, Double)? in
            guard let at = t.time else { return nil }
            return (at, t.profit)
        }
        .sorted { $0.0 < $1.0 }
        var points: [(Double, Double)] = [(0, 0)]
        var running = 0.0
        for (at, p) in sorted {
            running += p
            points.append((at.timeIntervalSince(dayStart) / dayLength, running))
        }
        let nowX = min(1, max(0, now.timeIntervalSince(dayStart) / dayLength))
        points.append((nowX, running))
        return (points, nowX, running)
    }

    var body: some View {
        GeometryReader { geo in
            let data = path
            let points = data.points
            let nowX = data.nowX
            let running = data.running
            let values = points.map { $0.1 } + [cone.bad, cone.good, 0]
            let lo = (values.min() ?? 0) - 5
            let hi = (values.max() ?? 0) + 5
            let w = geo.size.width
            let h = geo.size.height
            let X: (Double) -> CGFloat = { CGFloat($0) * w }
            let Y: (Double) -> CGFloat = { h - CGFloat(($0 - lo) / max(hi - lo, 0.0001)) * (h - 10) - 5 }
            let steps = 16

            ZStack {
                Path { p in
                    p.move(to: CGPoint(x: 0, y: Y(0)))
                    p.addLine(to: CGPoint(x: w, y: Y(0)))
                }
                .stroke(Color.white.opacity(0.12), lineWidth: 1)

                Path { p in
                    for i in 0...steps {
                        let f = Double(i) / Double(steps)
                        let c = cone.at(f)
                        let pt = CGPoint(x: X(nowX + (1 - nowX) * f), y: Y(c.high))
                        if i == 0 { p.move(to: pt) } else { p.addLine(to: pt) }
                    }
                    for i in stride(from: steps, through: 0, by: -1) {
                        let f = Double(i) / Double(steps)
                        p.addLine(to: CGPoint(x: X(nowX + (1 - nowX) * f), y: Y(cone.at(f).low)))
                    }
                    p.closeSubpath()
                }
                .fill(Theme.gold.opacity(0.10))

                Path { p in
                    for i in 0...steps {
                        let f = Double(i) / Double(steps)
                        let pt = CGPoint(x: X(nowX + (1 - nowX) * f), y: Y(cone.at(f).typical))
                        if i == 0 { p.move(to: pt) } else { p.addLine(to: pt) }
                    }
                }
                .stroke(Theme.gold, style: StrokeStyle(lineWidth: 1.5, dash: [4, 4]))

                Path { p in
                    for (i, pt) in points.enumerated() {
                        let cg = CGPoint(x: X(pt.0), y: Y(pt.1))
                        if i == 0 { p.move(to: cg) } else { p.addLine(to: cg) }
                    }
                }
                .stroke(Theme.text, style: StrokeStyle(lineWidth: 2, lineJoin: .round))

                Circle().fill(Theme.text.opacity(0.12)).frame(width: 16, height: 16)
                    .position(x: X(nowX), y: Y(running))
                Circle().fill(Theme.text).frame(width: 8, height: 8)
                    .position(x: X(nowX), y: Y(running))
            }
        }
        .accessibilityElement()
        .accessibilityLabel("Today so far \(Format.money(cone.nowCents)); likely \(Format.money(cone.typical)) by midnight")
    }
}

/// The last load failed (the figures shown are from an earlier one).
struct StatusNotice: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        if let error = store.error {
            Notice(text: error).padding(.bottom, 16)
        }
    }
}

/// The one thing a data tab shows before any trades have loaded: no
/// token, a failed fetch, or still connecting. No zero-filled figures.
struct NotConnectedState: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            MonoLabel(store.hasToken && store.error == nil ? "Connecting" : "Not connected", size: 10)
            Text(message)
                .font(.system(size: 16, weight: .semibold)).foregroundColor(Theme.text)
                .fixedSize(horizontal: false, vertical: true)
            if store.loading {
                ProgressView().tint(Theme.muted).padding(.top, 4)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .tile()
        .padding(.top, 26)
    }

    private var message: String {
        if !store.hasToken { return "Add your Monemetrics token in More to see your trades." }
        if let error = store.error { return error }
        return "Loading your trades…"
    }
}
