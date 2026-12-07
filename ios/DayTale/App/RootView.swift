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
                .font(.brand(34))
                .foregroundStyle(Theme.ink)
            ProgressView()
                .tint(Theme.muted)
        }
    }
}

struct MainTabView: View {
    let user: AuthUser

    @Environment(\.verticalSizeClass) private var verticalSizeClass
    @State private var selection = 0

    /// Landscape phones: the floating bottom bar would eat the strip's row, so
    /// the tabs move to a vertical glass rail on the right edge instead.
    private var isCompact: Bool { verticalSizeClass == .compact }

    var body: some View {
        TabView(selection: $selection) {
            NavigationStack {
                FeaturedView()
                    .compactTabRail(selection: $selection, isCompact: isCompact, showsBackup: true)
            }
            .tabItem { Label("精选", systemImage: "sparkles") }
            .tag(0)

            NavigationStack {
                AlbumsView()
                    .compactTabRail(selection: $selection, isCompact: isCompact)
            }
            .tabItem { Label("相册", systemImage: "rectangle.stack") }
            .tag(1)

            NavigationStack {
                SettingsView()
                    .compactTabRail(selection: $selection, isCompact: isCompact)
            }
            .tabItem { Label("设置", systemImage: "gearshape") }
            .tag(2)
        }
        .tint(Theme.accent)
    }
}

/// Attaches the vertical tab rail to a tab's root screen only — pushed pages
/// (moment, timeline) keep their own chrome and hide the rail with the bar.
/// The rail floats over the content (like the portrait bottom bar), so the
/// page's own centring stays true to the full screen width.
private struct CompactTabRail: ViewModifier {
    @Binding var selection: Int
    let isCompact: Bool
    var showsBackup = false

    func body(content: Content) -> some View {
        content
            .toolbar(isCompact ? .hidden : .visible, for: .tabBar)
            .overlay(alignment: .trailing) {
                if isCompact {
                    TabRail(selection: $selection, showsBackup: showsBackup)
                }
            }
    }
}

/// The column the rail occupies; content pages pad their trailing edge by
/// this much in landscape so nothing important sits under the glass.
enum CompactRail {
    static let width: CGFloat = 76
}

extension View {
    fileprivate func compactTabRail(
        selection: Binding<Int>,
        isCompact: Bool,
        showsBackup: Bool = false
    ) -> some View {
        modifier(CompactTabRail(selection: selection, isCompact: isCompact, showsBackup: showsBackup))
    }
}

/// The three tabs as a vertical Liquid Glass capsule, mirroring the floating
/// bar's icon-over-label cells. The backup badge rides the same column at the
/// top, so it shares the rail's vertical axis.
private struct TabRail: View {
    @Binding var selection: Int
    var showsBackup = false

    var body: some View {
        ZStack(alignment: .top) {
            VStack(spacing: 6) {
                cell(0, "精选", "sparkles")
                cell(1, "相册", "rectangle.stack")
                cell(2, "设置", "gearshape")
            }
            .padding(.vertical, 14)
            .padding(.horizontal, 8)
            .background {
                if #available(iOS 26.0, *) {
                    Capsule().fill(.clear).glassEffect(.regular, in: .capsule)
                } else {
                    Capsule().fill(Theme.raised)
                }
            }
            .frame(maxHeight: .infinity, alignment: .bottom)
            .padding(.bottom, 8)

            if showsBackup {
                BackupBadge()
                    .padding(.top, 4)
            }
        }
        .frame(width: CompactRail.width - 16)
        .frame(maxHeight: .infinity)
        .padding(.trailing, 10)
        .padding(.leading, 6)
    }

    private func cell(_ tag: Int, _ label: String, _ symbol: String) -> some View {
        Button {
            selection = tag
        } label: {
            VStack(spacing: 3) {
                Image(systemName: symbol)
                    .font(.system(size: 17))
                Text(label)
                    .font(.system(size: 9))
            }
            .foregroundStyle(selection == tag ? Theme.accent : Theme.muted)
            .frame(width: 44, height: 48)
            .background {
                if selection == tag {
                    Capsule().fill(Theme.raised)
                }
            }
        }
        .buttonStyle(.plain)
    }
}
