import SwiftUI

@main
struct MonemetricsApp: App {
    @StateObject private var store = Store()
    @Environment(\.scenePhase) private var scenePhase

    init() {
        let bar = UITabBarAppearance()
        bar.configureWithOpaqueBackground()
        bar.backgroundColor = UIColor(Theme.tabBar)
        bar.shadowColor = UIColor(Theme.cardLine)
        let item = UITabBarItemAppearance()
        item.normal.iconColor = UIColor(Theme.faint)
        item.normal.titleTextAttributes = [.foregroundColor: UIColor(Theme.faint)]
        item.selected.iconColor = UIColor(Theme.gold)
        item.selected.titleTextAttributes = [.foregroundColor: UIColor(Theme.text)]
        bar.stackedLayoutAppearance = item
        UITabBar.appearance().standardAppearance = bar
        UITabBar.appearance().scrollEdgeAppearance = bar
    }

    var body: some Scene {
        WindowGroup {
            TabView {
                TodayView()
                    .tabItem { Label("Today", systemImage: "chart.bar") }
                OutlookView()
                    .tabItem { Label("Outlook", systemImage: "chart.xyaxis.line") }
                HistoryView()
                    .tabItem { Label("History", systemImage: "clock") }
                MoreView()
                    .tabItem { Label("More", systemImage: "ellipsis") }
            }
            .tint(Theme.gold)
            .environmentObject(store)
            .preferredColorScheme(.dark)
            .task {
                // A look once a minute while the app is open; no more.
                while !Task.isCancelled {
                    await store.refreshIfDue()
                    try? await Task.sleep(nanoseconds: UInt64(Store.refreshEvery * 1_000_000_000))
                }
            }
            .onChange(of: scenePhase) { phase in
                if phase == .active { Task { await store.refreshIfDue() } }
            }
        }
    }
}

/// The black page every tab sits on, scrolling, with pull to refresh.
struct Page<Content: View>: View {
    @EnvironmentObject private var store: Store
    @ViewBuilder let content: () -> Content

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                content()
            }
            .padding(.bottom, 24)
        }
        .refreshable { await store.load() }
        .background(Theme.ground.ignoresSafeArea())
    }
}
