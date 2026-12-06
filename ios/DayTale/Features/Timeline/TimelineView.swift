import SwiftUI

struct TimelineView: View {
    let album: AlbumSummary

    @Environment(AppModel.self) private var app

    @State private var moments: [MomentSummary] = []
    @State private var nextCursor: String?
    @State private var isLoading = true
    @State private var isLoadingMore = false
    @State private var errorMessage: String?
    @State private var isImporting = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.cardGap) {
                albumHeader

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
                    LazyVStack(alignment: .leading, spacing: Theme.cardGap) {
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
        .navigationTitle(album.title)
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load(reset: true) }
        .task { if moments.isEmpty { await load(reset: true) } }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    isImporting = true
                } label: {
                    Image(systemName: "plus")
                        .foregroundStyle(Theme.ink)
                }
            }
        }
        .sheet(isPresented: $isImporting) {
            ImportSheet(mode: .newMoment(album))
                .environment(app)
        }
        .onChange(of: app.libraryRevision) { _, _ in
            Task { await load(reset: true) }
        }
    }

    private var albumHeader: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(album.title)
                .font(.display(.largeTitle))
                .foregroundStyle(Theme.ink)
            if let description = album.description, !description.isEmpty {
                Text(description)
                    .font(.subheadline)
                    .foregroundStyle(Theme.muted)
            }
            Text("\(album.momentCount) 个瞬间 · \(album.photoCount) 张照片")
                .font(.caption)
                .foregroundStyle(Theme.muted)
        }
        .padding(.top, 6)
    }

    private func load(reset: Bool) async {
        if reset { isLoading = moments.isEmpty }
        errorMessage = nil
        do {
            let page: APIEnvelope<[MomentSummary]> = try await app.client.get(
                "/api/albums/\(album.id)/moments",
                query: [URLQueryItem(name: "limit", value: "30")]
            )
            if reset {
                moments = page.data
            } else {
                moments.append(contentsOf: page.data)
            }
            nextCursor = page.meta?.nextCursor
        } catch {
            if (error as? APIError)?.isCancellation != true {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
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

struct MomentCard: View {
    let moment: MomentSummary

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            CoverImage(url: moment.displayCoverUrl)
                .frame(height: 220)

            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(Format.eventDate(moment.eventDate))
                    .font(.caption)
                    .monospacedDigit()
                    .foregroundStyle(Theme.muted)

                Text(moment.title)
                    .font(.display(.title3))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)

                Spacer()

                Text("\(moment.photoCount) 张")
                    .font(.caption2)
                    .foregroundStyle(Theme.muted)
            }
        }
    }
}
