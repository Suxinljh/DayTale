import SwiftUI

/// The corner of the featured page: how much of this phone has left for the
/// cloud, without a settings trip.
///
/// Most of the time it is a quiet cloud. While a backup runs it becomes a ring
/// that fills, because "something is happening" needs to be visible at a glance
/// and the user should not have to wonder whether the app is stuck.
struct BackupBadge: View {
    @Environment(AppModel.self) private var app
    @State private var showsSheet = false
    @State private var breathes = false

    private var engine: AutoBackupEngine { app.autoBackup }

    private var isActive: Bool { engine.isRunning }
    private var isWaiting: Bool {
        if case .waiting = engine.activity { return true }
        return false
    }
    private var isSettled: Bool {
        !isActive && !isWaiting && engine.pendingMoments == 0
    }

    var body: some View {
        Button {
            showsSheet = true
        } label: {
            ZStack {
                Circle()
                    .fill(Theme.raised)
                    .frame(width: 38, height: 38)

                if isActive {
                    // Track plus the filled arc: a bare arc at 5% reads as a
                    // rendering glitch rather than "just started".
                    Circle()
                        .stroke(Theme.muted.opacity(0.18), lineWidth: 2)
                        .frame(width: 24, height: 24)
                    Circle()
                        .trim(from: 0, to: max(engine.fraction, 0.03))
                        .stroke(
                            Theme.ink,
                            style: StrokeStyle(lineWidth: 2, lineCap: .round)
                        )
                        .frame(width: 24, height: 24)
                        .rotationEffect(.degrees(-90))
                        .animation(.easeOut(duration: 0.35), value: engine.fraction)
                    Circle()
                        .fill(Theme.ink)
                        .frame(width: 4, height: 4)
                } else {
                    Image(systemName: symbol)
                        .font(.system(size: 14, weight: .regular))
                        .foregroundStyle(isSettled ? Theme.muted : Theme.ink)
                        .scaleEffect(breathes ? 1.08 : 1)
                }
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(isActive ? "正在备份，\(Int(engine.fraction * 100))%" : "备份")
        .onAppear {
            engine.refreshCounts()
            startBreathing()
        }
        .task {
            // Entering the featured page is the most reliable "app is awake" sign
            // we get without a scene-phase observer on every screen.
            await engine.pump()
        }
        .onChange(of: isActive) { _, _ in startBreathing() }
        .onChange(of: isWaiting) { _, _ in startBreathing() }
        .sheet(isPresented: $showsSheet) {
            BackupSheetView()
                .environment(app)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
                .presentationBackground(Theme.paper)
        }
    }

    private var symbol: String {
        if isWaiting { return "wifi.slash" }
        if isSettled { return "checkmark.icloud" }
        return "icloud.and.arrow.up"
    }

    /// A slow breath while there is work, stillness once everything is up. The
    /// animation is the whole point of the badge: it says "still working" without
    /// a spinner that implies the user is blocked.
    private func startBreathing() {
        guard isActive || isWaiting, !UIAccessibility.isReduceMotionEnabled else {
            breathes = false
            return
        }
        breathes = false
        withAnimation(.easeInOut(duration: 1.4).repeatForever(autoreverses: true)) {
            breathes = true
        }
    }
}
