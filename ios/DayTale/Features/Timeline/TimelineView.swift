import SwiftUI

struct TimelineView: View {
    let album: AlbumSummary

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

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

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.cardGap) {
                albumHeader

            if let cachedAt {
                OfflineBanner(savedAt: cachedAt)
            }

                if isLoading {
                    ProgressView()
                        .tint(Theme.muted)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 60)
                } else if let errorMessage {
                    ErrorStateView(message: errorMessage) {
                        Task { await load(reset: true) }
                    }
                } else if moments.isEmpty {
                    EmptyStateView(
                        title: "还没有瞬间",
                        message: "这个相册里还没有记录任何瞬间。"
                    )
                } else {
                    LazyVGrid(
                        columns: [
                            GridItem(.flexible(), spacing: 12, alignment: .top),
                            GridItem(.flexible(), spacing: 12, alignment: .top),
                        ],
                        alignment: .leading,
                        spacing: 22
                    ) {
                        ForEach(moments) { moment in
                            NavigationLink {
                                MomentView(moment: moment)
                            } label: {
                                MomentCard(moment: moment)
                            }
                            .buttonStyle(.plain)
                        }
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
        .navigationTitle(shown.title)
        .navigationBarTitleDisplayMode(.inline)
        // An album is a place of its own; the tab bar stays on the root screens.
        .toolbar(.hidden, for: .tabBar)
        .refreshable { await load(reset: true) }
        .task { if moments.isEmpty { await load(reset: true) } }
        .toolbar {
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
                    Image(systemName: "ellipsis.circle")
                        .foregroundStyle(Theme.ink)
                }
            }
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
        .confirmationDialog("删除相册？", isPresented: $showDelete, titleVisibility: .visible) {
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
    }

    /// The row that opened us carries a snapshot; edits land here first.
    private var shown: AlbumSummary { detail ?? album }

    private var showsError: Binding<Bool> {
        Binding(
            get: { actionError != nil },
            set: { if !$0 { actionError = nil } }
        )
    }

    private var albumHeader: some View {
        VStack(alignment: .leading, spacing: 6) {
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
            if let description = shown.description, !description.isEmpty {
                Text(description)
                    .font(.subheadline)
                    .foregroundStyle(Theme.muted)
            }
            Text("\(shown.momentCount) 个瞬间 · \(shown.photoCount) 张照片")
                .font(.caption)
                .foregroundStyle(Theme.muted)
        }
        .padding(.top, 6)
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
                    CoverStack(urls: moment.coverImages.map(AlbumSummary.url))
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

private struct TimelineSnapshot: Codable {
    let album: AlbumSummary?
    let moments: [MomentSummary]
    let nextCursor: String?
}
