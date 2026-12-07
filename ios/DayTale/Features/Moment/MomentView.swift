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
    /// Live position of the film, so a flick's travel can be capped.
    @State private var filmBook = FilmScrollBook()
    /// A finger (or the settle after it) owns the position while true; the
    /// page's own re-park waits rather than pulling the film out from under it.
    @State private var isStripScrolling = false

    private var layout: String { layoutOverride ?? app.photoLayout }

    private var isCompact: Bool { verticalSizeClass == .compact }

    private func focusScale(_ id: String) -> CGFloat {
        guard isCompact else { return 1 }
        return (stripFocusId ?? assets.first?.id) == id ? 1 : 0.88
    }

    private func focusOpacity(_ id: String) -> CGFloat {
        guard isCompact else { return 1 }
        return (stripFocusId ?? assets.first?.id) == id ? 1 : 0.55
    }

    /// The width a frame may use: the whole viewport in landscape, 70% of it in
    /// portrait so the neighbours keep a slice each. Layout and the analytic
    /// snap centres have to share this budget or they would aim at widths the
    /// frames were never drawn at.
    private func frameBudget(_ viewport: CGFloat) -> CGFloat {
        isCompact ? viewport : (viewport * 0.7).rounded()
    }

    /// True photo widths in scroll order: the snap centres frames from these
    /// (same rule as the featured strip), so layout and snap agree.
    private func filmWidths(_ viewport: CGFloat) -> [CGFloat] {
        let budget = frameBudget(viewport)
        return assets.map { stripFrameSize(for: $0, maxWidth: budget).width }
    }

    private func ensureStripFocus() {
        if stripFocusId == nil { stripFocusId = assets.first?.id }
    }

    /// Rotation keeps the old scroll offset while frames resize; re-assigning
    /// the id parks the focused frame under the centre anchor again.
    private func recenterStrip() {
        let target = stripFocusId ?? assets.first?.id
        stripFocusId = nil
        Task { @MainActor in stripFocusId = target }
    }

    /// The two readings of a moment are one gesture apart: spreading the grid
    /// opens the film, closing the film puts the grid back. Only the release
    /// decides, and the thresholds sit well off 1.0 — two fingers that merely
    /// steady themselves on the page must not flip it.
    private var layoutPinch: some Gesture {
        MagnificationGesture()
            .onEnded { scale in
                guard !assets.isEmpty,
                      let next = MomentLayoutPinch.resolve(layout: layout, scale: scale)
                else { return }
                layoutOverride = next
                // Entering the film with no focus would leave it parked at the
                // leading edge; claim the first frame like the initial load does.
                if next == "timeline" { ensureStripFocus() }
            }
    }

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
                        strip(width: viewport.size.width - 4)
                        // Landscape reads title → film → description, so the
                        // blurb moves below the strip instead of above it.
                        if isCompact, let description = shown.description, !description.isEmpty {
                            Text(description)
                                .font(.subheadline)
                                .foregroundStyle(Theme.muted)
                                .multilineTextAlignment(.center)
                                .frame(maxWidth: .infinity)
                                .padding(.horizontal, 18)
                        }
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
            // Simultaneous so the page keeps scrolling under the fingers: a
            // pinch is two touches, which the scroll view never claims.
            .simultaneousGesture(layoutPinch)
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
        // Same rule as the featured strip: claim the first frame so the centre
        // anchor parks it mid-viewport instead of leaving it at the edge.
        .onChange(of: assets.first?.id, initial: true) { _, _ in
            ensureStripFocus()
        }
        .onChange(of: isCompact) { _, _ in
            recenterStrip()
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
            if let description = shown.description, !description.isEmpty,
               !(isCompact && layout == "timeline") {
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
    /// dead-centre, neighbours peeking in on both sides, snapped frame by frame
    /// on each frame's own centre. The width comes from the page, not from a
    /// nested geometry reader: inside this vertical scroll view a horizontal
    /// one reports zero width and draws nothing.
    private func strip(width pageWidth: CGFloat) -> some View {
        let viewport = pageWidth
        let widths = filmWidths(viewport)
        let gap = MomentStrip.gap
        // Same two rules as the featured strip: each frame keeps its own ratio,
        // and the end pads are half of whatever the end frame does not cover so
        // it can still put its own centre on the middle. One shared function, so
        // the two films cannot drift apart.
        let pads = filmPads(viewport: viewport, widths: widths, gap: gap)
        let signature = "\(Int(viewport))|" + widths.map { "\(Int($0))" }.joined(separator: "/")
        return ScrollViewReader { reader in
        ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(spacing: gap) {
                // Clear pads, sized to the end frames, so the first and last
                // covers can reach the middle whatever their width: a snap rule
                // that only aligns leading edges would park a narrow cover left
                // of centre by half the difference.
                Color.clear.frame(width: pads.lead, height: stripHeight)

                ForEach(Array(assets.enumerated()), id: \.element.id) { index, asset in
                    Button {
                        viewer = ViewerSelection(index: index)
                    } label: {
                        let size = stripFrameSize(for: asset, maxWidth: frameBudget(viewport))
                        Color.clear
                            .frame(width: size.width, height: size.height)
                            .overlay { thumbnail(asset) }
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                        // Same depth curve as the featured film — both strips
                        // share `strip-metrics.ts` on web, so they share this
                        // falloff here too.
                        let size = stripFrameSize(for: asset, maxWidth: frameBudget(viewport))
                        let fall = MomentStrip.falloff(distance: abs(phase.value) * viewport / 2)
                        let pull = (1 - fall.scale) * size.width / 2
                        return content
                            .scaleEffect(fall.scale)
                            .offset(x: phase.value < 0 ? pull : -pull)
                            .opacity(fall.opacity)
                    }
                    // Landscape: one focus follows the snapped id, the same rule
                    // as the featured strip (wide viewport, several frames fully
                    // visible at once).
                    .scaleEffect(focusScale(asset.id))
                    .opacity(focusOpacity(asset.id))
                    .animation(.easeOut(duration: 0.2), value: stripFocusId)
                    .onAppear { loadMoreIfNeeded(asset) }
                }

                Color.clear.frame(width: pads.trail, height: stripHeight)
            }
            .scrollTargetLayout()
        }
        // Focus comes from the frames and the offset, not from a scroll-position
        // binding: one writer, so the film cannot be scrolled by its own report.
        .onScrollGeometryChange(for: CGFloat.self) { $0.contentOffset.x } action: { _, x in
            reportStripFocus(offset: x, viewport: viewport)
        }
        // One rule in both orientations: the frame's own centre lands on the
        // viewport's centre, whatever the cover's width.
        .scrollTargetBehavior(
            CenteredFilmSnap(
                centers: filmCenters(widths: widths, lead: pads.lead + gap, gap: gap),
                widths: widths,
                viewport: viewport,
                book: filmBook
            )
        )
        // `scrollPosition` only re-parks when the focused id changes. Moment
        // covers settle after the first layout, so a park computed from the
        // placeholder ratios would stay off centre; the signature moves with the
        // geometry and each move re-parks on the frame's own centre.
        .task(id: signature) {
            guard !isStripScrolling,
                  let target = stripFocusId ?? assets.first?.id else { return }
            await Task.yield()
            reader.scrollTo(target, anchor: .center)
        }
        .onScrollPhaseChange { _, phase in
            let scrolling = phase != .idle
            guard scrolling != isStripScrolling else { return }
            isStripScrolling = scrolling
        }
        // Same rule as the featured film, enforced at rest: a frame whose cover
        // ratio lands after the first park would otherwise stay off centre.
        .modifier(
            FilmRestCentre(
                proxy: reader,
                target: { stripFocusId ?? assets.first?.id },
                isEnabled: true
            )
        )
        }
        .frame(height: stripHeight)
    }

    private var stripHeight: CGFloat {
        // Same landscape treatment as the featured strip: compact film, and
        // the long side keeps the metric stable across rotation.
        if verticalSizeClass == .compact { return 210 }
        let screen = UIScreen.main.bounds.size
        return min(max(max(screen.width, screen.height) * 0.3, 180), 300)
    }

    /// The photo under the strip's centre. Its frames are the assets in order,
    /// so the offset alone identifies the focused one.
    private func reportStripFocus(offset: CGFloat, viewport: CGFloat) {
        guard viewport > 0, !assets.isEmpty else { return }
        let widths = filmWidths(viewport)
        let pads = filmPads(viewport: viewport, widths: widths, gap: MomentStrip.gap)
        let centers = filmCenters(widths: widths, lead: pads.lead + MomentStrip.gap, gap: MomentStrip.gap)
        let middle = offset + viewport / 2
        guard let index = centers.enumerated()
            .min(by: { abs($0.element - middle) < abs($1.element - middle) })?
            .offset,
            assets.indices.contains(index) else { return }
        let id = assets[index].id
        guard stripFocusId != id else { return }
        stripFocusId = id
    }

    /// Frames keep their own ratio but never outgrow the row or the viewport:
    /// landscape fills the width, portrait fills the height, and either way the
    /// next frame stays partly visible.
    private func stripFrameSize(for asset: PhotoAsset, maxWidth: CGFloat) -> CGSize {
        filmFrameSize(ratio: aspectRatio(of: asset), height: stripHeight, maxWidth: maxWidth)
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
