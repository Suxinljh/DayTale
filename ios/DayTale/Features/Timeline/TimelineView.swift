import SwiftUI

struct TimelineView: View {
    let album: AlbumSummary

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @Environment(\.verticalSizeClass) private var verticalSizeClass

    @State private var moments: [MomentSummary] = []
    @State private var detail: AlbumSummary?
    @State private var nextCursor: String?
    @State private var isLoading = true
    @State private var isLoadingMore = false
    @State private var errorMessage: String?
    @State private var actionError: String?
    @State private var isImporting = false
    @State private var showsEdit = false
    @State private var showDelete = false
    @State private var cachedAt: Date?
    /// How far the page has been pulled up, for the title hand-off to the bar.
    @State private var scrollOffset: CGFloat = 0
    @State private var descriptionTruncated = false
    @State private var showsFullDescription = false
    @State private var showsDrift = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.cardGap) {
                albumHeader

                driftNotice

            if let cachedAt {
                OfflineBanner(savedAt: cachedAt)
            }

                if isLoading {
                    ProgressView()
                        .tint(Theme.muted)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 60)
                } else if let errorMessage, entries.isEmpty {
                    ErrorStateView(message: errorMessage) {
                        Task { await load(reset: true) }
                    }
                } else if entries.isEmpty {
                    EmptyStateView(
                        title: "还没有瞬间",
                        message: "这个相册里还没有记录任何瞬间。"
                    )
                } else {
                    // Landscape doubles the columns so each tile keeps roughly
                    // half its portrait size instead of stretching wide.
                    LazyVGrid(
                        columns: Array(
                            repeating: GridItem(.flexible(), spacing: 12, alignment: .top),
                            count: verticalSizeClass == .compact ? 4 : 2
                        ),
                        alignment: .leading,
                        spacing: 22
                    ) {
                        ForEach(entries) { entry in
                            switch entry {
                            case let .remote(moment):
                                NavigationLink {
                                    MomentView(moment: moment)
                                } label: {
                                    MomentCard(moment: moment)
                                }
                                .buttonStyle(.plain)
                            case let .local(record):
                                NavigationLink {
                                    LocalMomentView(record: record)
                                } label: {
                                    LocalMomentCard(record: record)
                                }
                                .buttonStyle(.plain)
                            }
                        }

                        // The list ends with a way to add the next moment, so a
                        // long album does not send the user back to the menu.
                        Button {
                            isImporting = true
                        } label: {
                            NewMomentCard()
                        }
                        .buttonStyle(.plain)
                    }

                    if let nextCursor {
                        Button {
                            Task { await loadMore(cursor: nextCursor) }
                        } label: {
                            if isLoadingMore {
                                ProgressView().tint(Theme.muted)
                            } else {
                                Text("加载更多")
                                    .font(.footnote)
                                    .foregroundStyle(Theme.muted)
                            }
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 32)
        }
        .background(Theme.paper)
        // The page owns its title; the bar's copy only appears once the page
        // one has scrolled up under it.
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .onScrollGeometryChange(for: CGFloat.self) { geometry in
            geometry.contentOffset.y + geometry.contentInsets.top
        } action: { _, offset in
            scrollOffset = offset
        }
        // An album is a place of its own; the tab bar stays on the root screens.
        .toolbar(.hidden, for: .tabBar)
        .refreshable { await load(reset: true) }
        .task { if moments.isEmpty { await load(reset: true) } }
        .toolbar {
            // Landscape: the title lives in the bar from the start (the page
            // header keeps only blurb and counts). It must ride the principal
            // title slot — a custom view in the leading slot gets wrapped in a
            // glass circle by iOS 26 and truncates to a single character.
            ToolbarItem(placement: .principal) {
                Text(shown.title)
                    .font(.headline)
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                    .opacity(verticalSizeClass == .compact ? 1 : titleCollapsed)
                    .allowsHitTesting(false)
            }
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button {
                        isImporting = true
                    } label: {
                        Label("添加瞬间", systemImage: "plus")
                    }
                    Button {
                        showsEdit = true
                    } label: {
                        Label("编辑相册", systemImage: "pencil")
                    }
                    Button {
                        Task { await toggleFeature() }
                    } label: {
                        Label(
                            shown.featured ? "取消精选" : "设为精选",
                            systemImage: shown.featured ? "star.slash" : "star"
                        )
                    }
                    Divider()
                    Button(role: .destructive) {
                        showDelete = true
                    } label: {
                        Label("删除相册", systemImage: "trash")
                    }
                } label: {
                    Image(systemName: "ellipsis")
                        .foregroundStyle(Theme.ink)
                }
            }
        }
        .sheet(isPresented: $showsFullDescription) {
            AlbumDescriptionSheet(
                title: shown.title,
                text: shown.description ?? "",
                counts: "\(shown.momentCount) 个瞬间 · \(shown.photoCount) 张照片"
            )
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
            .presentationBackground(Theme.paper)
        }
        .sheet(isPresented: $isImporting) {
            ImportSheet(mode: .newMoment(shown))
                .environment(app)
        }
        .sheet(isPresented: $showsEdit) {
            AlbumFormView(mode: .edit(shown)) {
                Task { await load(reset: true) }
            }
        }
        .alert("删除相册？", isPresented: $showDelete) {
            Button("删除相册", role: .destructive) {
                Task { await deleteAlbum() }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text(
                "相册和其中的 \(shown.momentCount) 个瞬间、\(shown.photoCount) 张照片会进入回收站，保留 7 天。"
            )
        }
        .alert("操作失败", isPresented: showsError) {
            Button("好", role: .cancel) { actionError = nil }
        } message: {
            Text(actionError ?? "")
        }
        .onChange(of: app.libraryRevision) { _, _ in
            Task { await load(reset: true) }
        }
        .task {
            // Cheap, throttled, and never destructive: it only reports.
            await app.driftAuditor.audit(albumId: album.id)
        }
        .sheet(isPresented: $showsDrift) {
            DriftSheet(albumId: album.id)
                .environment(app)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
                .presentationBackground(Theme.paper)
        }
    }

    /// One line above the grid when a cloud twin disappeared elsewhere. The
    /// photos are still here, so this is an explanation, not an error.
    @ViewBuilder
    private var driftNotice: some View {
        let found = app.driftAuditor.findings(inAlbum: album.id)
        if !found.isEmpty {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: "cloud.slash")
                    .font(.system(size: 14))
                    .foregroundStyle(Theme.muted)
                    .padding(.top, 2)
                VStack(alignment: .leading, spacing: 3) {
                    Text("有 \(found.count) 个瞬间已在其他设备删除")
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(Theme.ink)
                    Text("照片还在这台手机上，只是云端副本没了。")
                        .font(.caption2)
                        .foregroundStyle(Theme.muted)
                }
                Spacer(minLength: 8)
                Button("查看") { showsDrift = true }
                    .font(.footnote)
                    .foregroundStyle(Theme.ink)
            }
            .padding(12)
            .background(
                Theme.raised,
                in: RoundedRectangle(cornerRadius: 12, style: .continuous)
            )
        }
    }

    /// The row that opened us carries a snapshot; edits land here first.
    private var shown: AlbumSummary { detail ?? album }

    private var showsError: Binding<Bool> {
        Binding(
            get: { actionError != nil },
            set: { if !$0 { actionError = nil } }
        )
    }

    /// 0 while the page title is still on show, 1 once it has slid under the bar.
    private var titleCollapsed: CGFloat {
        min(max(scrollOffset / 36, 0), 1)
    }

    private var albumHeader: some View {
        VStack(alignment: .leading, spacing: 6) {
            if verticalSizeClass != .compact {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(shown.title)
                        .font(.display(.largeTitle))
                        .foregroundStyle(Theme.ink)
                    if shown.featured {
                        Image(systemName: "star.fill")
                            .font(.caption)
                            .foregroundStyle(Theme.accent)
                    }
                }
                // Crossfades into the bar's copy instead of repeating it.
                .opacity(1 - titleCollapsed)
            }

            if let description = shown.description, !description.isEmpty {
                Text(description)
                    .font(.subheadline)
                    .foregroundStyle(Theme.muted)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .background {
                        // The hidden copy measures the untruncated text against
                        // the two-line height it was given.
                        ViewThatFits(in: .vertical) {
                            Text(description)
                                .font(.subheadline)
                                .preference(key: DescriptionOverflowKey.self, value: false)
                            Color.clear
                                .preference(key: DescriptionOverflowKey.self, value: true)
                        }
                        .hidden()
                    }
                    .onPreferenceChange(DescriptionOverflowKey.self) { overflow in
                        descriptionTruncated = overflow
                    }
            }

            HStack(alignment: .firstTextBaseline) {
                Text("\(shown.momentCount) 个瞬间 · \(shown.photoCount) 张照片")
                    .font(.caption)
                    .foregroundStyle(Theme.muted)
                Spacer(minLength: 12)
                if descriptionTruncated {
                    Text("展开")
                        .font(.caption)
                        .foregroundStyle(Theme.accent)
                }
            }
        }
        .padding(.top, 6)
        .contentShape(Rectangle())
        .onTapGesture {
            if descriptionTruncated { showsFullDescription = true }
        }
    }

    /// Server page merged with whatever lives on this phone. Reading `revision`
    /// is what makes a local write show up without a network round trip.
    private var entries: [TimelineEntry] {
        _ = app.momentStore.revision
        return TimelineEntry.merge(
            local: app.momentStore.moments(inAlbum: album.id),
            remote: moments
        )
    }

    private func load(reset: Bool) async {
        if reset { isLoading = moments.isEmpty }
        errorMessage = nil
        do {
            async let fresh: APIEnvelope<AlbumSummary> = app.client.get(
                "/api/albums/\(album.id)"
            )
            let page: APIEnvelope<[MomentSummary]> = try await app.client.get(
                "/api/albums/\(album.id)/moments",
                query: [URLQueryItem(name: "limit", value: "30")]
            )
            detail = try await fresh.data
            if reset {
                moments = page.data
                cachedAt = nil
                OfflineCache.save(
                    TimelineSnapshot(
                        album: detail,
                        moments: page.data,
                        nextCursor: page.meta?.nextCursor
                    ),
                    for: "timeline.\(album.id)"
                )
            } else {
                moments.append(contentsOf: page.data)
            }
            nextCursor = page.meta?.nextCursor
        } catch {
            if (error as? APIError)?.isCancellation != true {
                if reset, moments.isEmpty,
                   let (snapshot, savedAt) = OfflineCache.load(
                       TimelineSnapshot.self,
                       for: "timeline.\(album.id)"
                   ) {
                    detail = snapshot.album
                    moments = snapshot.moments
                    nextCursor = snapshot.nextCursor
                    cachedAt = savedAt
                } else {
                    errorMessage = error.localizedDescription
                }
            }
        }
        isLoading = false
    }

    private func toggleFeature() async {
        do {
            if shown.featured {
                let _: APIEnvelope<FeaturedRef> = try await app.client.delete(
                    "/api/albums/\(shown.id)/feature"
                )
            } else {
                let _: APIEnvelope<FeaturedRef> = try await app.client.post(
                    "/api/albums/\(shown.id)/feature",
                    body: EmptyBody()
                )
            }
            await load(reset: true)
            app.notifyLibraryChanged()
        } catch {
            actionError = error.localizedDescription
        }
    }

    private func deleteAlbum() async {
        do {
            let _: APIEnvelope<DeletedAlbumRef> = try await app.client.delete(
                "/api/albums/\(shown.id)"
            )
            ImagePipeline.shared.invalidateAlbum(shown.id)
            app.notifyLibraryChanged()
            dismiss()
        } catch {
            actionError = error.localizedDescription
        }
    }

    private func loadMore(cursor: String) async {
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let page: APIEnvelope<[MomentSummary]> = try await app.client.get(
                "/api/albums/\(album.id)/moments",
                query: [
                    URLQueryItem(name: "limit", value: "30"),
                    URLQueryItem(name: "cursor", value: cursor),
                ]
            )
            moments.append(contentsOf: page.data)
            nextCursor = page.meta?.nextCursor
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

private struct FeaturedRef: Decodable {
    let featuredAlbumId: String?
}

private struct DeletedAlbumRef: Decodable {
    let id: String
    let deleted: Bool
}

/// Moment tile in the album's 2-column grid: the Web's `MomentCard` cover
/// stack, then the event date, title and photo count stacked underneath.
struct MomentCard: View {
    let moment: MomentSummary

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.clear
                .aspectRatio(1, contentMode: .fit)
                .overlay {
                    CoverStack(sources: moment.coverImages.map { AssetSource.remoteURL(AlbumSummary.url($0)) })
                }

            Text(Format.eventDate(moment.eventDate))
                .font(.system(size: 10))
                .tracking(1.4)
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
                .padding(.top, 11)

            Text(moment.title)
                .font(.system(size: 17))
                .tracking(-0.2)
                .foregroundStyle(Theme.ink)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
                .padding(.top, 5)

            Text("\(moment.photoCount) 张照片")
                .font(.system(size: 11))
                .foregroundStyle(Theme.muted)
                .padding(.top, 6)
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }
}

