import SwiftUI

/// How one transaction is shown: icon, title, sign.
struct TxnInfo {
    let icon: String
    let title: String
    let incoming: Bool
    let counterpartLabel: String   // "To" or "From"
    let counterpart: String
    var direction: String? = nil   // "Sent" / "Received" for transfers

    init(_ txn: Txn, me: Int?, people: [Int: PublicCustomer]) {
        let received = txn.kind == "Send money" && txn.receiver == me
        incoming = txn.kind == "Cash in" || received
        counterpartLabel = received ? "From" : "To"
        switch txn.kind {
        case "Cash in":
            icon = "square.and.arrow.down"; title = "Cash in"; counterpart = "Your Zilo-Cash wallet"
        case "Cash out":
            icon = "square.and.arrow.up"; title = "Cash out"; counterpart = "Cash"
        case "Send money":
            icon = received ? "arrow.down.left" : "paperplane"
            direction = received ? "Received" : "Sent"
            let other = people[received ? txn.customer : (txn.receiver ?? -1)]
            title = other?.name ?? (received ? "Money received" : "Money sent")
            counterpart = other.map { "\($0.name) · \(Format.phone($0.phone))" } ?? txn.details
        case "Bill":
            icon = "doc.plaintext"
            // details look like "Electricity bill to North Cairo Electricity for ..."
            title = txn.details.components(separatedBy: " to ").first ?? "Bill"
            let rest = txn.details.components(separatedBy: " to ").dropFirst().joined(separator: " to ")
            counterpart = rest.components(separatedBy: " for ").first ?? rest
        case "Tuition":
            icon = "graduationcap"; title = "Tuition payment"
            let rest = txn.details.components(separatedBy: " to ").dropFirst().joined(separator: " to ")
            counterpart = rest.components(separatedBy: " for ").first ?? rest
        case "Mobile recharge":
            icon = "iphone"; title = "Mobile recharge"; counterpart = "Your mobile credit"
        default:
            icon = "arrow.left.arrow.right"; title = txn.kind; counterpart = txn.details
        }
    }
}

/// The list card used on Home (last 5) and History (all).
struct TransactionList: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    var limit: Int? = nil
    var filter: (Txn) -> Bool = { _ in true }
    let emptyTitle: String
    let emptyMessage: String
    let loadingTitle: String
    let onTap: (Txn) -> Void

    var body: some View {
        let rows = Array(store.transactions.filter(filter).prefix(limit ?? .max))
        if store.loadingTransactions && store.transactions.isEmpty {
            SkeletonList(title: loadingTitle)
        } else if let error = store.transactionsError, store.transactions.isEmpty {
            ErrorBanner(message: error)
        } else if rows.isEmpty {
            EmptyState(icon: "clock.arrow.circlepath", title: emptyTitle, message: emptyMessage)
        } else {
            VStack(spacing: 0) {
                ForEach(Array(rows.enumerated()), id: \.element.id) { index, txn in
                    if index > 0 {
                        // thin line between rows
                        Rectangle().fill(palette.border).frame(height: 1)
                    }
                    row(txn).padding(.vertical, 4)
                }
            }
            .card(padding: 10)
        }
    }

    private func row(_ txn: Txn) -> some View {
        let info = TxnInfo(txn, me: store.profile?.id, people: store.people)
        // money in shows the amount; money out shows amount + fee (what left the wallet)
        let shown = info.incoming ? txn.amount.value : txn.amount.value + txn.fee.value
        let subtitle = [info.direction, Format.when(txn.time)].compactMap { $0 }.joined(separator: " · ")
        return Button { onTap(txn) } label: {
            HStack(spacing: 12) {
                IconTile(systemName: info.icon, incoming: info.incoming)
                VStack(alignment: .leading, spacing: 2) {
                    Text(info.title).font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(palette.text).lineLimit(1)
                    Text(subtitle).font(.system(size: 14)).foregroundStyle(palette.textSoft)
                }
                Spacer()
                Text(Format.signed(shown, incoming: info.incoming))
                    .font(.system(size: 15, weight: .bold))
                    .foregroundStyle(info.incoming ? palette.success : palette.text)
            }
            .frame(minHeight: 50)
            .contentShape(Rectangle())
        }
        .accessibilityLabel("\(info.title), \(subtitle), \(Format.signed(shown, incoming: info.incoming))")
    }
}

