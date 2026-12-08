import SwiftUI

/// Everything the badge can lead to: what is happening now, what is left, and
/// the two switches that decide it. No separate settings page hop.
struct BackupSheetView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    @State private var autoBackup = BackupPreferences.autoBackupEnabled
    @State private var wifiOnly = UploadPolicy.wifiOnly
    @State private var isWorking = false

    private var engine: AutoBackupEngine { app.autoBackup }

    private var summary: MomentStore.BackupSummary {
        let _ = app.momentStore.revision
        return app.momentStore.backupSummary()
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    statusBlock
                    progressBlock
                    switches
                    actions
                    footnote
                }
                .padding(20)
            }
            .background(Theme.paper)
            .navigationTitle("备份")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("完成") { dismiss() }
                }
            }
            .task { engine.refreshCounts() }
        }
    }

    // MARK: - Pieces

    private var statusBlock: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(engine.statusText)
                .font(.text(.title3).weight(.medium))
                .foregroundStyle(Theme.ink)
            Text(statusDetail)
                .font(.text(.caption))
                .foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var statusDetail: String {
        if let upload = engine.currentUpload {
            return "这一组还有 \(upload.total - upload.done) 张。可以关掉这个面板，备份会继续。"
        }
        if let error = engine.lastError {
            return error
        }
        if let at = engine.lastSuccessAt {
            return "上次完成：\(Format.relative(at))"
        }
        return "备份只上传你建的瞬间，不会上传整个相册。"
    }

    private var progressBlock: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let upload = engine.currentUpload {
                ProgressView(value: Double(upload.done), total: Double(max(upload.total, 1)))
                    .tint(Theme.ink)
            } else {
                ProgressView(
                    value: Double(summary.backedUpMoments),
                    total: Double(max(summary.totalMoments, 1))
                )
                .tint(Theme.ink)
            }

            HStack {
                Text("已备份 \(summary.backedUpMoments) / \(summary.totalMoments) 个瞬间")
                Spacer()
                Text("待传 \(summary.pendingPhotos) 张")
            }
            .font(.text(.caption))
            .monospacedDigit()
            .foregroundStyle(Theme.muted)
        }
    }

    private var switches: some View {
        VStack(spacing: 0) {
            Toggle("自动备份", isOn: $autoBackup)
                .font(.text(.subheadline))
                .foregroundStyle(Theme.ink)
                .tint(Theme.accent)
                .padding(16)
                .onChange(of: autoBackup) { _, value in
                    BackupPreferences.autoBackupEnabled = value
                    if value {
                        Task { await engine.pump() }
                    }
                }

            Divider().padding(.leading, 16)

            Toggle("仅 Wi-Fi 备份", isOn: $wifiOnly)
                .font(.text(.subheadline))
                .foregroundStyle(Theme.ink)
                .tint(Theme.accent)
                .padding(16)
                .onChange(of: wifiOnly) { _, value in
                    UploadPolicy.wifiOnly = value
                    if !value {
                        Task { await engine.pump() }
                    }
                }
        }
        .background(Theme.raised)
        .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
    }

    private var actions: some View {
        Button {
            Task {
                isWorking = true
                await engine.pump()
                isWorking = false
            }
        } label: {
            HStack {
                if isWorking || engine.isRunning {
                    ProgressView().tint(Theme.ink)
                    Text("正在备份…")
                } else {
                    Image(systemName: "icloud.and.arrow.up")
                    Text(engine.pendingMoments > 0 ? "立即备份" : "全部已备份")
                }
                Spacer()
            }
            .font(.text(.subheadline))
            .foregroundStyle(Theme.ink)
            .padding(16)
            .frame(maxWidth: .infinity)
            .background(Theme.raised)
            .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(engine.pendingMoments == 0 || isWorking)
    }

    private var footnote: some View {
        Text("关闭自动备份后，新瞬间只保存在这台手机上。网页端和其他设备看不到没备份的瞬间，这是设计，不是故障。")
            .font(.text(.caption2))
            .foregroundStyle(Theme.muted)
    }
}
