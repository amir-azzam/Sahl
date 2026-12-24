import SwiftUI

// ---------- shared flow pieces ----------

/// Everything the confirm sheet needs to show and run one payment.
struct PaymentRequest: Identifiable {
    let id = UUID()
    let title: String          // "Confirm cash in"
    let to: String             // "Your Zilo-Cash wallet"
    let amount: Decimal
    let perform: () async throws -> Receipt
}

enum Outcome {
    case success(Receipt, to: String)
    case notEnoughBalance
}

/// Shows the form, the confirm sheet on top, and the result screen at the end.
struct FlowHost<Content: View>: View {
    @Binding var request: PaymentRequest?
    @Binding var outcome: Outcome?
    @ViewBuilder let content: () -> Content

    var body: some View {
        Group {
            if let outcome {
                OutcomeView(outcome: outcome) { self.outcome = nil }
            } else {
                content()
            }
        }
        .sheet(item: $request) { request in
            ConfirmSheet(request: request) { outcome = $0 }
        }
    }
}

/// Last step of every payment: summary + PIN.
struct ConfirmSheet: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    @Environment(\.dismiss) private var dismiss
    let request: PaymentRequest
    let onOutcome: (Outcome) -> Void
    @State private var pin = ""
    @State private var loading = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            SheetHeader(title: request.title)
            SummaryCard(rows: [("To", request.to)], amount: request.amount)
            PinBoxes(label: "Enter your 4-digit PIN", pin: $pin)
            if let error { ErrorBanner(message: error) }
            PrimaryButton(title: "Confirm payment", icon: "lock", loading: loading,
                          enabled: pin.count == 4) { confirm() }
        }
        .sheetStyle(palette, height: error == nil ? 420 : 480)
        .interactiveDismissDisabled(loading)
    }

    private func confirm() {
        loading = true
        error = nil
        Task {
            do {
                try await store.checkPIN(pin)
                let receipt = try await request.perform()
                onOutcome(.success(receipt, to: request.to))
                dismiss()
            } catch {
                let message = error.localizedDescription
                if message == "Not enough balance." {
                    onOutcome(.notEnoughBalance)
                    dismiss()
                } else {
                    self.error = message
                    pin = ""
                }
            }
            loading = false
        }
    }
}

struct OutcomeView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    @Environment(\.dismiss) private var dismiss
    let outcome: Outcome
    let onTryAgain: () -> Void

    var body: some View {
        switch outcome {
        case let .success(receipt, to):
            Screen {
                BackBar(title: "Payment status") { store.finishFlow() }
                Spacer(minLength: 120)
                VStack(alignment: .leading, spacing: 12) {
                    Image(systemName: "checkmark").font(.system(size: 26, weight: .semibold))
                        .foregroundStyle(palette.success)
                    Badge(text: "Payment complete")
                    Text("Payment successful").font(.system(size: 24, weight: .bold)).foregroundStyle(palette.text)
                    Text("To \(to)").font(.system(size: 16)).foregroundStyle(palette.textSoft)
                    Text(Format.egp(receipt.amount.value))
                        .font(.system(size: 32, weight: .bold)).foregroundStyle(palette.accentText)
                    Text("Reference  \(receipt.refId)")
                        .font(.system(size: 14, weight: .semibold)).foregroundStyle(palette.textSoft)
                        .textSelection(.enabled)
                }
                .card(padding: 20)
            } bottom: {
                PrimaryButton(title: "Done") { store.finishFlow() }
                ShareLink(item: """
                    Zilo-Cash receipt
                    \(receipt.kind) to \(to)
                    Amount: \(Format.egp(receipt.amount.value))
                    Fee: \(Format.egp(receipt.fee.value))
                    Reference: \(receipt.refId)
                    """) {
                    Label("Share receipt", systemImage: "square.and.arrow.up")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(palette.text)
                        .frame(maxWidth: .infinity, minHeight: 52)
                        .background(palette.card, in: RoundedRectangle(cornerRadius: 16))
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(palette.border))
                }
            }
        case .notEnoughBalance:
            Screen {
                BackBar(title: "Failure") { onTryAgain() }
                Spacer(minLength: 160)
                VStack(alignment: .leading, spacing: 12) {
                    Image(systemName: "exclamationmark.triangle").font(.system(size: 26, weight: .semibold))
                        .foregroundStyle(palette.danger)
                    Badge(text: "Payment failed", kind: .danger)
                    Text("Not enough balance").font(.system(size: 24, weight: .bold)).foregroundStyle(palette.text)
                    Text("Add money to your wallet, then try the payment again.")
                        .font(.system(size: 16)).foregroundStyle(palette.textSoft)
                }
                .card(padding: 20)
            } bottom: {
                PrimaryButton(title: "Cash in") { store.goCashIn() }
            }
        }
    }
}

