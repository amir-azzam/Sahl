import SwiftUI

// Small building blocks used by every screen, so all screens look the same.

/// The gold "Z" logo.
struct LogoMark: View {
    var size: CGFloat = 32

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.28)
            .fill(Color(hex: 0xF7C55A))
            .frame(width: size, height: size)
            .overlay(ZShape().stroke(Color(hex: 0x0B1026),
                                     style: StrokeStyle(lineWidth: size * 0.08, lineCap: .round, lineJoin: .round))
                .padding(size * 0.3))
            .accessibilityHidden(true)
    }
}

struct ZShape: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.minY))
        p.addLine(to: CGPoint(x: r.minX, y: r.maxY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
        p.move(to: CGPoint(x: r.minX + r.width * 0.2, y: r.midY))
        p.addLine(to: CGPoint(x: r.maxX - r.width * 0.2, y: r.midY))
        return p
    }
}

/// Header of a tab screen: logo + title, and the customer's initials on the right.
struct TabHeader: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    let title: String
    var showAvatar = true

    var body: some View {
        HStack(spacing: 10) {
            LogoMark()
            Text(title).font(.system(size: 17, weight: .semibold)).foregroundStyle(palette.text)
            Spacer()
            if showAvatar {
                Button { store.tab = .profile } label: { Avatar(name: store.profile?.name ?? "") }
                    .accessibilityLabel("Profile")
            }
        }
        .padding(.top, 4)
    }
}

/// Round badge with the first letters of the name, e.g. "NA" for Nour Ahmed.
struct Avatar: View {
    @Environment(\.palette) private var palette
    let name: String
    var size: CGFloat = 38

    private var initials: String {
        String(name.split(separator: " ").compactMap(\.first).prefix(2)).uppercased()
    }

    var body: some View {
        Text(initials.isEmpty ? "Z" : initials)
            .font(.system(size: size * 0.36, weight: .bold))
            .foregroundStyle(palette.isDark ? palette.gold : palette.accentText)
            .frame(width: size, height: size)
            .liquidGlass(palette, in: Circle(), interactive: true)
    }
}

/// Header of a pushed screen: back chevron + title.
struct BackBar: View {
    @Environment(\.palette) private var palette
    let title: String
    let onBack: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            GlassIconButton(systemName: "chevron.left", action: onBack)
                .accessibilityLabel("Back")
            Text(title).font(.system(size: 17, weight: .semibold))
            Spacer()
        }
        .foregroundStyle(palette.text)
    }
}

/// Small gold caps line above a title, e.g. "WALLET SERVICES / EGP".
struct Eyebrow: View {
    @Environment(\.palette) private var palette
    let text: String

    var body: some View {
        Text(text.uppercased())
            .font(.system(size: 13, weight: .bold))
            .kerning(1)
            .foregroundStyle(palette.accentText)
    }
}

struct Heading: View {
    @Environment(\.palette) private var palette
    let title: String
    var subtitle: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.system(size: 26, weight: .bold)).foregroundStyle(palette.text)
            if let subtitle {
                Text(subtitle).font(.system(size: 16)).foregroundStyle(palette.textSoft)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// ---------- buttons ----------

struct PrimaryButton: View {
    @Environment(\.palette) private var palette
    let title: String
    var icon: String? = nil
    var loading = false
    var enabled = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if loading {
                    ProgressView().tint(palette.onGold)
                } else if let icon {
                    Image(systemName: icon)
                }
                Text(title)
            }
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(enabled ? palette.onGold : palette.textSoft)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(enabled ? palette.gold : palette.field, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(enabled ? Color.clear : palette.border))
        }
        .disabled(!enabled || loading)
    }
}

struct SecondaryButton: View {
    @Environment(\.palette) private var palette
    let title: String
    var icon: String? = nil
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if let icon { Image(systemName: icon) }
                Text(title)
            }
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(palette.text)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(palette.card, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(palette.border))
        }
    }
}

struct DangerButton: View {
    @Environment(\.palette) private var palette
    let title: String
    var icon: String? = nil
    var loading = false
    var enabled = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if loading { ProgressView().tint(palette.danger) }
                else if let icon { Image(systemName: icon) }
                Text(title)
            }
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(palette.danger)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(palette.dangerBg, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(palette.danger.opacity(0.25)))
            .opacity(enabled ? 1 : 0.5)
        }
        .disabled(!enabled || loading)
    }
}

