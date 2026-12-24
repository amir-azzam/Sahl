import SwiftUI

// ---------- tabs ----------

struct MainTabs: View {
    @EnvironmentObject private var store: AppStore

    var body: some View {
        // The glass tab bar floats on top of the content (last in the ZStack + zIndex),
        // so it always gets the taps. The content gets bottom padding so nothing hides under it.
        ZStack(alignment: .bottom) {
            Group {
                switch store.tab {
                case .home:
                    NavigationStack(path: $store.homePath) {
                        HomeView().withRoutes()
                    }
                case .history:
                    NavigationStack { HistoryView() }
                case .pay:
                    NavigationStack(path: $store.payPath) {
                        PayView().withRoutes()
                    }
                case .profile:
                    NavigationStack(path: $store.profilePath) {
                        ProfileView().withRoutes()
                    }
                }
            }
            // room under every scroll view so the last row stops above the floating bar, with a small gap
            .contentMargins(.bottom, showTabBar ? 100 : 0, for: .scrollContent)

            if showTabBar {
                TabBar().zIndex(1)
            }
        }
        .background(SkyBackground())
    }

    /// The tab bar hides while a flow (cash in, pay bill...) is open, like the design.
    private var showTabBar: Bool {
        switch store.tab {
        case .home: return store.homePath.isEmpty
        case .pay: return store.payPath.isEmpty
        case .profile: return store.profilePath.isEmpty
        case .history: return true
        }
    }
}

extension View {
    func withRoutes() -> some View {
        navigationDestination(for: Route.self) { route in
            switch route {
            case .cashIn: CashView(kind: .cashIn)
            case .cashOut: CashView(kind: .cashOut)
            case .send: SendMoneyView()
            case .payBill: PayBillView()
            case .tuition: TuitionView()
            case .recharge: RechargeView()
            case .changePIN: ChangePINView()
            }
        }
    }
}

struct TabBar: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette

    private let items: [(Tab, String, String)] = [
        (.home, "house", "Home"),
        (.history, "clock.arrow.circlepath", "History"),
        (.pay, "bolt", "Pay"),
        (.profile, "person", "Profile"),
    ]

    var body: some View {
        HStack {
            ForEach(items, id: \.0) { tab, icon, label in
                let on = store.tab == tab
                Button {
                    if on { store.finishFlow() }   // tap again = back to the top
                    store.tab = tab
                } label: {
                    VStack(spacing: 4) {
                        Image(systemName: icon)
                            .font(.system(size: 16, weight: .semibold))
                            .frame(width: 46, height: 26)
                            .background(on ? palette.gold.opacity(palette.isDark ? 0.20 : 0.28) : .clear, in: Capsule())
                        Text(label).font(.system(size: 13, weight: on ? .bold : .medium))
                    }
                    .foregroundStyle(on ? palette.tabActive : palette.textSoft)
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .contentShape(Rectangle())   // whole cell is tappable, not just the icon/text
                }
                .buttonStyle(.plain)
                .accessibilityLabel(label)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(.horizontal, 6)
        .padding(.vertical, 4)
        // floating Liquid Glass capsule instead of a solid bar
        .liquidGlass(palette, in: Capsule())
        .padding(.horizontal, 16)
        .padding(.bottom, 4)
    }
}

// ---------- Home ----------

struct HomeView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    @State private var askingPIN = false
    @State private var receipt: Txn?

    private let actions: [(String, String, Route)] = [
        ("Cash in", "square.and.arrow.down", .cashIn),
        ("Cash out", "square.and.arrow.up", .cashOut),
        ("Send money", "paperplane", .send),
        ("Pay bill", "doc.plaintext", .payBill),
        ("Tuition", "graduationcap", .tuition),
        ("Recharge", "iphone", .recharge),
    ]

    var body: some View {
        Screen {
            TabHeader(title: "Zilo-Cash")
            Text("Hi, \(firstName)").font(.system(size: 26, weight: .bold)).foregroundStyle(palette.text)
            balanceCard
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                ForEach(actions, id: \.0) { title, icon, route in
                    Button { store.open(route) } label: {
                        VStack(spacing: 8) {
                            Image(systemName: icon).font(.system(size: 18, weight: .semibold))
                                .foregroundStyle(palette.iconTint)
                            Text(title).font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(palette.text)
                                .lineLimit(1).minimumScaleFactor(0.8)
                        }
                        .frame(maxWidth: .infinity, minHeight: 62)
                        .background(palette.card, in: RoundedRectangle(cornerRadius: 16))
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(palette.border))
                        .shadow(color: palette.shadow, radius: 6, y: 2)
                    }
                }
            }
            HStack {
                Text("Recent activity").font(.system(size: 18, weight: .bold)).foregroundStyle(palette.text)
                Spacer()
                LinkButton(title: "See all") { store.tab = .history }
            }
            .padding(.top, 8)
            TransactionList(limit: 5, emptyTitle: "No activity yet",
                            emptyMessage: "Your latest payments will show here.",
                            loadingTitle: "Loading recent activity…") { receipt = $0 }
        }
        .refreshable { await store.refresh() }
        .sheet(item: $receipt) { ReceiptSheet(txn: $0) }
        .sheet(isPresented: $askingPIN) { ShowBalanceSheet() }
    }

    private var firstName: String {
        store.profile?.name.split(separator: " ").first.map(String.init) ?? ""
    }

    /// The balance card: warm stone, with gold numbers (dark mode) or deep gold (light mode).
    private var balanceCard: some View {
        let hidden = store.balanceHidden
        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Available balance").font(.system(size: 14, weight: .medium))
                Spacer()
                Button {
                    if hidden { askingPIN = true } else { store.hideBalance() }
                } label: {
                    Label(hidden ? "Show" : "Hide", systemImage: hidden ? "eye.slash" : "eye")
                        .font(.system(size: 14, weight: .medium))
                        .frame(minHeight: 32)
                }
                .accessibilityLabel(hidden ? "Show balance" : "Hide balance")
            }
            .foregroundStyle(palette.balanceLabel)
            Text(store.balanceText(store.profile?.balance))
                .font(.system(size: 34, weight: .bold))
                .foregroundStyle(palette.balanceNumber)
                .lineLimit(1).minimumScaleFactor(0.6)
                .contentTransition(.numericText())
            Divider().overlay(palette.border).padding(.top, 4)
            HStack(spacing: 8) {
                Image(systemName: "iphone").foregroundStyle(palette.iconTint)
                Text("Mobile credit")
                Spacer()
                Text(store.balanceText(store.profile?.credit))
                    .fontWeight(.semibold).foregroundStyle(palette.balanceStrong)
            }
            .font(.system(size: 14))
            .foregroundStyle(palette.balanceLabel)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(palette.balanceCard, in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(palette.gold.opacity(palette.isDark ? 0.28 : 0.45)))
        .shadow(color: palette.shadow, radius: 6, y: 2)
    }
}

