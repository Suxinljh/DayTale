import SwiftUI

struct AlbumsView: View {
    @Environment(AppModel.self) private var app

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
                if let totals {
                    Text("\(totals.albums) 个相册 · \(totals.moments) 个瞬间 · \(totals.photos) 张照片")
                        .font(.caption)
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
                    LazyVStack(spacing: 10) {
                        ForEach(albums) { album in
                            NavigationLink {
                                TimelineView(album: album)
                            } label: {
                                AlbumRow(album: album)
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
                        .padding(.vertical, 14)
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 32)
        }
        .background(Theme.paper)
        .navigationTitle("我的相册")
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    showCreate = true
                } label: {
                    Image(systemName: "plus")
                        .foregroundStyle(Theme.ink)
                }
            }
        }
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
