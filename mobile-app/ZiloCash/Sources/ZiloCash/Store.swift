import SwiftUI

enum Tab: Hashable { case home, history, pay, profile }

/// Screens that are pushed on top of a tab.
enum Route: Hashable {
    case cashIn, cashOut, send, payBill, tuition, recharge, changePIN
}

/// The app's shared state: who is logged in, the theme, and the data on screen.
@MainActor
final class AppStore: ObservableObject {
    static let defaultServer = "http://192.168.100.23:8000"

    @Published var isNight: Bool {
        didSet { UserDefaults.standard.set(!isNight, forKey: "dayMode") }
    }
    @Published var serverURL: String {
        didSet {
            UserDefaults.standard.set(serverURL, forKey: "server")
            api.baseURL = serverURL
        }
    }
    @Published private(set) var token: String?
    @Published private(set) var profile: Profile?

    @Published var tab: Tab = .home
    @Published var homePath: [Route] = []
    @Published var payPath: [Route] = []
    @Published var profilePath: [Route] = []

    /// Hidden every time the app starts and after every login. Showing it needs the PIN.
    @Published private(set) var balanceHidden = true

    @Published private(set) var transactions: [Txn] = []
    @Published private(set) var people: [Int: PublicCustomer] = [:]
    @Published private(set) var loadingTransactions = false
    @Published private(set) var transactionsError: String?

    let api: APIClient

    init() {
        let defaults = UserDefaults.standard
        let server = defaults.string(forKey: "server") ?? Self.defaultServer
        isNight = !defaults.bool(forKey: "dayMode")   // dark mode is the default
        serverURL = server
        api = APIClient(baseURL: server)
        token = defaults.string(forKey: "token")
        api.token = token
    }

    var isLoggedIn: Bool { token != nil }
    var palette: Palette { isNight ? .dark : .light }

    // ---------- account ----------

    func login(phone: String, pin: String) async throws {
        let answer = try await api.login(phone: phone, pin: pin)
        UserDefaults.standard.set(answer.token, forKey: "token")
        api.token = answer.token
        token = answer.token
        profile = answer.customer
        tab = .home
        await refresh()
    }

    func register(name: String, phone: String, pin: String) async throws {
        _ = try await api.register(name: name, phone: phone, pin: pin)
        try await login(phone: phone, pin: pin)
    }

    /// The money endpoints don't take a PIN, so we check it with the login
    /// endpoint before paying (same token comes back, nothing changes).
    func checkPIN(_ pin: String) async throws {
        guard let phone = profile?.phone else { throw APIError(message: "Please log in again.") }
        _ = try await api.login(phone: phone, pin: pin)
    }

    func showBalance(pin: String) async throws {
        try await checkPIN(pin)
        balanceHidden = false
    }

    func hideBalance() { balanceHidden = true }

    /// The amount as text, or dots while the balance is hidden.
    func balanceText(_ money: Money?) -> String {
        balanceHidden ? "•••••• EGP" : Format.egp(money?.value ?? 0)
    }

    func logout() async {
        await api.logout()
        clearSession()
    }

    func deleteAccount(pin: String) async throws {
        try await api.deleteAccount(pin: pin)
        clearSession()
    }

    func clearSession() {
        UserDefaults.standard.removeObject(forKey: "token")
        api.token = nil
        token = nil
        profile = nil
        balanceHidden = true
        transactions = []
        people = [:]
        homePath = []; payPath = []; profilePath = []
        tab = .home
    }

    // ---------- data ----------

    /// Reloads the balance and the transaction list.
    func refresh() async {
        guard isLoggedIn else { return }
        loadingTransactions = true
        transactionsError = nil
        do {
            profile = try await api.me()
            let list = try await api.transactions()
            transactions = list.rows
            people = list.people
        } catch let error as APIError {
            if error.message.contains("session ended") { clearSession() }
            transactionsError = error.message
        } catch {
            transactionsError = error.localizedDescription
        }
        loadingTransactions = false
    }

    // ---------- navigation ----------

    func open(_ route: Route) {
        switch tab {
        case .pay: payPath.append(route)
        case .profile: profilePath.append(route)
        default:
            tab = .home
            homePath.append(route)
        }
    }

    /// "Done" after a payment: back to the start of the tab and reload.
    func finishFlow() {
        homePath = []; payPath = []; profilePath = []
        Task { await refresh() }
    }

    func goCashIn() {
        homePath = [.cashIn]; payPath = []
        tab = .home
    }
}