/// Gold text link with a chevron, e.g. "See all >".
struct LinkButton: View {
    @Environment(\.palette) private var palette
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Text(title)
                Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold))
            }
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(palette.accentText)
            .frame(minHeight: 44)
        }
    }
}

// ---------- cards ----------

struct CardStyle: ViewModifier {
    @Environment(\.palette) private var palette
    var padding: CGFloat = 16

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(palette.card, in: RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(palette.border))
            .shadow(color: palette.shadow, radius: 6, y: 2)
    }
}

extension View {
    func card(padding: CGFloat = 16) -> some View { modifier(CardStyle(padding: padding)) }
}

struct Badge: View {
    @Environment(\.palette) private var palette
    enum Kind { case success, danger }
    let text: String
    var kind: Kind = .success

    var body: some View {
        Text(text)
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(kind == .success ? palette.success : palette.danger)
            .padding(.horizontal, 10).padding(.vertical, 5)
            .background(kind == .success ? palette.successBg : palette.dangerBg, in: Capsule())
    }
}

struct IconTile: View {
    @Environment(\.palette) private var palette
    let systemName: String
    /// Money coming in gets a green tile.
    var incoming = false

    var body: some View {
        Image(systemName: systemName)
            .font(.system(size: 16, weight: .semibold))
            .foregroundStyle(incoming ? palette.success : palette.iconTint)
            .frame(width: 34, height: 34)
            .background(incoming ? palette.successBg : palette.iconTile, in: RoundedRectangle(cornerRadius: 9))
    }
}

/// A tappable list row: icon, title, subtitle, chevron.
struct NavRow: View {
    @Environment(\.palette) private var palette
    let icon: String
    let title: String
    var subtitle: String? = nil
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                IconTile(systemName: icon)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.system(size: 16, weight: .semibold)).foregroundStyle(palette.text)
                    if let subtitle {
                        Text(subtitle).font(.system(size: 14)).foregroundStyle(palette.textSoft)
                    }
                }
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(palette.text)
            }
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
    }
}

/// "Amount / Fee 1% / Total" box shown before every payment.
struct SummaryCard: View {
    @Environment(\.palette) private var palette
    var rows: [(String, String)] = []
    let amount: Decimal

    var body: some View {
        VStack(spacing: 10) {
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                line(row.0, row.1)
            }
            line("Amount", Format.egp(amount))
            line("Fee 1%", Format.egp(Format.fee(amount)))
            HStack {
                Text("Total").font(.system(size: 14, weight: .semibold)).foregroundStyle(palette.text)
                Spacer()
                Text(Format.egp(amount + Format.fee(amount)))
                    .font(.system(size: 18, weight: .bold)).foregroundStyle(palette.accentText)
            }
        }
        .card(padding: 14)
    }

    private func line(_ label: String, _ value: String) -> some View {
        HStack(alignment: .top) {
            Text(label).font(.system(size: 14)).foregroundStyle(palette.textSoft)
            Spacer(minLength: 16)
            Text(value).font(.system(size: 14, weight: .semibold)).foregroundStyle(palette.text)
                .multilineTextAlignment(.trailing)
        }
    }
}

// ---------- inputs ----------

struct InputField: View {
    @Environment(\.palette) private var palette
    let label: String
    @Binding var text: String
    var placeholder = ""
    var keyboard: UIKeyboardType = .default
    var hint: String? = nil
    var error: String? = nil
    var maxLength: Int? = nil
    var disabled = false

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.system(size: 14, weight: .semibold)).foregroundStyle(palette.text)
            TextField("", text: $text,
                      prompt: Text(placeholder).foregroundColor(palette.textSoft.opacity(0.6)))
                .keyboardType(keyboard)
                .textInputAutocapitalization(keyboard == .default ? .words : .never)
                .autocorrectionDisabled()
                .font(.system(size: 17))
                .foregroundStyle(disabled ? palette.textSoft : palette.text)
                .padding(.horizontal, 14)
                .frame(minHeight: 50)
                .background(palette.field, in: RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14)
                    .stroke(error == nil ? palette.border : palette.danger, lineWidth: error == nil ? 1 : 1.5))
                .disabled(disabled)
                .onChange(of: text) { _, value in
                    if let maxLength, value.count > maxLength { text = String(value.prefix(maxLength)) }
                }
            if let error {
                Text(error).font(.system(size: 14)).foregroundStyle(palette.danger)
            } else if let hint {
                Text(hint).font(.system(size: 13)).foregroundStyle(palette.textSoft)
            }
        }
    }
}

