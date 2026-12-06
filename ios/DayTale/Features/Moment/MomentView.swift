import SwiftUI

struct MomentView: View {
    let moment: MomentSummary

    @Environment(AppModel.self) private var app

    @State private var assets: [PhotoAsset] = []
    @State private var nextCursor: String?
    @State private var isLoading = true
    @State private var isLoadingMore = false
    @State private var errorMessage: String?
    @State private var viewer: ViewerSelection?

    private let columns = Array(
        repeating: GridItem(.flexible(), spacing: 2),
        count: 3
    )

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                header

                if isLoading {
                    ProgressView()
                        .tint(Theme.muted)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 60)
                } else if let errorMessage {
                    ErrorStateView(message: errorMessage) {
                        Task { await load(reset: true) }
                    }
                } else if assets.isEmpty {
                    EmptyStateView(title: "还没有照片", message: "这个瞬间里还没有照片。")
                } else {
                    LazyVGrid(columns: columns, spacing: 2) {
                        ForEach(Array(assets.enumerated()), id: \.element.id) { index, asset in
                            Button {
                                viewer = ViewerSelection(index: index)
                            } label: {
                                Color.clear
                                    .aspectRatio(1, contentMode: .fit)
                                    .overlay {
                                        RemoteImage(url: URL(string: asset.thumbnailUrl ?? ""))
                                    }
                                    .clipShape(RoundedRectangle(cornerRadius: 3, style: .continuous))
                            }
                            .buttonStyle(.plain)
                            .onAppear {
                                if asset.id == assets.last?.id, let nextCursor {
                                    Task { await loadMore(cursor: nextCursor) }
                                }
                            }
                        }
                    }

                    if isLoadingMore {
                        ProgressView()
                            .tint(Theme.muted)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                    }
                }
            }
            .padding(.horizontal, 2)
            .padding(.bottom, 32)
        }
        .background(Theme.paper)
        .navigationTitle(moment.title)
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load(reset: true) }
        .task { if assets.isEmpty { await load(reset: true) } }
        .fullScreenCover(item: $viewer) { selection in
            PhotoViewerView(assets: assets, startIndex: selection.index)
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(Format.eventDate(moment.eventDate))
                .font(.caption)
                .monospacedDigit()
                .foregroundStyle(Theme.muted)
            Text(moment.title)
                .font(.display(.title))
                .foregroundStyle(Theme.ink)
            if let description = moment.description, !description.isEmpty {
                Text(description)
                    .font(.subheadline)
                    .foregroundStyle(Theme.muted)
            }
            Text("\(moment.photoCount) 张照片")
                .font(.caption2)
                .foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 18)
        .padding(.top, 10)
    }

    private func load(reset: Bool) async {
        if reset { isLoading = assets.isEmpty }
        errorMessage = nil
        do {
            let page: APIEnvelope<[PhotoAsset]> = try await app.client.get(
                "/api/moments/\(moment.id)/assets",
                query: [URLQueryItem(name: "limit", value: "60")]
            )
            if reset {
                assets = page.data
            } else {
                assets.append(contentsOf: page.data)
            }
            nextCursor = page.meta?.nextCursor
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }

    private func loadMore(cursor: String) async {
        guard !isLoadingMore else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let page: APIEnvelope<[PhotoAsset]> = try await app.client.get(
                "/api/moments/\(moment.id)/assets",
                query: [
                    URLQueryItem(name: "limit", value: "60"),
                    URLQueryItem(name: "cursor", value: cursor),
                ]
            )
            assets.append(contentsOf: page.data)
            nextCursor = page.meta?.nextCursor
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

private struct ViewerSelection: Identifiable {
    let id = UUID()
    let index: Int
}
