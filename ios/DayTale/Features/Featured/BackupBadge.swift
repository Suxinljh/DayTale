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
                .font(.system(size: 18, weight: .regular))
                .foregroundStyle(Theme.ink)
                .symbolRenderingMode(.monochrome)
                .frame(width: 44, height: 44)
                // The same Liquid Glass disc the back and more buttons wear, so
                // the badge reads as a control and not as a floating glyph.
                .glassCircle()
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

    /// `drawOn` rasterises blank on the iOS 26 simulator AND on iOS 27 devices
    /// (the badge came out an empty disc on a real iPhone 15 Pro), while `pulse`
    /// and `bounce` render everywhere. So the motion vocabulary here is pulse
    /// for in-flight work and one bounce for a finished result — never drawOn.
    @ViewBuilder
    private func drawn(_ name: String, motion: Motion) -> some View {
        switch motion {
        case .continuous:
            Image(systemName: name)
                .symbolEffect(.pulse, options: .repeat(.continuous))
        case .once:
            Image(systemName: name)
                .symbolEffect(.bounce, options: .nonRepeating)
        case .still:
            Image(systemName: name)
        }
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
