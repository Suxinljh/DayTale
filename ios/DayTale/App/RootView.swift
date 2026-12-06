import SwiftUI

struct RootView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        ZStack {
            Theme.paper.ignoresSafeArea()
            switch app.phase {
            case .loading:
                SplashView()
            case .signedOut:
                SignInView()
            case let .signedIn(user):
                MainTabView(user: user)
            }
        }
        // First sign-in by email code leaves the account without a password.
        // Deletion only accepts a password, so this gate is not skippable
        // (deletion plan §6.1).
        .sheet(isPresented: passwordGate) {
            PasswordSheet(passwordSet: false, required: true) {
                Task { await app.refreshPasswordState() }
            }
            .environment(app)
        }
        .task {
            if case .loading = app.phase {
                await app.bootstrap()
            }
        }
    }

    private var passwordGate: Binding<Bool> {
        Binding(
            get: { app.passwordSet == false },
            set: { _ in }
        )
    }
}

private struct SplashView: View {
    var body: some View {
        VStack(spacing: 12) {
            Text("DayTale")
                .font(.display(.largeTitle))
                .foregroundStyle(Theme.ink)
            ProgressView()
                .tint(Theme.muted)
        }
    }
}

struct MainTabView: View {
    let user: AuthUser

    var body: some View {
        TabView {
            NavigationStack {
                FeaturedView()
            }
            .tabItem { Label("精选", systemImage: "sparkles") }

            NavigationStack {
                AlbumsView()
            }
            .tabItem { Label("相册", systemImage: "rectangle.stack") }

            NavigationStack {
                SettingsView()
            }
            .tabItem { Label("设置", systemImage: "gearshape") }
        }
        .tint(Theme.accent)
    }
}
