import SwiftUI

struct AlbumsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.verticalSizeClass) private var verticalSizeClass

    @State private var albums: [AlbumSummary] = []
    @State private var totals: LibraryTotals?
    @State private var nextCursor: String?
    @State private var isLoading = true
    @State private var isLoadingMore = false
    @State private var errorMessage: String?
    @State private var cachedAt: Date?
    @State private var showCreate = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                header

                if let totals {
                    Text("\(totals.albums) 个相册 · \(totals.moments) 个瞬间 · \(totals.photos) 张照片")
                        .font(.text(.caption))
                        .foregroundStyle(Theme.muted)
                }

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
                } else if albums.isEmpty {
                    EmptyStateView(
                        title: "还没有相册",
                        message: "点击右上角新建一个相册，例如「2026」。"
                    )
                } else {
                    // Landscape doubles the columns so each tile keeps roughly
                    // half its portrait size instead of stretching wide.
                    LazyVGrid(
                        columns: Array(
                            repeating: GridItem(.flexible(), spacing: 12),
                            count: verticalSizeClass == .compact ? 4 : 2
                        ),
                        alignment: .leading,
                        spacing: 22
                    ) {
                        ForEach(albums) { album in
                            NavigationLink {
                                TimelineView(album: album)
                            } label: {
                                AlbumCard(album: album)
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
                                    .font(.text(.footnote))
                                    .foregroundStyle(Theme.muted)
                            }
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                    }
                }
            }
            .padding(.horizontal, 20)
            // Landscape: keep the grid clear of the floating tab rail.
            .padding(.trailing, verticalSizeClass == .compact ? CompactRail.width : 0)
            .padding(.bottom, 32)
        }
        .background(Theme.paper)
        // The heading shares its row with the create button, so the large
        // navigation title would only repeat it one line higher.
        .toolbar(.hidden, for: .navigationBar)
        .refreshable { await load(reset: true) }
        .task { if albums.isEmpty { await load(reset: true) } }
        .sheet(isPresented: $showCreate) {
            AlbumFormView(mode: .create) {
                Task { await load(reset: true) }
            }
        }
        .onChange(of: app.libraryRevision) { _, _ in
            Task { await load(reset: true) }
        }
    }

    private var header: some View {
        HStack(alignment: .firstTextBaseline) {
            Text("我的相册")
                .font(.display(.largeTitle))
                .foregroundStyle(Theme.ink)
            Spacer(minLength: 12)
            Button {
                showCreate = true
            } label: {
                Image(systemName: "plus")
                    .font(.system(size: 18, weight: .medium))
                    .foregroundStyle(Theme.ink)
                    .frame(width: 44, height: 44)
                    .glassCircle()
            }
            .buttonStyle(.plain)
            .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 8 }
        }
        .padding(.top, 6)
    }

    private func load(reset: Bool) async {
        if reset { isLoading = albums.isEmpty }
        errorMessage = nil
        do {
            let page: APIEnvelope<[AlbumSummary]> = try await app.client.get(
                "/api/albums",
                query: [URLQueryItem(name: "limit", value: "50")]
            )
            if reset {
                albums = page.data
                totals = page.meta?.totals
                cachedAt = nil
                OfflineCache.save(
                    AlbumSnapshot(albums: page.data, totals: page.meta?.totals),
                    for: "albums.first"
                )
            } else {
                albums.append(contentsOf: page.data)
            }
            nextCursor = page.meta?.nextCursor
        } catch {
            // A failed first page falls back to the last snapshot; a failed
            // "load more" keeps whatever is already on screen.
            if reset, albums.isEmpty,
               let (snapshot, savedAt) = OfflineCache.load(
                   AlbumSnapshot.self,
                   for: "albums.first"
               ) {
                albums = snapshot.albums
                totals = snapshot.totals
                cachedAt = savedAt
            } else {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }

    private func loadMore(cursor: String) async {
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let page: APIEnvelope<[AlbumSummary]> = try await app.client.get(
                "/api/albums",
                query: [
                    URLQueryItem(name: "limit", value: "50"),
                    URLQueryItem(name: "cursor", value: cursor),
                ]
            )
            albums.append(contentsOf: page.data)
            nextCursor = page.meta?.nextCursor
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

private struct AlbumSnapshot: Codable {
    let albums: [AlbumSummary]
    let totals: LibraryTotals?
}

/// Album tile in the 2-column grid: the Web's `AlbumCard` — stacked cover,
/// then title, then counts.
struct AlbumCard: View {
    let album: AlbumSummary

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.clear
                .aspectRatio(1, contentMode: .fit)
                .overlay {
                    CoverStack(sources: album.coverImages.map { AssetSource.remoteURL(AlbumSummary.url($0)) })
                }

            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(album.title)
                    .font(.system(size: 17))
                    .tracking(-0.2)
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                Spacer(minLength: 0)
                if album.featured {
                    Text("精选")
                        .font(.system(size: 9, weight: .medium))
                        .tracking(1.2)
                        .foregroundStyle(Theme.accent)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(Theme.accent.opacity(0.12), in: Capsule())
                }
            }
            .padding(.top, 11)

            Text("\(album.momentCount) 个瞬间 · \(album.photoCount) 张照片")
                .font(.system(size: 11))
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
                .padding(.top, 5)

            Text("更新于 \(Format.relative(album.updatedAt))")
                .font(.system(size: 11))
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
