import SwiftUI

struct ProfileView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    @State private var deleting = false
    @State private var loggingOut = false

    var body: some View {
        Screen {
            TabHeader(title: "Profile", showAvatar: false)
            Eyebrow(text: "Your wallet")
            Heading(title: "Account settings")
            VStack(alignment: .leading, spacing: 4) {
                Text(store.profile?.name ?? "").font(.system(size: 24, weight: .bold)).foregroundStyle(palette.text)
                Text(Format.phone(store.profile?.phone ?? "")).font(.system(size: 16)).foregroundStyle(palette.textSoft)
            }
            .card(padding: 18)
            VStack(spacing: 10) {
                infoLine("Wallet balance", store.balanceText(store.profile?.balance))
                infoLine("Mobile credit", store.balanceText(store.profile?.credit))
                infoLine("Transactions", "\(store.transactions.count)")
            }
            .card(padding: 14)
            VStack(spacing: 4) {
                // a real on/off switch instead of a row with a chevron
                HStack(spacing: 12) {
                    IconTile(systemName: "moon")
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Dark mode").font(.system(size: 16, weight: .semibold)).foregroundStyle(palette.text)
                        Text(store.isNight ? "On" : "Off").font(.system(size: 14)).foregroundStyle(palette.textSoft)
                    }
                    Spacer()
                    Toggle("Dark mode", isOn: Binding(
                        get: { store.isNight },
                        set: { value in withAnimation(.easeInOut(duration: 0.3)) { store.isNight = value } }))
                        .labelsHidden()
                        .tint(palette.gold)
                }
                .frame(minHeight: 52)
                NavRow(icon: "lock", title: "Change PIN", subtitle: "Keep your wallet safe") {
                    store.open(.changePIN)
                }
                Button { loggingOut = true } label: {
                    HStack(spacing: 12) {
                        IconTile(systemName: "rectangle.portrait.and.arrow.right")
                        Text("Log out").font(.system(size: 16, weight: .semibold)).foregroundStyle(palette.text)
                        Spacer()
                    }
                    .frame(minHeight: 52)
                    .contentShape(Rectangle())
                }
            }
            .card(padding: 12)
            // Delete is a small text action, not a big button: it can't be undone.
            Button { deleting = true } label: {
                Label("Delete account", systemImage: "trash")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(palette.danger)
                    .frame(maxWidth: .infinity, minHeight: 44)
            }
            .padding(.top, 4)
        }
        .sheet(isPresented: $deleting) { DeleteAccountSheet() }
        .confirmationDialog("Log out of Zilo-Cash?", isPresented: $loggingOut, titleVisibility: .visible) {
            Button("Log out", role: .destructive) { Task { await store.logout() } }
            Button("Cancel", role: .cancel) {}
        }
    }

    private func infoLine(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label).font(.system(size: 14)).foregroundStyle(palette.textSoft)
            Spacer()
            Text(value).font(.system(size: 14, weight: .semibold)).foregroundStyle(palette.text)
        }
    }
}

struct ChangePINView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.dismiss) private var dismiss
    @State private var current = ""
    @State private var new = ""
    @State private var confirm = ""
    @State private var loading = false
    @State private var error: String?
    @State private var saved = false

    private var problem: String? {
        if confirm.count == 4 && new != confirm { return "The new PINs don't match." }
        if new.count == 4 && new == current { return "Choose a PIN you haven't used before." }
        return nil
    }

    var body: some View {
        Screen {
            BackBar(title: "Change PIN") { dismiss() }
            Eyebrow(text: "Security")
            Heading(title: "Choose a new PIN", subtitle: "Use a PIN you haven't used before.")
            PinBoxes(label: "Current PIN", pin: $current)
            PinBoxes(label: "New PIN", pin: $new)
            PinBoxes(label: "Confirm new PIN", pin: $confirm)
            if let message = problem ?? error { ErrorBanner(message: message) }
        } bottom: {
            PrimaryButton(title: "Save new PIN", loading: loading,
                          enabled: current.count == 4 && new.count == 4 && confirm.count == 4 && problem == nil) {
                save()
            }
        }
        .alert("PIN changed", isPresented: $saved) {
            Button("OK") { dismiss() }
        } message: {
            Text("Use your new PIN next time you log in or pay.")
        }
    }

    private func save() {
        loading = true
        error = nil
        Task {
            do {
                try await store.api.changePIN(old: current, new: new)
                saved = true
            } catch {
                self.error = error.localizedDescription
                current = ""
            }
            loading = false
        }
    }
}

struct DeleteAccountSheet: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.palette) private var palette
    @Environment(\.dismiss) private var dismiss
    @State private var pin = ""
    @State private var loading = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            SheetHeader(title: "Delete account?")
            Image(systemName: "exclamationmark.triangle").font(.system(size: 22, weight: .semibold))
                .foregroundStyle(palette.danger)
            Text("This permanently closes your wallet. Withdraw any remaining balance and save your receipts before deleting.")
                .font(.system(size: 16)).foregroundStyle(palette.textSoft)
            PinBoxes(label: "Enter your PIN to confirm", pin: $pin)
            if let error { ErrorBanner(message: error) }
            PrimaryButton(title: "Keep my account") { dismiss() }
            DangerButton(title: "Delete account", loading: loading, enabled: pin.count == 4) { delete() }
        }
        .sheetStyle(palette, height: error == nil ? 500 : 560)
    }

    private func delete() {
        loading = true
        error = nil
        Task {
            do {
                try await store.deleteAccount(pin: pin)
                dismiss()
            } catch {
                self.error = error.localizedDescription
                pin = ""
            }
            loading = false
        }
    }
}
