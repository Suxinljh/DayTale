import SwiftUI

struct FeaturedView: View {
    @Environment(AppModel.self) private var app

    @State private var albums: [AlbumSummary] = []
    @State private var featuredAlbumId: String?
    @State private var moments: [MomentSummary] = []
    @State private var nextCursor: String?
    @State private var focusedId: String?
    @State private var openedMoment: MomentSummary?
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var cachedAt: Date?

    /// The album the page follows: the one marked featured in settings, else the
    /// most recently updated (the albums endpoint sorts by that).
    private var activeAlbum: AlbumSummary? {
        if let featuredAlbumId,
           let match = albums.first(where: { $0.id == featuredAlbumId }) {
            return match
        }
        return albums.first
    }

    private var focusedMoment: MomentSummary? {
        guard let focusedId else { return moments.first }
        return moments.first(where: { $0.id == focusedId }) ?? moments.first
    }

    var body: some View {
        // The stage is centred in the space under the wordmark, so a one-moment
        // album does not leave the strip clinging to the top.
        GeometryReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    header

                    if let cachedAt {
                        OfflineBanner(savedAt: cachedAt)
                            .padding(.horizontal, 20)
                            .padding(.top, 12)
                    }

                    Spacer(minLength: 24)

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
                    } else if let album = activeAlbum {
                        stage(album)
                    }

                    Spacer(minLength: 24)
                }
                .frame(minHeight: proxy.size.height - 24)
            }
            .background(Theme.paper)
        }
        .toolbar(.hidden, for: .navigationBar)
        .refreshable { await load() }
        .task { await load() }
        .onChange(of: app.libraryRevision) { _, _ in
            Task { await load() }
        }
        .navigationDestination(item: $openedMoment) { moment in
            MomentView(moment: moment)
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("DayTale")
                .font(.brand(34))
                .foregroundStyle(Theme.ink)
            Text("Every day has a story.")
                .font(.footnote)
                .foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 20)
        .padding(.top, 8)
    }

    /// The album opens as a filmstrip of its moments: the heading tracks the
    /// card under the centre of the strip, which is the one the page is "on".
    private func stage(_ album: AlbumSummary) -> some View {
        VStack(spacing: 18) {
            VStack(spacing: 8) {
                NavigationLink {
                    TimelineView(album: album)
                } label: {
                    HStack(spacing: 4) {
                        Text(album.title)
                            .font(.caption)
                            .foregroundStyle(Theme.muted)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 9, weight: .semibold))
                            .foregroundStyle(Theme.muted)
                    }
                }
                .buttonStyle(.plain)

                Text(headline)
                    .font(.display(.title2))
                    .foregroundStyle(Theme.ink)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity)

                if let focusedMoment {
                    Text(
                        "\(Format.eventDate(focusedMoment.eventDate)) · \(focusedMoment.photoCount) 张照片"
                    )
                    .font(.caption2)
                    .monospacedDigit()
                    .foregroundStyle(Theme.muted)
                }
            }
            .padding(.horizontal, 20)

            if moments.isEmpty {
                EmptyStateView(
                    title: "还没有瞬间",
                    message: "在这本相册里添加第一个瞬间，它会出现在这里。"
                )
            } else {
                MomentStrip(
                    moments: moments,
                    focusedId: $focusedId,
                    onOpen: { openedMoment = $0 },
                    onReachEnd: {
                        if let nextCursor {
                            Task { await loadMore(cursor: nextCursor) }
                        }
                    }
                )
            }
        }
    }

    private var headline: String {
        guard !moments.isEmpty else { return "还没有瞬间。" }
        return focusedMoment?.title ?? ""
    }

    private func load() async {
        if albums.isEmpty { isLoading = true }
        errorMessage = nil
        do {
            async let list: APIEnvelope<[AlbumSummary]> = app.client.get(
                "/api/albums",
                query: [URLQueryItem(name: "limit", value: "50")]
            )
            async let settings: APIEnvelope<SettingsPayload> = app.client.get("/api/settings")
            let (page, current) = try await (list, settings)
            albums = page.data
            featuredAlbumId = current.data.featuredAlbumId
            cachedAt = nil
            if let album = activeAlbum {
                await loadMoments(albumId: album.id, reset: true)
            }
            OfflineCache.save(
                FeaturedSnapshot(
                    albums: page.data,
                    featuredAlbumId: current.data.featuredAlbumId,
                    moments: moments
                ),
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
                moments = snapshot.moments ?? []
                focusedId = moments.first?.id
                cachedAt = savedAt
            } else {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }

    private func loadMoments(albumId: String, reset: Bool) async {
        do {
            let page: APIEnvelope<[MomentSummary]> = try await app.client.get(
                "/api/albums/\(albumId)/moments",
                query: [URLQueryItem(name: "limit", value: "30")]
            )
            moments = reset ? page.data : moments + page.data
            nextCursor = page.meta?.nextCursor
            // A fresh page invalidates the old focus; the strip opens on the
            // newest moment of this album.
            if reset || focusedId == nil { focusedId = moments.first?.id }
        } catch {
            if (error as? APIError)?.isCancellation != true {
                errorMessage = error.localizedDescription
            }
        }
    }

    private func loadMore(cursor: String) async {
        guard let album = activeAlbum else { return }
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
            // A failed extra page keeps the strip as it is.
        }
    }
}

private struct FeaturedSnapshot: Codable {
    let albums: [AlbumSummary]
    let featuredAlbumId: String?
    /// Optional so snapshots written before the strip existed still decode.
    var moments: [MomentSummary]?
}

struct AlbumRow: View {
    let album: AlbumSummary

    var body: some View {
        HStack(spacing: 14) {
            CoverStack(urls: album.coverImages.map(AlbumSummary.url), cornerRadius: 12)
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