/// Asks for the PIN before the balance is shown.
struct ShowBalanceSheet: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    @Environment(\.dismiss) private var dismiss
    @State private var pin = ""
    @State private var loading = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            SheetHeader(title: "Show balance")
            PinBoxes(label: "Enter your 4-digit PIN", pin: $pin)
            if let error { ErrorBanner(message: error) }
            PrimaryButton(title: "Show balance", icon: "eye", loading: loading,
                          enabled: pin.count == 4) { show() }
        }
        .sheetStyle(palette, height: error == nil ? 260 : 330)
        .interactiveDismissDisabled(loading)
    }

    private func show() {
        loading = true
        error = nil
        Task {
            do {
                try await store.showBalance(pin: pin)
                dismiss()
            } catch {
                self.error = error.localizedDescription
                pin = ""
            }
            loading = false
        }
    }
}

// ---------- Pay ----------

struct PayView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    @State private var receipt: Txn?

    var body: some View {
        Screen {
            TabHeader(title: "Pay")
            Eyebrow(text: "Wallet services")
            Heading(title: "What are you paying for?", subtitle: "Choose a service to get started.")
            VStack(spacing: 6) {
                NavRow(icon: "paperplane", title: "Send money", subtitle: "To any Zilo-Cash wallet") {
                    store.open(.send)
                }
                NavRow(icon: "doc.plaintext", title: "Pay bill", subtitle: "Utilities and internet") {
                    store.open(.payBill)
                }
                NavRow(icon: "graduationcap", title: "Tuition", subtitle: "Schools and colleges") {
                    store.open(.tuition)
                }
                NavRow(icon: "iphone", title: "Mobile recharge", subtitle: "Top up your mobile credit") {
                    store.open(.recharge)
                }
            }
            .card(padding: 12)
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: "checkmark.shield").foregroundStyle(palette.iconTint)
                (Text("Every payment costs a ") + Text("1% fee").bold().foregroundColor(palette.text)
                 + Text(", shown before you confirm. Mobile recharge gives ")
                 + Text("70%").bold().foregroundColor(palette.text) + Text(" of the amount as credit."))
                    .foregroundStyle(palette.textSoft)
            }
            .font(.system(size: 14))
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(palette.border))
            Text("Recent payments").font(.system(size: 18, weight: .bold)).foregroundStyle(palette.text)
                .padding(.top, 8)
            TransactionList(limit: 4, filter: { ["Bill", "Tuition", "Mobile recharge"].contains($0.kind) },
                            emptyTitle: "No payments yet",
                            emptyMessage: "Bills, tuition and recharges will show here.",
                            loadingTitle: "Loading payments…") { receipt = $0 }
        }
        .sheet(item: $receipt) { ReceiptSheet(txn: $0) }
    }
}