// ---------- History ----------

struct HistoryView: View {
    @EnvironmentObject private var store: AppStore
    @State private var filter = "All"
    @State private var receipt: Txn?

    private let filters = ["All", "Money in", "Money out", "Bills"]

    var body: some View {
        Screen {
            TabHeader(title: "History")
            Eyebrow(text: "Wallet activity")
            Heading(title: "Your transactions", subtitle: "All amounts are in Egyptian pounds.")
            SegmentPicker(options: filters.map { ($0, $0) }, selection: $filter)
            TransactionList(filter: matches,
                            emptyTitle: "No transactions yet",
                            emptyMessage: "Wallet transactions will appear here.",
                            loadingTitle: "Loading transactions…") { receipt = $0 }
        }
        .refreshable { await store.refresh() }
        .sheet(item: $receipt) { ReceiptSheet(txn: $0) }
    }

    private func matches(_ txn: Txn) -> Bool {
        let incoming = TxnInfo(txn, me: store.profile?.id, people: store.people).incoming
        switch filter {
        case "Money in": return incoming
        case "Money out": return !incoming
        case "Bills": return ["Bill", "Tuition", "Mobile recharge"].contains(txn.kind)
        default: return true
        }
    }
}

// ---------- receipt ----------

struct ReceiptSheet: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    let txn: Txn

    var body: some View {
        let info = TxnInfo(txn, me: store.profile?.id, people: store.people)
        let paidFee = info.incoming && txn.kind == "Send money" ? Decimal(0) : txn.fee.value
        VStack(alignment: .leading, spacing: 12) {
            SheetHeader(title: "Transaction receipt")
            Badge(text: "Completed")
            VStack(alignment: .leading, spacing: 4) {
                Text(info.title).font(.system(size: 18, weight: .bold)).foregroundStyle(palette.text)
                Text(Format.full(txn.time)).font(.system(size: 14)).foregroundStyle(palette.textSoft)
            }
            VStack(spacing: 10) {
                line(info.counterpartLabel, info.counterpart)
                line("Amount", Format.egp(txn.amount.value))
                line("Fee 1%", Format.egp(paidFee))
                HStack {
                    Text("Total").font(.system(size: 14, weight: .semibold)).foregroundStyle(palette.text)
                    Spacer()
                    Text(Format.egp(txn.amount.value + paidFee))
                        .font(.system(size: 18, weight: .bold)).foregroundStyle(palette.accentText)
                }
                line("Reference", txn.refId)
            }
            .card(padding: 14)
            ShareLink(item: shareText(info, fee: paidFee)) {
                Label("Share receipt", systemImage: "square.and.arrow.up")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(palette.onGold)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background(palette.gold, in: RoundedRectangle(cornerRadius: 16))
            }
        }
        .sheetStyle(palette, height: 470)
    }

    private func line(_ label: String, _ value: String) -> some View {
        HStack(alignment: .top) {
            Text(label).font(.system(size: 14)).foregroundStyle(palette.textSoft)
            Spacer(minLength: 16)
            Text(value).font(.system(size: 14, weight: .semibold)).foregroundStyle(palette.text)
                .multilineTextAlignment(.trailing)
        }
    }

    private func shareText(_ info: TxnInfo, fee: Decimal) -> String {
        """
        Zilo-Cash receipt
        \(info.title) – \(Format.full(txn.time))
        \(info.counterpartLabel): \(info.counterpart)
        Amount: \(Format.egp(txn.amount.value))
        Fee: \(Format.egp(fee))
        Total: \(Format.egp(txn.amount.value + fee))
        Reference: \(txn.refId)
        """
    }
}
