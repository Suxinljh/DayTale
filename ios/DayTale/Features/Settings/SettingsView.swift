import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var app

    @State private var settings: SettingsPayload?
    @State private var albums: [AlbumSummary] = []
    @State private var usage = DiskUsage()
    @State private var isSavingPreference = false
    @State private var isLoading = false
    @State private var showSignOut = false
    @State private var showsPassword = false
    @State private var showsDeletion = false
    @AppStorage("uploadsWifiOnly") private var wifiOnlyUploads = false
    /// Mirrors the stored value; the real decisions are made at the point of
    /// upload (see `BackupPreferences`), this only renders and writes them.
    @State private var autoBackup = BackupPreferences.autoBackupEnabled

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                profileCard
                preferenceSection
                storageSection
                backupSection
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
        // The cache has its own screen now, so the row's figure is refreshed on
        // every return instead of only on the first appearance.
        .onAppear { usage = ImagePipeline.shared.diskUsage() }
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

    /// Identity in one line: who you are on the left, how you sign in on the right.
    private var profileCard: some View {
        HStack(spacing: 12) {
            Text(displayName)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(Theme.ink)
                .lineLimit(1)
            Spacer(minLength: 8)
            Text(currentUser?.email ?? "—")
                .font(.caption)
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
                .truncationMode(.middle)
        }
        .padding(16)
        .background(Theme.raised)
        .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
    }

    /// Two account-level defaults the Web has had since V1.0: which album the
    /// featured page opens, and how a moment's photos are laid out. Each is its
    /// own card, and the layout explanation sits outside the card so the row
    /// itself stays a single line of label plus value.
    private var preferenceSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "偏好")

            card {
                preferenceRow(title: "精选相册") {
                    Menu {
                        Button("最新") { savePreference(featuredAlbumId: .some(nil)) }
                        ForEach(albums) { album in
                            Button(album.title) {
                                savePreference(featuredAlbumId: .some(album.id))
                            }
                        }
                    } label: {
                        pillValue(featuredAlbumTitle)
                    }
                    .disabled(isSavingPreference || albums.isEmpty)
                }
            }

            card {
                preferenceRow(title: "照片布局") {
                    Menu {
                        Button("宫格") { savePreference(photoLayout: "grid") }
                        Button("时间线") { savePreference(photoLayout: "timeline") }
                    } label: {
                        pillValue(settings?.photoLayout == "timeline" ? "时间线" : "宫格")
                    }
                    .disabled(isSavingPreference)
                }
            }

            Text("打开任意瞬间时的默认排列。在瞬间页面临时切换不会改这里。")
                .font(.caption)
                .foregroundStyle(Theme.muted)
                .padding(.horizontal, 4)
        }
    }

    private var featuredAlbumTitle: String {
        guard
            let id = settings?.featuredAlbumId,
            let album = albums.first(where: { $0.id == id })
        else { return "最新" }
        return album.title
    }

    private func preferenceRow<Accessory: View>(
        title: String,
        @ViewBuilder accessory: () -> Accessory
    ) -> some View {
        HStack(spacing: 12) {
            Text(title)
                .font(.subheadline)
                .foregroundStyle(Theme.ink)
            Spacer(minLength: 12)
            accessory()
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 15)
    }

    /// The current value reads as plain text plus a caret: the row already
    /// looks tappable, and a filled pill made the preference cards taller than
    /// every other card on the page.
    private func pillValue(_ text: String) -> some View {
        HStack(spacing: 8) {
            Text(text)
                .font(.footnote)
                .foregroundStyle(Theme.ink)
                .lineLimit(1)
            Image(systemName: "chevron.down")
                .font(.system(size: 10, weight: .semibold))
                .foregroundStyle(Theme.muted)
        }
        .padding(.vertical, 6)
        .contentShape(Rectangle())
    }

    /// Three independent stats rather than one card split by rules: quota,
    /// library size and in-flight uploads are read separately, not compared.
    private var storageSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "云端存储")
            if let storage = settings?.storage {
                HStack(spacing: 10) {
                    statCard(
                        "已使用",
                        Format.bytes(storage.bytesUsed),
                        note: "共 \(Format.bytes(storage.bytesLimit))"
                    )
                    statCard("照片", "\(storage.photoCount) 张", note: "已上传")
                    statCard(
                        "上传中",
                        "\(storage.pendingPhotoCount) 张",
                        note: storage.pendingPhotoCount > 0
                            ? Format.bytes(storage.pendingBytes)
                            : "暂无"
                    )
                }
            } else {
                Text(isLoading ? "读取中…" : "暂时无法读取存储信息。")
                    .font(.footnote)
                    .foregroundStyle(Theme.muted)
            }
        }
    }

    /// The honest answer to "is my stuff in the cloud?", which Rev.2 makes a real
    /// question instead of a default (PRD §5.8).
    private var backupSection: some View {
        let _ = app.momentStore.revision
        let summary = app.momentStore.backupSummary()
        let pending = summary.totalMoments - summary.backedUpMoments
        return VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "备份")
            Text("云是可选备份，不是相册本体。没备份的瞬间只在这台手机上。")
                .font(.caption)
                .foregroundStyle(Theme.muted)
                .padding(.horizontal, 4)

            Toggle("自动备份", isOn: $autoBackup)
                .font(.subheadline)
                .foregroundStyle(Theme.ink)
                .tint(Theme.accent)
                .padding(16)
                .background(Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
                .onChange(of: autoBackup) { _, value in
                    BackupPreferences.autoBackupEnabled = value
                    if value {
                        Task { await app.autoBackup.pump() }
                    }
                }

            HStack(spacing: 10) {
                statCard(
                    "已备份",
                    "\(summary.backedUpMoments) / \(summary.totalMoments)",
                    note: "个瞬间"
                )
                statCard(
                    "待备份",
                    "\(summary.pendingPhotos) 张",
                    note: pending > 0 ? "\(pending) 个瞬间" : "全部完成"
                )
                statCard(
                    "本机副本",
                    Format.bytes(LibraryFiles.totalBytes()),
                    note: "无权限时的副本"
                )
            }

            Button {
                Task { await backupAll() }
            } label: {
                HStack {
                    if app.backupCoordinator.isBusy {
                        ProgressView().tint(Theme.muted)
                        Text("正在备份 \(Int(app.backupCoordinator.progress * 100))%")
                    } else {
                        Image(systemName: "icloud.and.arrow.up")
                        Text(pending > 0 ? "备份全部未备份的瞬间" : "已全部备份")
                    }
                    Spacer()
                }
                .font(.subheadline)
                .foregroundStyle(pending > 0 ? Theme.ink : Theme.muted)
                .padding(16)
                .frame(maxWidth: .infinity)
                .background(Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
            }
            .disabled(pending == 0 || app.backupCoordinator.isBusy)

            Text("没备份的瞬间只在这台手机上，网页端和其他设备看不到。备份只传你建的瞬间，不会传整个相册。")
                .font(.caption)
                .foregroundStyle(Theme.muted)
                .padding(.horizontal, 4)
        }
    }

    private func backupAll() async {
        let _ = app.momentStore.revision
        let records = app.momentStore.allMoments()
        for record in records where !record.isBackedUp {
            guard !Task.isCancelled else { return }
            let refs = app.momentStore.refs(momentLocalId: record.localId)
            await app.backupCoordinator.backup(record: record, refs: refs)
        }
    }

    private var uploadSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "上传")
            Toggle("仅 Wi-Fi 备份", isOn: $wifiOnlyUploads)
                .font(.subheadline)
                .foregroundStyle(Theme.ink)
                .tint(Theme.accent)
                .padding(16)
                .background(Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
                .onChange(of: wifiOnlyUploads) { _, newValue in
                    // Turning the limit off should not wait for a network change.
                    if !newValue {
                        Task { await app.importCoordinator.resumePending() }
                    }
                }
            Text("蜂窝网络下不上传照片字节，连上 Wi-Fi 后自动继续。")
                .font(.caption)
                .foregroundStyle(Theme.muted)
                .padding(.horizontal, 4)
        }
    }

    private var trashSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "回收站")
            NavigationLink {
                TrashView()
            } label: {
                linkRow(title: "已删除的内容", subtitle: trashSummary)
            }
            .buttonStyle(.plain)
        }
    }

    /// Deleting frees quota immediately, so the count is the only hint that
    /// something is waiting to be purged. An empty trash needs no subtitle.
    private var trashSummary: String? {
        guard let count = settings?.storage.trashItemCount, count > 0 else {
            return nil
        }
        return "\(count) 项 · 保留 7 天"
    }

    private var cacheSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "本地缓存")
            NavigationLink {
                CacheView()
            } label: {
                linkRow(title: "图片缓存", subtitle: nil, value: Format.bytes(usage.total))
            }
            .buttonStyle(.plain)
        }
    }

    private var accountSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "账号")
            // Two separate cards: password and account deletion are different
            // decisions, so they do not share one box cut by a rule.
            VStack(spacing: 10) {
                Button {
                    showsPassword = true
                } label: {
                    rowLabel(
                        title: app.passwordSet == false ? "设置密码" : "修改密码",
                        subtitle: app.passwordSet == false ? "目前只能用邮箱验证码登录" : nil
                    )
                }
                .buttonStyle(.plain)
                .background(Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
                .disabled(app.passwordSet == nil)

                Button {
                    showsDeletion = true
                } label: {
                    rowLabel(title: "注销账号", subtitle: nil)
                }
                .buttonStyle(.plain)
                .background(Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
                // Needs a password to prove identity server-side (plan §4.1).
                .disabled(app.passwordSet != true)
            }

            // Signing out leaves the account, not just the screen. It stays a
            // bare destructive label rather than a card, so it reads as an exit
            // rather than one more setting to open.
            Button {
                showSignOut = true
            } label: {
                VStack(spacing: 4) {
                    Text("退出登录")
                        .font(.subheadline.weight(.medium))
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
                .padding(.vertical, 10)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            // Without a password the account could neither sign back in nor be
            // deleted, so the door is closed until one exists (plan §6.1).
            .disabled(app.passwordSet == false)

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

    /// Accounts registered by email code get the local part as their name, so
    /// the fallback keeps the left side from rendering an empty label.
    private var displayName: String {
        if let name = currentUser?.name, !name.isEmpty { return name }
        let email = currentUser?.email ?? ""
        return email.split(separator: "@").first.map(String.init) ?? "—"
    }

    private func card<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        content()
            .background(Theme.raised)
            .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
    }

    private func statCard(_ label: String, _ value: String, note: String?) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.caption2)
                .foregroundStyle(Theme.muted)
            Text(value)
                .font(.system(.title3, design: .default).weight(.semibold).monospacedDigit())
                .foregroundStyle(Theme.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(note ?? " ")
                .font(.caption2)
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 14)
        .padding(.vertical, 14)
        .background(Theme.raised)
        .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
    }

    private func linkRow(title: String, subtitle: String?, value: String? = nil) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(.subheadline)
                    .foregroundStyle(Theme.ink)
                if let subtitle {
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(Theme.muted)
                }
            }
            Spacer(minLength: 8)
            if let value {
                Text(value)
                    .font(.footnote.monospacedDigit())
                    .foregroundStyle(Theme.muted)
            }
            Image(systemName: "chevron.right")
                .font(.footnote)
                .foregroundStyle(Theme.muted)
        }
        .padding(16)
        .background(Theme.raised)
        .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
    }

    /// Row inside a shared card: no background of its own, just the chevron.
    private func rowLabel(title: String, subtitle: String?) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(.subheadline)
                    .foregroundStyle(Theme.ink)
                if let subtitle {
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(Theme.muted)
                }
            }
            Spacer(minLength: 8)
            Image(systemName: "chevron.right")
                .font(.footnote)
                .foregroundStyle(Theme.muted)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 15)
        .contentShape(Rectangle())
    }

    private func load() async {
        isLoading = true
        if let envelope: APIEnvelope<SettingsPayload> = try? await app.client.get("/api/settings") {
            settings = envelope.data
        }
        if let page: APIEnvelope<[AlbumSummary]> = try? await app.client.get(
            "/api/albums",
            query: [URLQueryItem(name: "limit", value: "50")]
        ) {
            albums = page.data
        }
        await app.refreshPasswordState()
        usage = ImagePipeline.shared.diskUsage()
        isLoading = false
    }

    /// PATCH only the field that changed; the server replies with the whole
    /// settings payload, which is the freshest truth for both rows.
    private func savePreference(featuredAlbumId: String?? = nil, photoLayout: String? = nil) {
        Task { await patch(featuredAlbumId: featuredAlbumId, photoLayout: photoLayout) }
    }

    private func patch(featuredAlbumId: String??, photoLayout: String?) async {
        guard !isSavingPreference else { return }
        isSavingPreference = true
        defer { isSavingPreference = false }

        var body: [String: String?] = [:]
        if let featuredAlbumId { body["featuredAlbumId"] = featuredAlbumId }
        if let photoLayout { body["photoLayout"] = photoLayout }

        do {
            let envelope: APIEnvelope<SettingsPayload> = try await app.client.patch(
                "/api/settings",
                body: PreferenceBody(values: body)
            )
            settings = envelope.data
            await app.refreshPreferences()
            // The featured page reads the same preference, so it has to reload.
            app.notifyLibraryChanged()
        } catch {
            // A failed preference write leaves the stored value on screen.
        }
    }
}

/// Sends only the keys that changed, and keeps an explicit `null` for
/// `featuredAlbumId` instead of dropping it (that is how 「最新」 is stored).
private struct PreferenceBody: Encodable {
    let values: [String: String?]

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: DynamicKey.self)
        for (key, value) in values {
            let codingKey = DynamicKey(stringValue: key)!
            if let value {
                try container.encode(value, forKey: codingKey)
            } else {
                try container.encodeNil(forKey: codingKey)
            }
        }
    }

    struct DynamicKey: CodingKey {
        var stringValue: String
        var intValue: Int? { nil }
        init?(stringValue: String) { self.stringValue = stringValue }
        init?(intValue: Int) { nil }
    }
}
