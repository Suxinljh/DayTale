import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.verticalSizeClass) private var verticalSizeClass

    @State private var settings: SettingsPayload?
    @State private var albums: [AlbumSummary] = []
    @State private var usage = DiskUsage()
    @State private var isSavingPreference = false
    @State private var isLoading = false
    @State private var showSignOut = false
    @State private var showsPassword = false
    @State private var showsDeletion = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                // Landscape: a bar title would sit centered in the short bar, so
                // the page carries its own leading heading instead, like the
                // featured header. The bar itself is hidden below.
                if verticalSizeClass == .compact {
                    Text("设置")
                        .font(.text(.title3).weight(.semibold))
                        .foregroundStyle(Theme.ink)
                }
                profileCard
                preferenceSection
                storageSection
                backupSection
                trashSection
                cacheSection
                accountSection
            }
            .padding(.horizontal, 20)
            // Landscape: keep the rows clear of the floating tab rail.
            .padding(.trailing, verticalSizeClass == .compact ? CompactRail.width : 0)
            .padding(.bottom, 40)
        }
        .background(Theme.paper)
        .navigationTitle("设置")
        .navigationBarTitleDisplayMode(.large)
        .toolbar(verticalSizeClass == .compact ? .hidden : .visible, for: .navigationBar)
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
        .alert("退出登录？", isPresented: $showSignOut) {
            Button("退出登录", role: .destructive) {
                app.signOut()
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("本地缓存的照片会被清除，云端数据不受影响。")
        }
    }

    // MARK: - Sections

    /// Identity in one card: the drawn avatar, then who you are over how you
    /// sign in. The avatar is generated from the account id, so it is the same
    /// picture on Android and here, and it never changes between launches.
    private var profileCard: some View {
        HStack(spacing: 12) {
            DayTaleAvatar(seed: currentUser?.id ?? "", size: 44)
            VStack(alignment: .leading, spacing: 3) {
                Text(displayName)
                    .font(.text(.subheadline).weight(.medium))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                Text(currentUser?.email ?? "—")
                    .font(.text(.caption))
                    .foregroundStyle(Theme.muted)
                    .lineLimit(1)
                    .truncationMode(.middle)
            }
            Spacer(minLength: 8)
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
                .font(.text(.caption))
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
                .font(.text(.subheadline))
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
                .font(.text(.footnote))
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
                    .font(.text(.footnote))
                    .foregroundStyle(Theme.muted)
            }
        }
    }

    /// One row, not two sections. "Whether to back up" and "on which network"
    /// are the same decision, and splitting them made the page read like two
    /// unrelated features (see `BackupSettingsView`).
    private var backupSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader(title: "备份")
            NavigationLink {
                BackupSettingsView()
                    .environment(app)
            } label: {
                linkRow(
                    title: "备份设置",
                    subtitle: backupSubtitle,
                    value: BackupPreferences.autoBackupEnabled ? "自动" : "手动"
                )
            }
            .buttonStyle(.plain)
        }
    }

    /// Only trouble needs a subtitle. A finished backup is the normal state, and
    /// "3 个瞬间已备份" told the user something they already assumed.
    private var backupSubtitle: String? {
        let _ = app.momentStore.revision
        let summary = app.momentStore.backupSummary()
        let pending = max(summary.totalMoments - summary.backedUpMoments, 0)
        guard pending > 0 else { return nil }
        return "还有 \(pending) 个瞬间未备份 · \(summary.pendingPhotos) 张待传"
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
                        .font(.text(.subheadline).weight(.medium))
                        .foregroundStyle(
                            app.passwordSet == false
                                ? Theme.muted
                                : Color(red: 0.95, green: 0.45, blue: 0.45)
                        )
                    if app.passwordSet == false {
                        Text("先设置密码，才能退出登录与注销账号")
                            .font(.text(.caption2))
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
                .font(.text(.caption2))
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

    /// Accounts registered by email code arrive with no name, so the card shows
    /// a nickname built from the account id — stable per account, and the same
    /// one the Android client shows — instead of the email's local part, which
    /// is already the line underneath.
    private var displayName: String {
        if let name = currentUser?.name, !name.isEmpty { return name }
        guard let id = currentUser?.id, !id.isEmpty else { return "—" }
        return Nickname.of(id)
    }

    private func card<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        content()
            .background(Theme.raised)
            .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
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

    private func linkRow(title: String, subtitle: String?, value: String? = nil) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(.text(.subheadline))
                    .foregroundStyle(Theme.ink)
                if let subtitle {
                    Text(subtitle)
                        .font(.text(.caption))
                        .foregroundStyle(Theme.muted)
                }
            }
            Spacer(minLength: 8)
            if let value {
                Text(value)
                    .font(.text(.footnote).monospacedDigit())
                    .foregroundStyle(Theme.muted)
            }
            Image(systemName: "chevron.right")
                .font(.text(.footnote))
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
                    .font(.text(.subheadline))
                    .foregroundStyle(Theme.ink)
                if let subtitle {
                    Text(subtitle)
                        .font(.text(.caption))
                        .foregroundStyle(Theme.muted)
                }
            }
            Spacer(minLength: 8)
            Image(systemName: "chevron.right")
                .font(.text(.footnote))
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
