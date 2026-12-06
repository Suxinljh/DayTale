import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var app

    @State private var settings: SettingsPayload?
    @State private var usage = DiskUsage()
    @State private var cacheMessage: String?
    @State private var isLoading = false
    @State private var showSignOut = false
    @State private var showClearCache = false
    @State private var showsPassword = false
    @State private var showsDeletion = false
    @AppStorage("uploadsWifiOnly") private var wifiOnlyUploads = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                profileCard
                storageSection
                uploadSection
                trashSection
                cacheSection
                accountSection
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 40)
        }
        .background(Theme.paper)
        .navigationTitle("设置")
        .navigationBarTitleDisplayMode(.large)
        .task { await load() }
        .sheet(isPresented: $showsPassword) {
            PasswordSheet(passwordSet: app.passwordSet ?? true)
                .environment(app)
        }
        .sheet(isPresented: $showsDeletion) {
            AccountDeletionView()
                .environment(app)
        }
        .confirmationDialog("退出登录？", isPresented: $showSignOut, titleVisibility: .visible) {
            Button("退出登录", role: .destructive) {
                app.signOut()
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("本地缓存的照片会被清除，云端数据不受影响。")
        }
    }

    // MARK: - Sections

    private var profileCard: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(currentUser?.email ?? "—")
                .font(.subheadline)
                .foregroundStyle(Theme.ink)
            if let name = currentUser?.name, !name.isEmpty {
                Text(name)
                    .font(.caption)
                    .foregroundStyle(Theme.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Theme.raised)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    private var storageSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "云端存储")
            if let storage = settings?.storage {
                VStack(spacing: 10) {
                    metricRow("已使用", "\(Format.bytes(storage.bytesUsed)) / \(Format.bytes(storage.bytesLimit))")
                    metricRow("照片", "\(storage.photoCount) 张")
                    if storage.pendingPhotoCount > 0 {
                        metricRow("上传中", "\(storage.pendingPhotoCount) 张 · \(Format.bytes(storage.pendingBytes))")
                    }
                    if storage.trashItemCount > 0 {
                        metricRow("回收站", "\(storage.trashItemCount) 项 · 不占配额")
                    }
                }
                .padding(16)
                .background(Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            } else {
                Text(isLoading ? "读取中…" : "暂时无法读取存储信息。")
                    .font(.footnote)
                    .foregroundStyle(Theme.muted)
            }
        }
    }

    private var uploadSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "上传")
            Toggle(isOn: $wifiOnlyUploads) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("仅 Wi-Fi 上传")
                        .font(.subheadline)
                        .foregroundStyle(Theme.ink)
                    Text("蜂窝网络下不传照片，连上 Wi-Fi 后自动继续。")
                        .font(.caption)
                        .foregroundStyle(Theme.muted)
                }
            }
            .tint(Theme.accent)
            .padding(16)
            .background(Theme.raised)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .onChange(of: wifiOnlyUploads) { _, newValue in
                // Turning the limit off should not wait for a network change.
                if !newValue {
                    Task { await app.importCoordinator.resumePending() }
                }
            }
        }
    }

    private var trashSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "回收站")
            NavigationLink {
                TrashView()
            } label: {
                HStack {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("已删除的内容")
                            .font(.subheadline)
                            .foregroundStyle(Theme.ink)
                        Text(trashSummary)
                            .font(.caption)
                            .foregroundStyle(Theme.muted)
                    }
                    Spacer()
                    Image(systemName: "chevron.right")
                        .font(.footnote)
                        .foregroundStyle(Theme.muted)
                }
                .padding(16)
                .background(Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .buttonStyle(.plain)
        }
    }

    /// Deleting frees quota immediately, so the count is the only hint that
    /// something is waiting to be purged.
    private var trashSummary: String {
        guard let count = settings?.storage.trashItemCount, count > 0 else {
            return "空 · 删除的项目保留 7 天"
        }
        return "\(count) 项 · 保留 7 天"
    }

    private var cacheSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "本地缓存")
            VStack(spacing: 12) {
                HStack {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("图片缓存")
                            .font(.subheadline)
                            .foregroundStyle(Theme.ink)
                        Text(Format.bytes(usage.total))
                            .font(.caption)
                            .foregroundStyle(Theme.muted)
                    }
                    Spacer()
                    Button("清理") {
                        showClearCache = true
                    }
                    .font(.footnote)
                    .buttonStyle(.bordered)
                    .tint(Theme.muted)
                    .disabled(usage.total == 0)
                }
                Divider().overlay(Theme.line)
                metricRow("缩略图", Format.bytes(usage.thumbnails))
                metricRow("原图", Format.bytes(usage.originals))
                if let message = cacheMessage {
                    Text(message)
                        .font(.caption)
                        .foregroundStyle(Theme.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .padding(16)
            .background(Theme.raised)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .confirmationDialog("清理本地缓存？", isPresented: $showClearCache, titleVisibility: .visible) {
            Button("清理", role: .destructive) { clearCache() }
            Button("取消", role: .cancel) {}
        } message: {
            Text("只删除手机上的缓存文件，云端照片不受影响。")
        }
    }

    private var accountSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "账号")
            Button {
                showsPassword = true
            } label: {
                HStack {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(app.passwordSet == false ? "设置密码" : "修改密码")
                            .font(.subheadline)
                            .foregroundStyle(Theme.ink)
                        Text(
                            app.passwordSet == false
                                ? "目前只能用邮箱验证码登录"
                                : "用当前密码换一个新密码"
                        )
                        .font(.caption)
                        .foregroundStyle(Theme.muted)
                    }
                    Spacer()
                    Image(systemName: "chevron.right")
                        .font(.footnote)
                        .foregroundStyle(Theme.muted)
                }
                .padding(16)
                .background(Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .buttonStyle(.plain)
            .disabled(app.passwordSet == nil)

            Button {
                showSignOut = true
            } label: {
                VStack(spacing: 4) {
                    Text("退出登录")
                        .font(.subheadline)
                        .foregroundStyle(
                            app.passwordSet == false
                                ? Theme.muted
                                : Color(red: 0.95, green: 0.45, blue: 0.45)
                        )
                    if app.passwordSet == false {
                        Text("先设置密码，才能退出登录与注销账号")
                            .font(.caption2)
                            .foregroundStyle(Theme.muted)
                    }
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 15)
                .background(Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .buttonStyle(.plain)
            // Without a password the account could neither sign back in nor be
            // deleted, so the door is closed until one exists (plan §6.1).
            .disabled(app.passwordSet == false)

            Button {
                showsDeletion = true
            } label: {
                VStack(spacing: 4) {
                    Text("注销账号")
                        .font(.subheadline)
                        .foregroundStyle(
                            app.passwordSet == true ? Theme.danger : Theme.muted
                        )
                    Text("永久删除账号与全部照片，不可恢复")
                        .font(.caption2)
                        .foregroundStyle(Theme.muted)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 15)
                .background(Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .buttonStyle(.plain)
            // Needs a password to prove identity server-side (plan §4.1).
            .disabled(app.passwordSet != true)

            Text("DayTale \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")")
                .font(.caption2)
                .foregroundStyle(Theme.muted)
                .frame(maxWidth: .infinity, alignment: .center)
                .padding(.top, 8)
        }
    }

    // MARK: - Helpers

    private var currentUser: AuthUser? {
        if case let .signedIn(user) = app.phase { return user }
        return nil
    }

    private func metricRow(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label)
                .font(.footnote)
                .foregroundStyle(Theme.muted)
            Spacer()
            Text(value)
                .font(.footnote.monospacedDigit())
                .foregroundStyle(Theme.ink)
        }
    }

    private func load() async {
        isLoading = true
        if let envelope: APIEnvelope<SettingsPayload> = try? await app.client.get("/api/settings") {
            settings = envelope.data
        }
        await app.refreshPasswordState()
        usage = ImagePipeline.shared.diskUsage()
        isLoading = false
    }

    private func clearCache() {
        let freed = usage.total
        ImagePipeline.shared.reset()
        usage = ImagePipeline.shared.diskUsage()
        cacheMessage = freed > 0
            ? "已清理 \(Format.bytes(freed))，下拉或重新进入可继续浏览。"
            : "缓存已经是空的。"
    }
}