/// Four PIN boxes. Tapping them opens the phone's number pad.
struct PinBoxes: View {
    @Environment(\.palette) private var palette
    let label: String
    @Binding var pin: String
    /// Set to true to jump into the boxes (e.g. after the phone number is typed).
    var focusRequest = false
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.system(size: 14, weight: .semibold)).foregroundStyle(palette.text)
            ZStack {
                TextField("", text: $pin)
                    .keyboardType(.numberPad)
                    .textContentType(.oneTimeCode)
                    .focused($focused)
                    .opacity(0.01)
                    .onChange(of: pin) { _, value in
                        let digits = String(value.filter(\.isNumber).prefix(4))
                        if digits != value { pin = digits }
                        if digits.count == 4 { focused = false }
                    }
                HStack(spacing: 8) {
                    ForEach(0..<4, id: \.self) { i in box(i) }
                    Spacer()
                }
                .contentShape(Rectangle())
                .onTapGesture { focused = true }
            }
            .accessibilityElement()
            .accessibilityLabel("\(label), \(pin.count) of 4 digits entered")
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { focused = true }
        }
        .onChange(of: focusRequest) { _, wants in
            if wants { focused = true }
        }
    }

    private func box(_ i: Int) -> some View {
        let active = focused && i == min(pin.count, 3) && pin.count < 4
        return Text(i < pin.count ? "•" : " ")
            .font(.system(size: 26, weight: .bold))
            .foregroundStyle(palette.text)
            .frame(width: 48, height: 48)
            .background(palette.field, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12)
                .stroke(active ? palette.gold : palette.border, lineWidth: active ? 1.5 : 1))
    }
}

/// Quick amount buttons: 100 / 200 / 500.
struct AmountChips: View {
    @Environment(\.palette) private var palette
    let values: [Int]
    @Binding var text: String

    var body: some View {
        HStack(spacing: 8) {
            ForEach(values, id: \.self) { value in
                let on = Format.amount(text) == Decimal(value)
                Button { text = "\(value).00" } label: {
                    Text("\(value)")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(on ? palette.onGold : palette.text)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(on ? palette.gold : palette.chip, in: RoundedRectangle(cornerRadius: 12))
                }
                .accessibilityLabel("\(value) EGP")
            }
        }
    }
}

/// Two or more segment buttons, e.g. Schools / Colleges.
struct SegmentPicker<T: Hashable>: View {
    @Environment(\.palette) private var palette
    let options: [(T, String)]
    @Binding var selection: T

    var body: some View {
        HStack(spacing: 6) {
            ForEach(Array(options.enumerated()), id: \.offset) { _, option in
                let on = option.0 == selection
                Button { selection = option.0 } label: {
                    Text(option.1)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(on ? palette.onGold : palette.text)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(on ? palette.gold : palette.chip, in: RoundedRectangle(cornerRadius: 12))
                }
            }
        }
    }
}

// ---------- states ----------

struct SkeletonList: View {
    @Environment(\.palette) private var palette
    let title: String
    var rows = 3
    @State private var pulse = false

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(title).font(.system(size: 14)).foregroundStyle(palette.textSoft)
            ForEach(0..<rows, id: \.self) { _ in
                HStack(spacing: 10) {
                    RoundedRectangle(cornerRadius: 8).fill(palette.skeleton).frame(width: 28, height: 28)
                    Capsule().fill(palette.skeleton).frame(height: 9)
                }
            }
        }
        .opacity(pulse ? 0.55 : 1)
        .animation(.easeInOut(duration: 0.8).repeatForever(), value: pulse)
        .onAppear { pulse = true }
        .card()
    }
}

struct EmptyState: View {
    @Environment(\.palette) private var palette
    let icon: String
    let title: String
    let message: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Image(systemName: icon).font(.system(size: 20, weight: .semibold)).foregroundStyle(palette.iconTint)
            Text(title).font(.system(size: 17, weight: .bold)).foregroundStyle(palette.text)
            Text(message).font(.system(size: 14)).foregroundStyle(palette.textSoft)
        }
        .card()
    }
}