/// Amount field + quick chips + fee summary + "too much" warning.
struct AmountSection: View {
    @EnvironmentObject private var store: AppStore
    @Binding var text: String
    var chips: [Int] = []
    var extraRows: [(String, String)] = []
    var checkBalance = true

    var body: some View {
        InputField(label: "Amount (EGP)", text: $text, placeholder: "0.00", keyboard: .decimalPad)
        if !chips.isEmpty { AmountChips(values: chips, text: $text) }
        if let amount = Format.amount(text) {
            SummaryCard(rows: extraRows, amount: amount)
            if checkBalance, let balance = store.profile?.balance.value,
               amount + Format.fee(amount) > balance {
                ErrorBanner(message: store.tooMuchMessage)
            }
        }
    }
}

extension AppStore {
    /// True when the amount plus the 1% fee fits in the balance.
    func canAfford(_ amount: Decimal?) -> Bool {
        guard let amount, let balance = profile?.balance.value else { return false }
        return amount + Format.fee(amount) <= balance
    }

    /// Shows the balance only when the customer has already revealed it.
    var tooMuchMessage: String {
        balanceHidden ? "That's more than your balance."
                      : "That's more than your balance (\(balanceText(profile?.balance)))."
    }
}

// ---------- Cash in / Cash out ----------

struct CashView: View {
    enum Kind { case cashIn, cashOut }
    @EnvironmentObject private var store: AppStore
    @Environment(\.dismiss) private var dismiss
    let kind: Kind
    @State private var amount = ""
    @State private var request: PaymentRequest?
    @State private var outcome: Outcome?

    private var title: String { kind == .cashIn ? "Cash in" : "Cash out" }
    private var ready: Bool {
        kind == .cashIn ? Format.amount(amount) != nil : store.canAfford(Format.amount(amount))
    }

    var body: some View {
        FlowHost(request: $request, outcome: $outcome) {
            Screen {
                BackBar(title: title) { dismiss() }
                Eyebrow(text: "Wallet services  /  EGP")
                Heading(title: title, subtitle: kind == .cashIn
                        ? "Add money to your Zilo-Cash wallet."
                        : "Take money out of your Zilo-Cash wallet.")
                // Cash in adds the money first, so only cash out needs the balance check.
                AmountSection(text: $amount, chips: [100, 200, 500], checkBalance: kind == .cashOut)
            } bottom: {
                PrimaryButton(title: "Review payment", icon: "lock", enabled: ready) { review() }
            }
        }
    }

    private func review() {
        guard let value = Format.amount(amount) else { return }
        let api = store.api
        request = PaymentRequest(
            title: kind == .cashIn ? "Confirm cash in" : "Confirm cash out",
            to: kind == .cashIn ? "Your Zilo-Cash wallet" : "Cash",
            amount: value,
            perform: { kind == .cashIn ? try await api.cashIn(value) : try await api.cashOut(value) })
    }
}

// ---------- Send money ----------

