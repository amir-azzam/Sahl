import SwiftUI

enum AuthRoute: Hashable { case login, register }

struct AuthFlow: View {
    @State private var path: [AuthRoute] = []

    var body: some View {
        NavigationStack(path: $path) {
            WelcomeView(path: $path)
                .navigationDestination(for: AuthRoute.self) { route in
                    switch route {
                    case .login: LoginView(path: $path)
                    case .register: RegisterView(path: $path)
                    }
                }
        }
    }
}

// ---------- Welcome ----------

struct WelcomeView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    @Binding var path: [AuthRoute]
    @State private var showServer = false

    var body: some View {
        Screen {
            HStack {
                Button { showServer = true } label: {
                    Image(systemName: "gearshape")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(palette.textSoft)
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel("Server settings")
                Spacer()
                GlassIconButton(systemName: store.isNight ? "sun.max" : "moon",
                                tint: palette.isDark ? palette.gold : palette.accentText) {
                    withAnimation(.easeInOut(duration: 0.3)) { store.isNight.toggle() }
                }
                .accessibilityLabel(store.isNight ? "Switch to light mode" : "Switch to dark mode")
            }
            Spacer(minLength: 40)
            VStack(spacing: 16) {
                OrbitLogo()
                Eyebrow(text: "Zilo-Cash / Egypt")
                    .padding(.top, 12)
                Text("Your money, simple\nand safe.")
                    .font(.system(size: 34, weight: .bold))
                    .multilineTextAlignment(.center)
                    .foregroundStyle(palette.text)
                Text("Send, pay and manage your Egyptian pounds in one wallet.")
                    .font(.system(size: 17))
                    .multilineTextAlignment(.center)
                    .foregroundStyle(palette.textSoft)
            }
            .frame(maxWidth: .infinity)
        } bottom: {
            PrimaryButton(title: "Login") { path.append(.login) }
            SecondaryButton(title: "Create account") { path.append(.register) }
        }
        .sheet(isPresented: $showServer) { ServerSheet() }
    }
}

/// The welcome picture: a big gold coin with the Z, two crossing orbits, small gold dots and "EGP".
struct OrbitLogo: View {
    @Environment(\.palette) private var palette

    private var line: Color { palette.isDark ? palette.gold.opacity(0.75) : palette.accentText.opacity(0.6) }
    private var dot: Color { palette.isDark ? palette.gold : palette.accentText }

    var body: some View {
        VStack(spacing: 14) {
            ZStack {
                Ellipse().stroke(line, lineWidth: 1.2)
                    .frame(width: 220, height: 120).rotationEffect(.degrees(-20)).offset(x: 22, y: -12)
                Ellipse().stroke(line, lineWidth: 1.2)
                    .frame(width: 240, height: 92).rotationEffect(.degrees(12)).offset(x: -16, y: 18)
                Circle().fill(palette.gold).frame(width: 124, height: 124)
                    .overlay(Circle().stroke(Color(hex: 0x9A6A12, opacity: 0.55), lineWidth: 1.2).padding(10))
                    .overlay(ZShape().stroke(Color(hex: 0x1B2236),
                                             style: StrokeStyle(lineWidth: 6, lineCap: .round, lineJoin: .round))
                        .padding(38))
                    .shadow(color: palette.gold.opacity(palette.isDark ? 0.25 : 0.15), radius: 18)
                Circle().fill(dot).frame(width: 8, height: 8).offset(x: -112, y: 18)
                Circle().fill(dot).frame(width: 9, height: 9).offset(x: 102, y: -8)
                Circle().fill(dot).frame(width: 4, height: 4).offset(x: -58, y: -76)
                Circle().fill(dot).frame(width: 5, height: 5).offset(x: 80, y: 66)
            }
            .frame(width: 280, height: 190)
            Text("EGP")
                .font(.system(size: 13, weight: .bold))
                .tracking(4)
                .foregroundStyle(palette.isDark ? palette.gold : palette.accentText)
        }
        .accessibilityHidden(true)
    }
}

