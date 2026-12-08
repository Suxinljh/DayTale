import SwiftUI

/// One page for everything about leaving the phone: whether it happens
/// automatically, on which network, how much already did, and what it means for
/// other devices.
///
/// Settings used to split this across 「备份」 and 「上传」, which made the same
/// decision look like two unrelated ones — "should this back up" and "on what
/// network" are the same question asked twice.
struct BackupSettingsView: View {
    @Environment(AppModel.self) private var app

    @State private var autoBackup = BackupPreferences.autoBackupEnabled
    @State private var wifiOnly = UploadPolicy.wifiOnly
    @State private var isWorking = false

    private var summary: MomentStore.BackupSummary {
        let _ = app.momentStore.revision
        return app.momentStore.backupSummary()
    }

    private var pendingMoments: Int {
        max(summary.totalMoments - summary.backedUpMoments, 0)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                status
                overview
                switches
                manual
                boundary
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 40)
        }
        .background(Theme.paper)
        .navigationTitle("备份设置")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .task {
            app.autoBackup.refreshCounts()
            await app.autoBackup.pump()
        }
    }

    // MARK: - Pieces

    /// The sentence the user came here to read: is it running, stuck, or done.
    private var status: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(app.autoBackup.statusText)
                .font(.text(.title3).weight(.medium))
                .foregroundStyle(Theme.ink)
            let detail = statusDetail
            if !detail.isEmpty {
                Text(detail)
                    .font(.text(.caption))
                    .foregroundStyle(Theme.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var statusDetail: String {
        if let upload = app.autoBackup.currentUpload {
            return "正在传这一组，还有 \(upload.total - upload.done) 张。可以离开这个页面，备份会继续。"
        }
        if let error = app.autoBackup.lastError {
            return error
        }
        if let at = app.autoBackup.lastSuccessAt {
            return "上次完成：\(Format.relative(at))"
        }
        return ""
    }

    private var overview: some View {
        HStack(spacing: 10) {
            statCard(
                "已备份",
                "\(summary.backedUpMoments) / \(summary.totalMoments)",
                note: "个瞬间"
            )
            statCard(
                "待备份",
                "\(summary.pendingPhotos) 张",
                note: pendingMoments > 0 ? "\(pendingMoments) 个瞬间" : "全部完成"
            )
            statCard(
                "本机副本",
                Format.bytes(LibraryFiles.totalBytes()),
                note: "无权限时的副本"
            )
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
                        Task { await app.autoBackup.pump() }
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
                    // Turning the limit off should not wait for a network change.
                    if !value {
                        Task {
                            await app.importCoordinator.resumePending()
                            await app.autoBackup.pump()
                        }
                    }
                }
        }
        .background(Theme.raised)
        .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
    }

    private var manual: some View {
        Button {
            Task {
                isWorking = true
                await app.autoBackup.pump()
                isWorking = false
            }
        } label: {
            HStack {
                if isWorking || app.autoBackup.isRunning {
                    ProgressView().tint(Theme.ink)
                    Text("正在备份…")
                } else {
                    Image(systemName: "icloud.and.arrow.up")
                    Text(app.autoBackup.pendingMoments > 0 ? "立即备份剩下的瞬间" : "已全部备份")
                }
                Spacer()
            }
            .font(.text(.subheadline))
            .foregroundStyle(app.autoBackup.pendingMoments > 0 ? Theme.ink : Theme.muted)
            .padding(16)
            .frame(maxWidth: .infinity)
            .background(Theme.raised)
            .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(app.autoBackup.pendingMoments == 0 || isWorking)
    }

    /// The part users get wrong, and the part reviewers look for: what leaves the
    /// phone, and what other devices can see. One paragraph, not three lines —
    /// three lines read as a checklist to skim and skip.
    private var boundary: some View {
        Text("没备份的瞬间只在这台手机上，网页端和其他设备看不到。备份只传你创建的瞬间，不会上传整个相册，而且是单向的：在云端删除不会删掉系统相册里的照片。")
            .font(.text(.caption))
            .foregroundStyle(Theme.muted)
            .lineSpacing(3)
            .padding(.horizontal, 4)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func statCard(_ label: String, _ value: String, note: String?) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.text(.caption2))
                .foregroundStyle(Theme.muted)
            Text(value)
                .font(.figure(.title3).monospacedDigit())
                .foregroundStyle(Theme.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(note ?? " ")
                .font(.text(.caption2))
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 14)
        .padding(.vertical, 14)
        .background(Theme.raised)
        .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
    }
}
