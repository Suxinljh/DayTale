import SwiftUI

/// The corner of the featured page: one icon that answers "have my photos left
/// for the cloud yet?".
///
/// Four states, three motions. Uploading redraws itself continuously, a finished
/// or failed backup draws once, a switched-off backup is still. Monochrome white
/// on the black page — a colour would read as a notification, and this is not
/// one.
struct BackupBadge: View {
    @Environment(AppModel.self) private var app
    @State private var showsSheet = false

    private var engine: AutoBackupEngine { app.autoBackup }

    /// Not named `State`: that shadows SwiftUI's property wrapper and turns every
    /// `@State` in this file into a compiler error.
    private enum Mode {
        case running
        /// Work exists but the path does not qualify (cellular under Wi-Fi-only).
        case waiting
        case success
        case failure
        case off
    }

    private enum Motion {
        case continuous
        case once
        case still
    }

    private var mode: Mode {
        if !BackupPreferences.autoBackupEnabled { return .off }
        if engine.isRunning { return .running }
        if engine.lastError != nil, engine.pendingMoments > 0 { return .failure }
        if engine.pendingMoments > 0 { return .waiting }
        return .success
    }

    var body: some View {
        Button {
            showsSheet = true
        } label: {
            icon
                .font(.system(size: 15, weight: .regular))
                .foregroundStyle(Theme.ink)
                .symbolRenderingMode(.monochrome)
                .frame(width: 36, height: 36)
                // The same Liquid Glass disc the back and more buttons wear, so
                // the badge reads as a control and not as a floating glyph.
                .modifier(BadgeSurface())
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(accessibilityLabel)
        .sheet(isPresented: $showsSheet) {
            BackupSheetView()
                .environment(app)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
                .presentationBackground(Theme.paper)
        }
        .task {
            // Entering the featured page is the most reliable "app is awake" sign
            // we get without a scene-phase observer on every screen.
            await engine.pump()
        }
    }

    @ViewBuilder
    private var icon: some View {
        switch mode {
        case .running:
            drawn("icloud.and.arrow.up.fill", motion: .continuous)
        case .success:
            drawn("checkmark.icloud.fill", motion: .once)
        case .failure:
            drawn("xmark.icloud.fill", motion: .once)
        case .waiting:
            // Same shape as uploading, but still: the work exists, the network
            // just has not qualified. Motion here would claim progress that is
            // not happening.
            Image(systemName: "icloud.and.arrow.up.fill")
                .opacity(0.55)
        case .off:
            Image(systemName: "icloud.slash.fill")
        }
    }

    /// `drawOn` is iOS 26 only; older systems keep the icon and drop the drawing.
    ///
    /// It also does not rasterise on the iOS 26 simulator: the icon comes out
    /// blank, while every other symbol effect (`pulse`, `bounce`, `variableColor`)
    /// renders normally, and it stays blank across monochrome, hierarchical and
    /// palette rendering. That reads as a simulator defect rather than a bug
    /// here, so the simulator falls back to the still icon and the page stays
    /// reviewable. The device keeps the motion.
    @ViewBuilder
    private func drawn(_ name: String, motion: Motion) -> some View {
        if #available(iOS 26.0, *), !Self.drawOnUnavailableHere {
            switch motion {
            case .continuous:
                Image(systemName: name)
                    .symbolEffect(.drawOn.individually, options: .repeat(.continuous))
            case .once:
                Image(systemName: name)
                    .symbolEffect(.drawOn.byLayer, options: .nonRepeating)
            case .still:
                Image(systemName: name)
            }
        } else {
            Image(systemName: name)
        }
    }

    private static var drawOnUnavailableHere: Bool {
        #if targetEnvironment(simulator)
        true
        #else
        false
        #endif
    }

    private var accessibilityLabel: String {
        switch mode {
        case .running: return "正在备份"
        case .waiting: return "等待备份"
        case .success: return "备份完成"
        case .failure: return "备份失败"
        case .off: return "自动备份已关闭"
        }
    }
}

/// Liquid Glass on iOS 26, where the system's own round buttons live. Older
/// systems fall back to the raised disc, because glass does not exist there.
private struct BadgeSurface: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.glassEffect(.regular.interactive(), in: .circle)
        } else {
            content.background(Theme.raised, in: Circle())
        }
    }
}