/// Where the Django server runs (the PC's Wi-Fi address).
struct ServerSheet: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    @Environment(\.dismiss) private var dismiss
    @State private var address = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            SheetHeader(title: "Server")
            InputField(label: "Server address", text: $address,
                       placeholder: AppStore.defaultServer, keyboard: .URL,
                       hint: "The PC running Django: python manage.py runserver 0.0.0.0:8000")
            PrimaryButton(title: "Save") {
                store.serverURL = address.trimmingCharacters(in: .whitespaces)
                dismiss()
            }
        }
        .onAppear { address = store.serverURL }
        .sheetStyle(palette, height: 320)
    }
}

// ---------- Login ----------

struct LoginView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    @Binding var path: [AuthRoute]
    @State private var phone = ""
    @State private var pin = ""
    @State private var pinFocus = false
    @State private var loading = false
    @State private var error: String?

    private var ready: Bool { phone.count == 11 && pin.count == 4 }

    var body: some View {
        Screen {
            BackBar(title: "Login") { path.removeLast() }
            Eyebrow(text: "Secure access")
            Heading(title: "Welcome back", subtitle: "Enter your mobile number and PIN.")
            InputField(label: "Mobile number", text: $phone, placeholder: "010 1234 5678",
                       keyboard: .numberPad, maxLength: 11)
                .onChange(of: phone) { _, value in
                    // Number typed: jump straight to the PIN boxes.
                    pinFocus = value.count == 11
                }
            PinBoxes(label: "4-digit PIN", pin: $pin, focusRequest: pinFocus)
            if let error { ErrorBanner(message: error) }
        } bottom: {
            PrimaryButton(title: "Login", loading: loading, enabled: ready) { submit() }
            HStack(spacing: 4) {
                Text("New to Zilo-Cash?").font(.system(size: 15)).foregroundStyle(palette.textSoft)
                LinkButton(title: "Create account") { path = [.register] }
            }
        }
    }

    private func submit() {
        loading = true
        error = nil
        Task {
            do {
                try await store.login(phone: phone, pin: pin)
            } catch {
                self.error = error.localizedDescription
                pin = ""
            }
            loading = false
        }
    }
}

// ---------- Register ----------

struct RegisterView: View {
    @EnvironmentObject private var store: AppStore
    @Binding var path: [AuthRoute]
    @State private var name = ""
    @State private var phone = ""
    @State private var pin = ""
    @State private var confirm = ""
    @State private var loading = false
    @State private var phoneError: String?
    @State private var error: String?

    private var phoneHint: String? {
        if phone.isEmpty || (phone.count == 11 && phone.hasPrefix("01")) { return nil }
        return "11 digits, starting with 01."
    }
    private var pinMismatch: Bool { confirm.count == 4 && pin != confirm }
    private var ready: Bool {
        !name.trimmingCharacters(in: .whitespaces).isEmpty
            && phone.count == 11 && phone.hasPrefix("01")
            && pin.count == 4 && pin == confirm
    }

    var body: some View {
        Screen {
            BackBar(title: "Create account") { path.removeLast() }
            Eyebrow(text: "Secure access")
            Heading(title: "Set up your wallet", subtitle: "Use your Egyptian mobile number.")
            InputField(label: "Full name", text: $name, placeholder: "Nour Ahmed")
            InputField(label: "Mobile number", text: $phone, placeholder: "010 1234 5678",
                       keyboard: .numberPad, hint: "11 digits, starting with 01.",
                       error: phoneError ?? (phone.count == 11 ? phoneHint : nil), maxLength: 11)
                .onChange(of: phone) { _, _ in phoneError = nil }
            PinBoxes(label: "4-digit PIN", pin: $pin)
            PinBoxes(label: "Confirm PIN", pin: $confirm)
            if pinMismatch { ErrorBanner(message: "The two PINs don't match.") }
            if let error { ErrorBanner(message: error) }
        } bottom: {
            if phoneError != nil {
                PrimaryButton(title: "Back to login") { path = [.login] }
            } else {
                PrimaryButton(title: "Create account", loading: loading, enabled: ready) { submit() }
            }
        }
    }

    private func submit() {
        loading = true
        error = nil
        Task {
            do {
                try await store.register(name: name.trimmingCharacters(in: .whitespaces),
                                         phone: phone, pin: pin)
            } catch {
                let message = error.localizedDescription
                if message.contains("already exists") {
                    phoneError = "An account with this phone already exists. Log in or use a different number."
                } else {
                    self.error = message
                }
            }
            loading = false
        }
    }
}
