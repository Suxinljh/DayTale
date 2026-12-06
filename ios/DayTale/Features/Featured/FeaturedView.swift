import SwiftUI

struct FeaturedView: View {
    @Environment(AppModel.self) private var app

    @State private var albums: [AlbumSummary] = []
    @State private var featuredAlbumId: String?
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var cachedAt: Date?

    private var featured: AlbumSummary? {
        if let featuredAlbumId,
           let match = albums.first(where: { $0.id == featuredAlbumId }) {
            return match
        }
        return albums.first
    }

    private var others: [AlbumSummary] {
        guard let featured else { return albums }
        return albums.filter { $0.id != featured.id }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                header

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
                        Task { await load() }
                    }
                } else if albums.isEmpty {
                    EmptyStateView(
                        title: "还没有相册",
                        message: "在「相册」中创建第一个相册，把照片留成故事。"
                    )
                } else {
                    if let featured {
                        featuredCard(featured)
                    }
                    if !others.isEmpty {
                        VStack(alignment: .leading, spacing: 12) {
                            SectionHeader(title: "所有相册")
                            ForEach(others) { album in
                                NavigationLink {
                                    TimelineView(album: album)
                                } label: {
                                    AlbumRow(album: album)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 32)
        }
        .background(Theme.paper)
        .toolbar(.hidden, for: .navigationBar)
        .refreshable { await load() }
        .task { await load() }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("DayTale")
                .font(.display(.largeTitle))
                .foregroundStyle(Theme.ink)
            Text("Every day has a story.")
                .font(.footnote)
                .foregroundStyle(Theme.muted)
        }
        .padding(.top, 8)
    }

    private func featuredCard(_ album: AlbumSummary) -> some View {
        NavigationLink {
            TimelineView(album: album)
        } label: {
            VStack(alignment: .leading, spacing: 12) {
                CoverImage(url: album.displayCoverUrl)
                    .frame(height: 300)

                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(album.title)
                            .font(.display(.title2))
                            .foregroundStyle(Theme.ink)
                        if let description = album.description, !description.isEmpty {
                            Text(description)
                                .font(.footnote)
                                .foregroundStyle(Theme.muted)
                                .lineLimit(2)
                        }
                    }
                    Spacer()
                    Text("\(album.momentCount) 个瞬间 · \(album.photoCount) 张")
                        .font(.caption2)
                        .foregroundStyle(Theme.muted)
                }
            }
        }
        .buttonStyle(.plain)
    }

    private func load() async {
        if albums.isEmpty { isLoading = true }
        errorMessage = nil
        do {
            async let list: APIEnvelope<[AlbumSummary]> = app.client.get("/api/albums")
            async let settings: APIEnvelope<SettingsPayload> = app.client.get("/api/settings")
            let (page, current) = try await (list, settings)
            albums = page.data
            featuredAlbumId = current.data.featuredAlbumId
            cachedAt = nil
            OfflineCache.save(
                FeaturedSnapshot(albums: page.data, featuredAlbumId: current.data.featuredAlbumId),
                for: "featured"
            )
        } catch {
            // Offline: show the last snapshot rather than an empty error screen.
            if albums.isEmpty,
               let (snapshot, savedAt) = OfflineCache.load(
                   FeaturedSnapshot.self,
                   for: "featured"
               ) {
                albums = snapshot.albums
                featuredAlbumId = snapshot.featuredAlbumId
                cachedAt = savedAt
            } else {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }
}

private struct FeaturedSnapshot: Codable {
    let albums: [AlbumSummary]
    let featuredAlbumId: String?
}

struct AlbumRow: View {
    let album: AlbumSummary

    var body: some View {
        HStack(spacing: 14) {
            CoverImage(url: album.displayCoverUrl)
                .frame(width: 64, height: 64)

            VStack(alignment: .leading, spacing: 3) {
                Text(album.title)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                Text("\(album.momentCount) 个瞬间 · \(album.photoCount) 张照片")
                    .font(.caption2)
                    .foregroundStyle(Theme.muted)
            }

            Spacer()

            Image(systemName: "chevron.right")
                .font(.caption)
                .foregroundStyle(Theme.muted)
        }
        .padding(10)
        .background(Theme.raised)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}
