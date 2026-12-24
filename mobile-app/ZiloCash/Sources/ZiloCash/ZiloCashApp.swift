import SwiftUI

@main
struct ZiloCashApp: App {
    @StateObject private var store = AppStore()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(store)
                .environment(\.palette, store.palette)
                .preferredColorScheme(store.isNight ? .dark : .light)
                .tint(store.palette.gold)
        }
    }
}

/// Logged out -> welcome / login screens. Logged in -> the 4 tabs.
struct RootView: View {
    @EnvironmentObject private var store: AppStore

    var body: some View {
        Group {
            if store.isLoggedIn {
                MainTabs()
                    .task { await store.refresh() }
            } else {
                AuthFlow()
            }
        }
        .animation(.easeInOut(duration: 0.25), value: store.isLoggedIn)
    }
}
