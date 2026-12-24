import Foundation

// Talks to the Django API in task-3. Every call sends "Authorization: Token <key>"
// once the customer is logged in.

/// Money comes from Django as a string like "2480.50". Decimal keeps it exact.
struct Money: Decodable, Hashable {
    let value: Decimal

    init(_ value: Decimal) { self.value = value }

    init(from decoder: Decoder) throws {
        let box = try decoder.singleValueContainer()
        if let text = try? box.decode(String.self) {
            value = Decimal(string: text) ?? 0
        } else {
            value = Decimal(try box.decode(Double.self))
        }
    }
}

struct Profile: Decodable, Hashable {
    let id: Int
    let name: String
    let phone: String
    let balance: Money
    let credit: Money
}

struct TokenResponse: Decodable {
    let token: String
    let customer: Profile
}

/// What the API returns after any money action.
struct Receipt: Decodable, Hashable {
    let refId: String
    let kind: String
    let amount: Money
    let fee: Money
    let details: String
    let time: String
    let balance: Money
}

struct Company: Decodable, Hashable, Identifiable {
    let id: Int
    let name: String
    let category: String
    let idLabel: String
    let usesPhone: Bool
}

struct Institution: Decodable, Hashable, Identifiable {
    let id: Int
    let name: String
    let kind: String   // "School" or "College"
}

struct BillCheck: Decodable {
    let company: String
    let billId: String
    let amount: Money
    let fee: Money
    let message: String
}

struct PublicCustomer: Decodable {
    let id: Int
    let name: String
    let phone: String
}

/// One row of /api/transactions/.
struct Txn: Decodable, Hashable, Identifiable {
    let id: Int
    let refId: String
    let kind: String
    let customer: Int
    let receiver: Int?
    let amount: Money
    let fee: Money
    let details: String
    let time: String
}

private struct TxnList: Decodable {
    let transactions: [Txn]
    let customers: [PublicCustomer]?
}

private struct CompanyList: Decodable { let companies: [Company] }
private struct InstitutionList: Decodable { let institutions: [Institution] }
private struct Message: Decodable { let detail: String }

struct APIError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

final class APIClient {
    var baseURL: String
    var token: String?

    init(baseURL: String) {
        self.baseURL = baseURL
    }

    // ---------- account ----------

    func register(name: String, phone: String, pin: String) async throws -> Profile {
        try await send("POST", "register/", ["name": name, "phone": phone, "pin": pin])
    }

    func login(phone: String, pin: String) async throws -> TokenResponse {
        try await send("POST", "login/", ["phone": phone, "pin": pin])
    }

    func logout() async {
        let _: Message? = try? await send("POST", "logout/")
    }

    func me() async throws -> Profile {
        try await send("GET", "me/")
    }

    func changePIN(old: String, new: String) async throws {
        let _: Message = try await send("POST", "me/pin/", ["old_pin": old, "new_pin": new])
    }

    func deleteAccount(pin: String) async throws {
        let _: Message = try await send("POST", "me/delete/", ["pin": pin])
    }

    /// Newest first, with the sender/receiver names sideloaded.
    func transactions() async throws -> (rows: [Txn], people: [Int: PublicCustomer]) {
        let path = "transactions/?include[]=customer.*&include[]=receiver.*&sort[]=-time&per_page=100"
        let list: TxnList = try await send("GET", path)
        var people: [Int: PublicCustomer] = [:]
        for person in list.customers ?? [] { people[person.id] = person }
        return (list.transactions, people)
    }

    // ---------- money ----------

    func cashIn(_ amount: Decimal) async throws -> Receipt {
        try await send("POST", "cash-in/", ["amount": text(amount)])
    }

    func cashOut(_ amount: Decimal) async throws -> Receipt {
        try await send("POST", "cash-out/", ["amount": text(amount)])
    }

    func sendMoney(to phone: String, _ amount: Decimal) async throws -> Receipt {
        try await send("POST", "send/", ["receiver_phone": phone, "amount": text(amount)])
    }

    // ---------- payments ----------

    func recharge(_ amount: Decimal) async throws -> Receipt {
        try await send("POST", "recharge/", ["amount": text(amount)])
    }

    func tuition(institution: Int, studentID: String, _ amount: Decimal) async throws -> Receipt {
        try await send("POST", "tuition/",
                       ["institution": institution, "student_id": studentID, "amount": text(amount)])
    }

    func companies() async throws -> [Company] {
        let list: CompanyList = try await send("GET", "companies/?per_page=100")
        return list.companies
    }

    func institutions() async throws -> [Institution] {
        let list: InstitutionList = try await send("GET", "institutions/?per_page=100")
        return list.institutions
    }

    func checkBill(company: Company, billID: String) async throws -> BillCheck {
        try await send("POST", "check-bill/", billBody(company, billID))
    }

    func payBill(company: Company, billID: String) async throws -> Receipt {
        try await send("POST", "pay-bill/", billBody(company, billID))
    }

    // ---------- plumbing ----------

    private func billBody(_ company: Company, _ billID: String) -> [String: Any] {
        company.usesPhone ? ["company": company.id] : ["company": company.id, "bill_id": billID]
    }

    private func text(_ amount: Decimal) -> String {
        NSDecimalNumber(decimal: amount).stringValue
    }

    private func send<T: Decodable>(_ method: String, _ path: String,
                                    _ body: [String: Any]? = nil) async throws -> T {
        let root = baseURL.hasSuffix("/") ? String(baseURL.dropLast()) : baseURL
        guard let url = URL(string: "\(root)/api/\(path)") else {
            throw APIError(message: "The server address is not valid.")
        }
        var request = URLRequest(url: url, timeoutInterval: 15)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token {
            request.setValue("Token \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            throw APIError(message: "Can't reach the server. Check your Wi-Fi and the server address.")
        }

        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            throw APIError(message: Self.errorMessage(data, status: status))
        }

        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw APIError(message: "The server sent an unexpected answer.")
        }
    }

    /// Django sends {"detail": "..."} or {"field": ["..."]}. Pick the first message.
    private static func errorMessage(_ data: Data, status: Int) -> String {
        if status == 401 { return "Your session ended. Please log in again." }
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return "Something went wrong (error \(status))."
        }
        if let detail = json["detail"] as? String { return detail }
        for (_, value) in json {
            if let list = value as? [String], let first = list.first { return first }
            if let text = value as? String { return text }
            if let nested = value as? [String: Any],
               let list = nested.values.first as? [String], let first = list.first { return first }
        }
        return "Something went wrong (error \(status))."
    }
}
