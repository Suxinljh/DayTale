import SwiftUI

struct MomentView: View {
    let moment: MomentSummary

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    @State private var assets: [PhotoAsset] = []
    @State private var nextCursor: String?
    @State private var isLoading = true
    @State private var isLoadingMore = false
    @State private var errorMessage: String?
    @State private var viewer: ViewerSelection?
    @State private var isImporting = false
    @State private var isEditing = false
    /// Set after a successful edit so the header and title reflect the new values
    /// without waiting for the parent list to refetch.
    @State private var detail: MomentSummary?
    @State private var isConfirmingDelete = false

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
        .navigationTitle(shown.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button {
                        isEditing = true
                    } label: {
                        Label("编辑瞬间", systemImage: "pencil")
                    }
                    Button {
                        isImporting = true
                    } label: {
                        Label("添加照片", systemImage: "plus")
                    }
                    Divider()
                    Button(role: .destructive) {
                        isConfirmingDelete = true
                    } label: {
                        Label("删除瞬间", systemImage: "trash")
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                }
                .tint(Theme.accent)
            }
        }
        .sheet(isPresented: $isImporting) {
            ImportSheet(mode: .append(moment))
        }
        .confirmationDialog(
            "删除这个瞬间？",
            isPresented: $isConfirmingDelete,
            titleVisibility: .visible
        ) {
            Button("删除", role: .destructive) {
                Task { await deleteMoment() }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("瞬间和里面的 \(photoCount) 张照片会进入回收站，保留 7 天。")
        }
        .sheet(isPresented: $isEditing) {
            EditMomentSheet(moment: shown, assets: assets) { updated in
                detail = updated
            }
        }
        .onChange(of: app.libraryRevision) { _, _ in
            Task { await load(reset: true) }
        }
        .refreshable { await load(reset: true) }
        .task { if assets.isEmpty { await load(reset: true) } }
        .fullScreenCover(item: $viewer) { selection in
            PhotoViewerView(assets: assets, startIndex: selection.index) { asset in
                await delete(asset)
            }
        }
    }

    private var shown: MomentSummary { detail ?? moment }

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(Format.eventDate(shown.eventDate))
                .font(.caption)
                .monospacedDigit()
                .foregroundStyle(Theme.muted)
            Text(shown.title)
                .font(.display(.title))
                .foregroundStyle(Theme.ink)
            if let description = shown.description, !description.isEmpty {
                Text(description)
                    .font(.subheadline)
                    .foregroundStyle(Theme.muted)
            }
            Text("\(photoCount) 张照片")
                .font(.caption2)
                .foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 18)
        .padding(.top, 10)
    }

    /// The summary is a snapshot from the list; once every page is in, the
    /// loaded rows are the truth (a photo may have been added since).
    private var photoCount: Int {
        if nextCursor == nil, !assets.isEmpty { return assets.count }
        return max(moment.photoCount, assets.count)
    }

    private func deleteMoment() async {
        do {
            let _: APIEnvelope<DeletedRef> = try await app.client.delete(
                "/api/moments/\(shown.id)"
            )
            ImagePipeline.shared.invalidateMoment(shown.id)
            app.notifyLibraryChanged()
            dismiss()
        } catch {
            errorMessage = (error as? LocalizedError)?.errorDescription
                ?? error.localizedDescription
        }
    }

    private func delete(_ asset: PhotoAsset) async -> Bool {
        do {
            let _: APIEnvelope<DeletedRef> = try await app.client.delete(
                "/api/assets/\(asset.id)"
            )
            assets.removeAll { $0.id == asset.id }
            ImagePipeline.shared.invalidateAsset(asset.id)
            app.notifyLibraryChanged()
            return true
        } catch {
            return false
        }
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

private struct DeletedRef: Decodable {
    let id: String
    let deleted: Bool
}

private struct ViewerSelection: Identifiable {
    let id = UUID()
    let index: Int
}