struct SendMoneyView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.dismiss) private var dismiss
    @State private var phone = ""
    @State private var amount = ""
    @State private var request: PaymentRequest?
    @State private var outcome: Outcome?

    private var phoneError: String? {
        if phone.count == 11 && !phone.hasPrefix("01") { return "Phone must start with 01." }
        if phone == store.profile?.phone { return "You cannot send money to yourself." }
        return nil
    }

    var body: some View {
        FlowHost(request: $request, outcome: $outcome) {
            Screen {
                BackBar(title: "Send money") { dismiss() }
                Eyebrow(text: "Wallet services  /  EGP")
                Heading(title: "Send money", subtitle: "Send to an Egyptian mobile number.")
                InputField(label: "Receiver mobile number", text: $phone, placeholder: "011 2345 6789",
                           keyboard: .numberPad, hint: "11 digits, starting with 01.",
                           error: phoneError, maxLength: 11)
                AmountSection(text: $amount)
            } bottom: {
                PrimaryButton(title: "Review payment", icon: "lock",
                              enabled: phone.count == 11 && phoneError == nil
                                && store.canAfford(Format.amount(amount))) { review() }
            }
        }
    }

    private func review() {
        guard let value = Format.amount(amount) else { return }
        let api = store.api
        let receiver = phone
        request = PaymentRequest(title: "Confirm transfer", to: Format.phone(receiver), amount: value,
                                 perform: { try await api.sendMoney(to: receiver, value) })
    }
}

// ---------- Mobile recharge ----------

struct RechargeView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.dismiss) private var dismiss
    @State private var amount = ""
    @State private var request: PaymentRequest?
    @State private var outcome: Outcome?

    var body: some View {
        FlowHost(request: $request, outcome: $outcome) {
            Screen {
                BackBar(title: "Mobile recharge") { dismiss() }
                Eyebrow(text: "Wallet services  /  EGP")
                Heading(title: "Top up mobile credit")
                InputField(label: "Mobile number", text: .constant(Format.phone(store.profile?.phone ?? "")),
                           hint: "Your wallet number is used.", disabled: true)
                AmountSection(text: $amount, chips: [25, 50, 100, 200],
                              extraRows: creditRow)
            } bottom: {
                PrimaryButton(title: "Review payment", icon: "lock",
                              enabled: store.canAfford(Format.amount(amount))) { review() }
            }
        }
    }

    /// 30% tax: 1 EGP paid gives 0.70 EGP credit (same rule as the Django model).
    private var creditRow: [(String, String)] {
        guard let value = Format.amount(amount) else { return [] }
        return [("Credit you get (70%)", Format.egp(value * Decimal(string: "0.7")!))]
    }

    private func review() {
        guard let value = Format.amount(amount) else { return }
        let api = store.api
        request = PaymentRequest(title: "Confirm recharge",
                                 to: Format.phone(store.profile?.phone ?? ""), amount: value,
                                 perform: { try await api.recharge(value) })
    }
}

// ---------- Tuition ----------

struct TuitionView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    @Environment(\.dismiss) private var dismiss
    @State private var kind = "School"
    @State private var institutions: [Institution] = []
    @State private var loading = true
    @State private var loadError: String?
    @State private var chosen: Institution?
    @State private var picking = false
    @State private var studentID = ""
    @State private var amount = ""
    @State private var request: PaymentRequest?
    @State private var outcome: Outcome?

    private var list: [Institution] { institutions.filter { $0.kind == kind } }
    private var word: String { kind == "School" ? "school" : "college" }

    var body: some View {
        FlowHost(request: $request, outcome: $outcome) {
            Screen {
                BackBar(title: "Tuition") { dismiss() }
                Eyebrow(text: "Wallet services  /  EGP")
                Heading(title: "Pay tuition")
                SegmentPicker(options: [("School", "Schools"), ("College", "Colleges")], selection: $kind)
                    .onChange(of: kind) { _, _ in chosen = nil }
                if loading {
                    SkeletonList(title: "Loading \(word)s…", rows: 2)
                } else if let loadError {
                    ErrorBanner(message: loadError)
                } else if list.isEmpty {
                    EmptyState(icon: "graduationcap", title: "No \(word)s yet",
                               message: "Ask Zilo-Cash support to add your \(word).")
                } else {
                    pickerField
                    InputField(label: "Student ID", text: $studentID, placeholder: "ST-24801", maxLength: 30)
                    AmountSection(text: $amount)
                }
            } bottom: {
                PrimaryButton(title: "Review payment", icon: "lock",
                              enabled: chosen != nil && !studentID.trimmingCharacters(in: .whitespaces).isEmpty
                                && store.canAfford(Format.amount(amount))) { review() }
            }
        }
        .task { await load() }
        .sheet(isPresented: $picking) {
            InstitutionPicker(title: "Choose a \(word)", items: list) { chosen = $0 }
        }
    }

    private var pickerField: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(kind).font(.system(size: 14, weight: .semibold)).foregroundStyle(palette.text)
            Button { picking = true } label: {
                HStack {
                    Text(chosen?.name ?? "Choose a \(word)")
                        .foregroundStyle(chosen == nil ? palette.textSoft : palette.text)
                    Spacer()
                    Image(systemName: "chevron.down").foregroundStyle(palette.textSoft)
                }
                .font(.system(size: 17))
                .padding(.horizontal, 14)
                .frame(minHeight: 50)
                .background(palette.field, in: RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).stroke(palette.border))
            }
        }
    }

    private func load() async {
        do {
            institutions = try await store.api.institutions()
            loadError = nil
        } catch {
            loadError = error.localizedDescription
        }
        loading = false
    }

    private func review() {
        guard let value = Format.amount(amount), let place = chosen else { return }
        let api = store.api
        let student = studentID.trimmingCharacters(in: .whitespaces)
        request = PaymentRequest(title: "Confirm tuition", to: place.name, amount: value,
                                 perform: { try await api.tuition(institution: place.id,
                                                                  studentID: student, value) })
    }
}