/// Trailing slot in an album's grid: the same silhouette as a moment card, with
/// the empty cover stack standing in for the photos it is about to hold.
struct NewMomentCard: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.clear
                .aspectRatio(1, contentMode: .fit)
                .overlay {
                    ZStack {
                        CoverStack(sources: [nil, nil, nil])
                        Circle()
                            .fill(Theme.paper.opacity(0.45))
                            .frame(width: 46, height: 46)
                        Image(systemName: "plus")
                            .font(.system(size: 22, weight: .regular))
                            .foregroundStyle(Theme.ink)
                    }
                }

            Text("今天")
                .font(.system(size: 10))
                .tracking(1.4)
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
                .padding(.top, 11)

            Text("新增瞬间")
                .font(.system(size: 17))
                .tracking(-0.2)
                .foregroundStyle(Theme.ink)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
                .padding(.top, 5)

            Text("从相册选择照片")
                .font(.system(size: 11))
                .foregroundStyle(Theme.muted)
                .padding(.top, 6)
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .contentShape(Rectangle())
    }
}

private struct TimelineSnapshot: Codable {
    let album: AlbumSummary?
    let moments: [MomentSummary]
    let nextCursor: String?
}

/// The album blurb at full length, opened by tapping the two-line preview.
private struct AlbumDescriptionSheet: View {
    let title: String
    let text: String
    let counts: String

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title)
                .font(.display(.title2))
                .foregroundStyle(Theme.ink)
            Text(counts)
                .font(.caption)
                .foregroundStyle(Theme.muted)
            ScrollView {
                Text(text)
                    .font(.body)
                    .foregroundStyle(Theme.ink.opacity(0.86))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 4)
            }
        }
        .padding(.horizontal, 22)
        .padding(.top, 22)
        .padding(.bottom, 8)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Theme.paper)
    }
}

private struct DescriptionOverflowKey: PreferenceKey {
    static var defaultValue = false
    static func reduce(value: inout Bool, nextValue: () -> Bool) {
        value = value || nextValue()
    }
}