/// Red message box for errors shown above the button.
struct ErrorBanner: View {
    @Environment(\.palette) private var palette
    let message: String

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: "exclamationmark.triangle")
            Text(message).frame(maxWidth: .infinity, alignment: .leading)
        }
        .font(.system(size: 14, weight: .medium))
        .foregroundStyle(palette.danger)
        .padding(12)
        .background(palette.dangerBg, in: RoundedRectangle(cornerRadius: 12))
    }
}

// ---------- page layout ----------

/// Sky background, a scrolling column (max 600pt wide on iPad), and a button
/// pinned at the bottom in the thumb zone.
struct Screen<Content: View, Bottom: View>: View {
    @ViewBuilder let content: () -> Content
    @ViewBuilder let bottom: () -> Bottom

    init(@ViewBuilder content: @escaping () -> Content,
         @ViewBuilder bottom: @escaping () -> Bottom) {
        self.content = content
        self.bottom = bottom
    }

    var body: some View {
        ZStack {
            SkyBackground()
            VStack(spacing: 0) {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        content()
                    }
                    .frame(maxWidth: 600)
                    .padding(.horizontal, 16)
                    .padding(.bottom, 24)
                    .frame(maxWidth: .infinity)
                }
                .scrollDismissesKeyboard(.interactively)
                VStack(spacing: 10) { bottom() }
                    .frame(maxWidth: 600)
                    .padding(.horizontal, 16)
                    .padding(.bottom, 8)
                    .frame(maxWidth: .infinity)
            }
        }
        .toolbar(.hidden, for: .navigationBar)
    }
}

extension Screen where Bottom == EmptyView {
    init(@ViewBuilder content: @escaping () -> Content) {
        self.init(content: content, bottom: { EmptyView() })
    }
}

/// Header + close button used at the top of every bottom sheet.
struct SheetHeader: View {
    @Environment(\.palette) private var palette
    @Environment(\.dismiss) private var dismiss
    let title: String

    var body: some View {
        HStack {
            Text(title).font(.system(size: 24, weight: .bold)).foregroundStyle(palette.text)
            Spacer()
            Button { dismiss() } label: {
                Image(systemName: "xmark").font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(palette.text).frame(width: 44, height: 44)
            }
            .accessibilityLabel("Close")
        }
    }
}

extension View {
    /// Bottom sheet styled like the design (navy or white, rounded top).
    func sheetStyle(_ palette: Palette, height: CGFloat) -> some View {
        self
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .sheetGlass(palette)
            .presentationDetents([.height(height)])
            .presentationDragIndicator(.visible)
            .presentationCornerRadius(24)
    }
}



// ---------- Liquid Glass ----------
// Glass is only for the layer that floats above the content (tab bar, round buttons, sheets).
// Cards and text stay solid so they are easy to read.
// iOS 26+ uses Apple's real Liquid Glass. Older iOS falls back to a frosted material.
// Both follow the phone's "Reduce Transparency" setting automatically.

extension View {
    /// iOS 26 sheets are Liquid Glass by default when we don't paint a background.
    @ViewBuilder
    func sheetGlass(_ palette: Palette) -> some View {
        if #available(iOS 26.0, *) {
            self
        } else {
            self.presentationBackground(.regularMaterial)
        }
    }

    @ViewBuilder
    func liquidGlass<S: Shape>(_ palette: Palette, in shape: S, interactive: Bool = false) -> some View {
        if #available(iOS 26.0, *) {
            self.glassEffect(interactive ? .regular.interactive() : .regular, in: shape)
        } else {
            self
                .background(.ultraThinMaterial, in: shape)
                .overlay(shape.stroke(Color.white.opacity(palette.isDark ? 0.14 : 0.6), lineWidth: 1))
                .shadow(color: .black.opacity(palette.isDark ? 0.35 : 0.10), radius: 16, y: 6)
        }
    }
}

/// A round glass button with one icon, e.g. back or theme switch.
struct GlassIconButton: View {
    @Environment(\.palette) private var palette
    let systemName: String
    var tint: Color? = nil
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(tint ?? palette.text)
                .frame(width: 44, height: 44)
                .liquidGlass(palette, in: Circle(), interactive: true)
        }
        .buttonStyle(.plain)
    }
}
