import SwiftUI

extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        self.init(.sRGB,
                  red: Double((hex >> 16) & 0xFF) / 255,
                  green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255,
                  opacity: opacity)
    }
}

/// All colours of one theme: "Cairo Stone & Gold".
/// Dark mode (default) = warm basalt, light mode = limestone. Flat, solid backgrounds.
struct Palette {
    let background: Color
    let card: Color
    let field: Color
    let border: Color
    let text: Color
    let textSoft: Color
    let accentText: Color   // eyebrows, totals, links
    let iconTile: Color
    let iconTint: Color
    let chip: Color
    let success: Color
    let successBg: Color
    let danger: Color
    let dangerBg: Color
    let skeleton: Color
    let tabBar: Color
    let tabPill: Color
    let tabActive: Color
    let sheet: Color
    let balanceCard: Color      // stone card: basalt in dark mode, limestone in light mode
    let balanceNumber: Color    // the big balance figure
    let balanceLabel: Color     // "Available balance", "Hide", mobile credit row
    let balanceStrong: Color    // mobile credit amount
    let shadow: Color
    let isDark: Bool
    let gold = Color(hex: 0xF7C55A)
    let onGold = Color(hex: 0x131312)

    static let dark = Palette(
        background: Color(hex: 0x131312), card: Color(hex: 0x1E1D1B), field: Color(hex: 0x191816),
        border: Color(hex: 0x32302B),
        text: Color(hex: 0xF5F2EA), textSoft: Color(hex: 0xB5AFA4),
        accentText: Color(hex: 0xF2BD49),
        iconTile: Color(hex: 0x2A2824), iconTint: Color(hex: 0xF2BD49),
        chip: Color(hex: 0x252320),
        success: Color(hex: 0x34D399), successBg: Color(hex: 0x34D399, opacity: 0.14),
        danger: Color(hex: 0xF87171), dangerBg: Color(hex: 0xF87171, opacity: 0.14),
        skeleton: Color(hex: 0x2E2B26),
        tabBar: Color(hex: 0x1A1917), tabPill: Color(hex: 0x2E2B26),
        tabActive: Color(hex: 0xF2BD49),
        sheet: Color(hex: 0x1E1D1B),
        balanceCard: Color(hex: 0x29261F),
        balanceNumber: Color(hex: 0xF7C55A),
        balanceLabel: Color(hex: 0xC9C1B2),
        balanceStrong: Color(hex: 0xF5F2EA),
        shadow: .clear,
        isDark: true
    )

    static let light = Palette(
        background: Color(hex: 0xF2EFE7), card: .white, field: .white,
        border: Color(hex: 0xDDD7C9),
        text: Color(hex: 0x1C1A17), textSoft: Color(hex: 0x5C564D),
        accentText: Color(hex: 0x825400),
        iconTile: Color(hex: 0xEEE7D6), iconTint: Color(hex: 0x825400),
        chip: .white,
        success: Color(hex: 0x15803D), successBg: Color(hex: 0x15803D, opacity: 0.10),
        danger: Color(hex: 0xB91C1C), dangerBg: Color(hex: 0xB91C1C, opacity: 0.08),
        skeleton: Color(hex: 0xE4DED0),
        tabBar: .white, tabPill: Color(hex: 0xEEE7D6),
        tabActive: Color(hex: 0x825400),
        sheet: .white,
        balanceCard: Color(hex: 0xE7DFCC),
        balanceNumber: Color(hex: 0x6B4500),
        balanceLabel: Color(hex: 0x5C564D),
        balanceStrong: Color(hex: 0x1C1A17),
        shadow: Color(hex: 0x1C1A17, opacity: 0.06),
        isDark: false
    )
}

private struct PaletteKey: EnvironmentKey {
    static let defaultValue = Palette.dark
}

extension EnvironmentValues {
    var palette: Palette {
        get { self[PaletteKey.self] }
        set { self[PaletteKey.self] = newValue }
    }
}

/// The background: one flat colour (basalt in dark mode, limestone in light mode).
struct SkyBackground: View {
    @Environment(\.palette) private var palette

    var body: some View {
        // Stone background with two soft gold glows, so the glass has something to bend.
        ZStack {
            palette.background
            Circle()
                .fill(palette.gold.opacity(palette.isDark ? 0.16 : 0.30))
                .frame(width: 340, height: 340)
                .blur(radius: 90)
                .offset(x: 150, y: -300)
            Circle()
                .fill(Color(hex: 0xC9A46A).opacity(palette.isDark ? 0.12 : 0.25))
                .frame(width: 300, height: 300)
                .blur(radius: 90)
                .offset(x: -160, y: 320)
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
        .animation(.easeInOut(duration: 0.3), value: palette.isDark)
    }
}

// ---------- formatting ----------

enum Format {
    private static let number: NumberFormatter = {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.minimumFractionDigits = 2
        f.maximumFractionDigits = 2
        f.locale = Locale(identifier: "en_US")
        return f
    }()

    static func egp(_ value: Decimal) -> String {
        "\(number.string(from: NSDecimalNumber(decimal: value)) ?? "0.00") EGP"
    }

    static func signed(_ value: Decimal, incoming: Bool) -> String {
        (incoming ? "+" : "−") + egp(value)
    }

    /// "01012345678" -> "010 1234 5678"
    static func phone(_ digits: String) -> String {
        guard digits.count == 11 else { return digits }
        let chars = Array(digits)
        return "\(String(chars[0..<3])) \(String(chars[3..<7])) \(String(chars[7..<11]))"
    }

    static func fee(_ amount: Decimal) -> Decimal {
        var raw = amount * Decimal(string: "0.01")!
        var rounded = Decimal()
        NSDecimalRound(&rounded, &raw, 2, .plain)
        return rounded
    }

    /// Amount typed by the user, e.g. "500" or "500.5". nil if not a positive number.
    static func amount(_ text: String) -> Decimal? {
        let clean = text.replacingOccurrences(of: ",", with: "")
        guard let value = Decimal(string: clean, locale: Locale(identifier: "en_US")), value > 0
        else { return nil }
        return value
    }

    static func date(_ iso: String) -> Date? {
        // Django sends microseconds (6 digits). Drop them, then parse.
        let plain = iso.replacingOccurrences(of: #"\.\d+"#, with: "", options: .regularExpression)
        return ISO8601DateFormatter().date(from: plain)
    }

    /// "Today, 10:42 AM", "Yesterday", "18 May"
    static func when(_ iso: String) -> String {
        guard let date = date(iso) else { return "" }
        let calendar = Calendar.current
        let time = DateFormatter()
        time.locale = Locale(identifier: "en_US")
        if calendar.isDateInToday(date) {
            time.dateFormat = "h:mm a"
            return "Today, \(time.string(from: date))"
        }
        if calendar.isDateInYesterday(date) { return "Yesterday" }
        time.dateFormat = calendar.isDate(date, equalTo: Date(), toGranularity: .year) ? "d MMM" : "d MMM yyyy"
        return time.string(from: date)
    }

    static func full(_ iso: String) -> String {
        guard let date = date(iso) else { return "" }
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US")
        f.dateFormat = "d MMM yyyy, h:mm a"
        return f.string(from: date)
    }
}