struct InstitutionPicker: View {
    @Environment(\.palette) private var palette
    @Environment(\.dismiss) private var dismiss
    let title: String
    let items: [Institution]
    let onPick: (Institution) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            SheetHeader(title: title)
            ScrollView {
                VStack(spacing: 10) {
                    ForEach(items) { item in
                        Button {
                            onPick(item)
                            dismiss()
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.name).font(.system(size: 17, weight: .semibold))
                                    .foregroundStyle(palette.text)
                                Text(item.kind).font(.system(size: 14)).foregroundStyle(palette.textSoft)
                            }
                            .padding(14)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(palette.chip, in: RoundedRectangle(cornerRadius: 14))
                        }
                    }
                }
            }
        }
        .sheetStyle(palette, height: min(520, CGFloat(140 + items.count * 74)))
    }
}

// ---------- Pay bill (3 steps) ----------

struct PayBillView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    @Environment(\.dismiss) private var dismiss

    @State private var companies: [Company] = []
    @State private var loading = true
    @State private var loadError: String?
    @State private var company: Company?
    @State private var billID = ""
    @State private var check: BillCheck?
    @State private var checking = false
    @State private var checkError: String?
    @State private var request: PaymentRequest?
    @State private var outcome: Outcome?

    var body: some View {
        FlowHost(request: $request, outcome: $outcome) {
            if let company, let check {
                stepThree(company, check)
            } else if let company {
                stepTwo(company)
            } else {
                stepOne
            }
        }
        .task { await load() }
    }

    // Step 1: choose a company.
    private var stepOne: some View {
        Screen {
            BackBar(title: "Pay bill") { dismiss() }
            Eyebrow(text: "Step 1 of 3  /  Biller")
            Heading(title: "Choose a company", subtitle: "Find your provider by service type.")
            if loading {
                SkeletonList(title: "Loading billers…")
            } else if let loadError {
                ErrorBanner(message: loadError)
            } else if companies.isEmpty {
                EmptyState(icon: "doc.plaintext", title: "No billers yet",
                           message: "Companies you can pay will appear here.")
            } else {
                VStack(spacing: 4) {
                    ForEach(companies) { item in
                        NavRow(icon: Self.icon(item.category), title: item.name, subtitle: item.category) {
                            company = item
                            billID = ""
                            checkError = nil
                        }
                    }
                }
                .card(padding: 12)
            }
        }
    }

    // Step 2: the bill number (or the customer's phone for some companies).
    private func stepTwo(_ company: Company) -> some View {
        Screen {
            BackBar(title: "Pay bill") { self.company = nil }
            Eyebrow(text: "Step 2 of 3  /  Bill ID")
            Heading(title: company.name, subtitle: company.category)
            VStack(alignment: .leading, spacing: 8) {
                if company.usesPhone {
                    Text(company.idLabel).font(.system(size: 14, weight: .semibold)).foregroundStyle(palette.text)
                    Text(Format.phone(store.profile?.phone ?? ""))
                        .font(.system(size: 20, weight: .bold)).foregroundStyle(palette.text)
                    Text("This company finds your bill using your wallet number.")
                        .font(.system(size: 14)).foregroundStyle(palette.textSoft)
                } else {
                    InputField(label: company.idLabel, text: $billID, placeholder: "0223456789",
                               keyboard: .numberPad, hint: "You can find this on your latest bill.",
                               maxLength: 20)
                }
            }
            .card()
            if let checkError { ErrorBanner(message: checkError) }
        } bottom: {
            PrimaryButton(title: "Find bill", loading: checking,
                          enabled: company.usesPhone || !billID.isEmpty) { find(company) }
        }
    }

    // Step 3: bill found (pay it) or already paid.
    @ViewBuilder
    private func stepThree(_ company: Company, _ check: BillCheck) -> some View {
        let idText = company.usesPhone ? Format.phone(check.billId) : check.billId
        if check.amount.value == 0 {
            Screen {
                BackBar(title: "Pay bill") { self.check = nil }
                Eyebrow(text: "Step 3 of 3  /  Bill status")
                VStack(alignment: .leading, spacing: 10) {
                    Image(systemName: "checkmark").font(.system(size: 22, weight: .semibold))
                        .foregroundStyle(palette.success)
                    Badge(text: "Paid")
                    Text("Already paid").font(.system(size: 24, weight: .bold)).foregroundStyle(palette.text)
                    Text("There is no payment due for this bill.")
                        .font(.system(size: 16)).foregroundStyle(palette.textSoft)
                }
                .card(padding: 18)
                VStack(spacing: 10) {
                    detail("Company", company.name)
                    detail(company.idLabel, idText)
                }
                .card(padding: 14)
            } bottom: {
                PrimaryButton(title: "Back to billers") {
                    self.check = nil
                    self.company = nil
                }
            }
        } else {
            Screen {
                BackBar(title: "Pay bill") { self.check = nil }
                Eyebrow(text: "Step 3 of 3  /  Review")
                Heading(title: "Bill found")
                VStack(alignment: .leading, spacing: 8) {
                    Badge(text: "Unpaid")
                    Text(company.name).font(.system(size: 18, weight: .bold)).foregroundStyle(palette.text)
                    Text("\(company.idLabel)  ·  \(idText)").font(.system(size: 14)).foregroundStyle(palette.textSoft)
                    Text(Format.egp(check.amount.value))
                        .font(.system(size: 32, weight: .bold)).foregroundStyle(palette.accentText)
                }
                .card(padding: 18)
                SummaryCard(amount: check.amount.value)
                if !store.canAfford(check.amount.value) {
                    ErrorBanner(message: store.tooMuchMessage)
                }
            } bottom: {
                PrimaryButton(title: "Pay bill", icon: "lock",
                              enabled: store.canAfford(check.amount.value)) { pay(company, check) }
            }
        }
    }

    private func detail(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label).font(.system(size: 14)).foregroundStyle(palette.textSoft)
            Spacer()
            Text(value).font(.system(size: 14, weight: .semibold)).foregroundStyle(palette.text)
        }
    }

    static func icon(_ category: String) -> String {
        switch category.lowercased() {
        case "electricity": return "bolt"
        case "water": return "drop"
        case "gas": return "flame"
        case "internet": return "wifi"
        case "telecom": return "iphone"
        default: return "doc.plaintext"
        }
    }

    private func load() async {
        guard companies.isEmpty else { return }
        do {
            companies = try await store.api.companies()
            loadError = nil
        } catch {
            loadError = error.localizedDescription
        }
        loading = false
    }

    private func find(_ company: Company) {
        checking = true
        checkError = nil
        Task {
            do {
                check = try await store.api.checkBill(company: company, billID: billID)
            } catch {
                checkError = error.localizedDescription
            }
            checking = false
        }
    }

    private func pay(_ company: Company, _ check: BillCheck) {
        let api = store.api
        let id = billID
        request = PaymentRequest(title: "Confirm bill payment", to: company.name,
                                 amount: check.amount.value,
                                 perform: { try await api.payBill(company: company, billID: id) })
    }
}
