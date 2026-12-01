import SwiftUI

/// Camu's dark look: a near-black ground, cards with a faint top-lit
/// gradient and a hairline border, small uppercase mono labels, one gold
/// accent. Green and red mean up and down, always with a sign or arrow.
enum Theme {
    static let ground = Color(hex: 0x0A0A0B)
    static let surface = Color(hex: 0x101012)
    static let card = Color(hex: 0x141416)
    static let raised = Color(hex: 0x1C1C1F)
    static let cardLine = Color.white.opacity(0.075)
    static let strongLine = Color.white.opacity(0.12)
    static let line = Color.white.opacity(0.06)
    static let tabBar = Color(hex: 0x101012)
    static let text = Color(hex: 0xEDEDF0)
    static let muted = Color(hex: 0xA3A3A9)
    static let faint = Color(hex: 0x7E7E85)

    static let gold = Color(hex: 0xF0BF3A)
    static let win = Color(hex: 0x5EBF5E)
    static let lose = Color(hex: 0xF2555A)
    static let future = Color.white.opacity(0.1)

    /// Up green, down red.
    static func tone(_ cents: Double) -> Color { cents < 0 ? lose : win }
}

/// "TODAY · AFTER FEES": the small uppercase mono label.
struct MonoLabel: View {
    let text: String
    var color: Color = Theme.faint
    var size: CGFloat = 11

    init(_ text: String, color: Color = Theme.faint, size: CGFloat = 11) {
        self.text = text
        self.color = color
        self.size = size
    }

    var body: some View {
        Text(text.uppercased())
            .font(.system(size: size, weight: .medium, design: .monospaced))
            .tracking(size * 0.14)
            .foregroundColor(color)
    }
}

/// A card: faint top-lit gradient over the ground, hairline border.
struct Tile: ViewModifier {
    var padding: CGFloat = 16
    var strong = false

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                LinearGradient(
                    colors: [Color.white.opacity(strong ? 0.035 : 0.03), Color.white.opacity(0.008)],
                    startPoint: .top,
                    endPoint: .bottom
                )
            )
            .background(Theme.ground)
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(strong ? Theme.strongLine : Theme.cardLine, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 16))
    }
}

extension View {
    func tile(padding: CGFloat = 16, strong: Bool = false) -> some View {
        modifier(Tile(padding: padding, strong: strong))
    }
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

    /// "+$1.24", "−$0.26", or "+$1,713" from $1,000 up.
    static func money(_ cents: Double) -> String {
        let dollars = abs(cents) / 100
        let sign = cents < 0 ? "\u{2212}" : "+"
        if dollars >= 1000 {
            let f = NumberFormatter()
            f.numberStyle = .decimal
            f.maximumFractionDigits = 0
            return sign + "$" + (f.string(from: NSNumber(value: dollars.rounded())) ?? String(Int(dollars)))
        }
        return sign + String(format: "$%.2f", dollars)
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
