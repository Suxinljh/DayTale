import SwiftUI

struct MomentView: View {
    let moment: MomentSummary

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @Environment(\.verticalSizeClass) private var verticalSizeClass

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
    /// Per-visit override; the account default stays in `AppModel` (PRD §7.2).
    @State private var layoutOverride: String?
    /// How far the page has been pulled up, for the title hand-off to the bar.
    @State private var scrollOffset: CGFloat = 0
    /// The strip's centred frame, same anchoring as the featured page.
    @State private var stripFocusId: String?

    private var layout: String { layoutOverride ?? app.photoLayout }

    var body: some View {
        GeometryReader { viewport in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    header

                    if isLoading {
                        ProgressView()
                            .tint(Theme.muted)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 60)
                    } else if let errorMessage, assets.isEmpty {
                        ErrorStateView(message: errorMessage) {
                            Task { await load(reset: true) }
                        }
                    } else if assets.isEmpty {
                        EmptyStateView(title: "还没有照片", message: "这个瞬间里还没有照片。")
                    } else if layout == "timeline" {
                        // The film sits mid-page like the featured strip: the
                        // spacers split whatever height the header leaves over.
                        Spacer(minLength: 0)
                        strip
                        Spacer(minLength: 0)
                    } else {
                        masonry

                        if isLoadingMore {
                            ProgressView()
                                .tint(Theme.muted)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                        }
                    }
                }
                .padding(.horizontal, 2)
                .padding(.bottom, layout == "timeline" ? 0 : 32)
                // Timeline mode fills the viewport so the spacers can centre;
                // the grid keeps its natural, scrollable height.
                .frame(
                    minHeight: layout == "timeline" ? viewport.size.height : nil,
                    alignment: .top
                )
            }
        }
        .sensoryFeedback(.selection, trigger: layout)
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
        // A moment is its own place: the tab bar would only cover photos.
        .toolbar(.hidden, for: .tabBar)
        .toolbar {
            ToolbarItem(placement: .principal) {
                Text(shown.title)
                    .font(.headline)
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                    .opacity(titleCollapsed)
                    .allowsHitTesting(false)
            }
            ToolbarItem(placement: .topBarTrailing) {
                // One tap flips the layout; the icon names the one on screen.
                Button {
                    layoutOverride = layout == "grid" ? "timeline" : "grid"
                } label: {
                    Image(systemName: layout == "grid" ? "square.grid.2x2" : "calendar.day.timeline.left")
                        // The timeline glyph is horizontal by design; stood up on
                        // end it reads as the vertical filmstrip this page shows.
                        .rotationEffect(.degrees(layout == "grid" ? 0 : 90))
                }
                .tint(Theme.accent)
                .accessibilityLabel(layout == "grid" ? "切换到时间线" : "切换到宫格")
            }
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
                    Image(systemName: "ellipsis")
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

    /// 0 while the page title is still on show, 1 once it has slid under the bar.
    private var titleCollapsed: CGFloat {
        min(max(scrollOffset / 36, 0), 1)
    }

    private var header: some View {
        // Centred like the featured page's heading: title first, then the
        // date · count line under it.
        VStack(alignment: .center, spacing: 6) {
            Text(shown.title)
                .font(.display(.title))
                .foregroundStyle(Theme.ink)
                .multilineTextAlignment(.center)
                // Crossfades into the bar's copy instead of repeating it.
                .opacity(1 - titleCollapsed)
            HStack(spacing: 6) {
                Text(Format.eventDate(shown.eventDate))
                    .font(.caption)
                    .monospacedDigit()
                    .foregroundStyle(Theme.muted)
                Text("·")
                    .font(.caption)
                    .foregroundStyle(Theme.muted)
                Text("\(photoCount) 张照片")
                    .font(.caption)
                    .foregroundStyle(Theme.muted)
            }
            if let description = shown.description, !description.isEmpty {
                Text(description)
                    .font(.subheadline)
                    .foregroundStyle(Theme.muted)
                    .multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity, alignment: .center)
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

    /// Masonry grid, the Web gallery's default (`PhotoMasonry`): two columns of
    /// natural-ratio tiles, so a portrait and a landscape photo stay honest.
    private var masonry: some View {
        HStack(alignment: .top, spacing: 2) {
            ForEach(0..<2, id: \.self) { column in
                LazyVStack(spacing: 2) {
                    ForEach(columnAssets(column)) { asset in
                        Button {
                            if let index = assets.firstIndex(of: asset) {
                                viewer = ViewerSelection(index: index)
                            }
                        } label: {
                            Color.clear
                                .aspectRatio(aspectRatio(of: asset), contentMode: .fit)
                                .overlay { thumbnail(asset) }
                                .clipShape(
                                    RoundedRectangle(cornerRadius: 3, style: .continuous)
                                )
                        }
                        .buttonStyle(.plain)
                        .onAppear { loadMoreIfNeeded(asset) }
                    }
                }
                .frame(maxWidth: .infinity)
            }
        }
    }

    /// Filmstrip, same metrics as the featured page's `MomentStrip`: one frame
    /// dead-centre at ~70% of the width, neighbours peeking in on both sides,
    /// snapped frame by frame. The geometry reader pins the viewport to the
    /// page width — a horizontal scroll view nested in a vertical one otherwise
    /// sizes itself to its first frame.
    private var strip: some View {
        GeometryReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(spacing: 4) {
                    ForEach(Array(assets.enumerated()), id: \.element.id) { index, asset in
                        Button {
                            viewer = ViewerSelection(index: index)
                        } label: {
                            let size = stripFrameSize(
                                for: asset,
                                maxWidth: (proxy.size.width * 0.7).rounded()
                            )
                            Color.clear
                                .frame(width: size.width, height: size.height)
                                .overlay { thumbnail(asset) }
                                .clipShape(
                                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                                )
                        }
                        .buttonStyle(.plain)
                        .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                            content
                                .scaleEffect(phase.isIdentity ? 1 : 0.88)
                                .opacity(phase.isIdentity ? 1 : 0.55)
                        }
                        .onAppear { loadMoreIfNeeded(asset) }
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.viewAligned)
            .scrollPosition(id: $stripFocusId, anchor: .center)
            // Half of the leftover width per side, so even the first and last
            // frame sit dead-centre with room for a neighbour on both sides.
            .contentMargins(.horizontal, (proxy.size.width * 0.15).rounded(), for: .scrollContent)
        }
        .frame(height: stripHeight)
    }

    private var stripHeight: CGFloat {
        // Same landscape treatment as the featured strip: compact film, and
        // the long side keeps the metric stable across rotation.
        if verticalSizeClass == .compact { return 160 }
        let screen = UIScreen.main.bounds.size
        return min(max(max(screen.width, screen.height) * 0.3, 180), 300)
    }

    /// Frames keep their own ratio but never outgrow the row or the viewport:
    /// landscape fills the width, portrait fills the height, and either way the
    /// next frame stays partly visible.
    private func stripFrameSize(for asset: PhotoAsset, maxWidth: CGFloat) -> CGSize {
        let ratio = max(aspectRatio(of: asset), 0.4)
        if ratio >= 1 {
            let width = min(stripHeight * ratio, maxWidth)
            return CGSize(width: width, height: width / ratio)
        }
        return CGSize(width: stripHeight * ratio, height: stripHeight)
    }

    private func columnAssets(_ column: Int) -> [PhotoAsset] {
        assets.enumerated()
            .filter { $0.offset % 2 == column }
            .map(\.element)
    }

    private func aspectRatio(of asset: PhotoAsset) -> CGFloat {
        guard let width = asset.width, let height = asset.height, width > 0, height > 0 else {
            return 1
        }
        return CGFloat(width) / CGFloat(height)
    }

    private func thumbnail(_ asset: PhotoAsset) -> some View {
        RemoteImage(
            url: AccessURLStore.shared.url(
                assetId: asset.id,
                variant: .thumbnail,
                fallback: asset.thumbnailUrl
            ),
            assetId: asset.id
        )
    }

    private func loadMoreIfNeeded(_ asset: PhotoAsset) {
        guard asset.id == assets.last?.id, let nextCursor else { return }
        Task { await loadMore(cursor: nextCursor) }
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
            // One request signs the whole page; anything already valid is kept
            // (PRD §8.1).
            Task { await AccessURLStore.shared.warm(page.data.map(\.id), variant: .thumbnail) }
        } catch {
            // Pull-to-refresh cancels the request it replaces; that is not a
            // network failure and must not blank the page.
            if (error as? APIError)?.isCancellation != true {
                errorMessage = error.localizedDescription
            }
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
            Task { await AccessURLStore.shared.warm(page.data.map(\.id), variant: .thumbnail) }
        } catch {
            if (error as? APIError)?.isCancellation != true {
                errorMessage = error.localizedDescription
            }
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
