import SwiftUI

/// The app's colours: black, a warm brown summary block, and the tier
/// colours the Mac app uses (high green, medium blue, low grey).
enum Theme {
    static let ground = Color(hex: 0x141416)
    static let card = Color(hex: 0x1F1F22)
    static let cardLine = Color(hex: 0x2C2C30)
    static let line = Color(hex: 0x26262A)
    static let tabBar = Color(hex: 0x1B1B1E)
    static let text = Color(hex: 0xF2F2F3)
    static let muted = Color(hex: 0xA1A1A8)
    static let faint = Color(hex: 0x8E8E95)

    static let summary = Color(hex: 0x33261F)
    static let summaryInner = Color(hex: 0x2A1F19)
    static let summaryMuted = Color(hex: 0xC9BDB5)
    static let summaryText = Color(hex: 0xE8DCD4)

    static let win = Color(hex: 0x5FD68E)
    static let lose = Color(hex: 0xFF7A6E)
    static let future = Color(hex: 0x33333A)
}

extension Color {
    init(hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: 1
        )
    }
}

/// Times, days and money, the way the user reads them: 12-hour clock,
/// the phone's own time zone.
enum Format {
    private static func formatter(_ pattern: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone.current
        f.dateFormat = pattern
        return f
    }

    private static let clockFormatter = formatter("h:mm a")
    private static let hourFormatter = formatter("h a")
    private static let dayWordFormatter = formatter("EEE d")
    private static let monthDayFormatter = formatter("MMM d")
    private static let longDayFormatter = formatter("EEEE, MMM d")

    /// "1:14 PM"
    static func clock(_ date: Date) -> String { clockFormatter.string(from: date) }

    /// "2 PM" on the hour, else "1:14 PM".
    static func shortClock(_ date: Date) -> String {
        Calendar.current.component(.minute, from: date) == 0
            ? hourFormatter.string(from: date)
            : clockFormatter.string(from: date)
    }

    /// "Mon 23"
    static func dayWord(_ date: Date) -> String { dayWordFormatter.string(from: date) }

    /// "Nov 3"
    static func monthDay(_ date: Date) -> String { monthDayFormatter.string(from: date) }

    /// "Today", "Yesterday" or "Wednesday, Nov 25".
    static func dayTitle(_ date: Date, now: Date = Date()) -> String {
        let cal = Calendar.current
        if cal.isDate(date, inSameDayAs: now) { return "Today" }
        if let y = cal.date(byAdding: .day, value: -1, to: now), cal.isDate(date, inSameDayAs: y) {
            return "Yesterday"
        }
        return longDayFormatter.string(from: date)
    }

    /// "$1.24" from cents.
    static func dollars(_ cents: Double) -> String {
        String(format: "$%.2f", abs(cents) / 100)
    }

    /// "+$1.24" or "−$0.26" from cents.
    static func signed(_ cents: Double) -> String {
        (cents < 0 ? "\u{2212}" : "+") + dollars(cents)
    }

    /// "▲ +$1.24" or "▼ −$0.26".
    static func arrowed(_ cents: Double) -> String {
        (cents < 0 ? "▼ " : "▲ ") + signed(cents)
    }

    /// "73%", or "—" with nothing to divide.
    static func percent(_ part: Int, _ whole: Int) -> String {
        whole > 0 ? "\(Int((Double(part) / Double(whole) * 100).rounded()))%" : "—"
    }

    /// "49¢"
    static func shareCents(_ cents: Double) -> String {
        cents == cents.rounded() ? "\(Int(cents))¢" : String(format: "%.1f¢", cents)
    }
}
