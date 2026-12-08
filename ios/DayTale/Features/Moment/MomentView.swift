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
    /// Multi-select removal: the grid and the film share one selection, so the
    /// two readings of a moment edit it the same way.
    @State private var isSelecting = false
    @State private var selection: Set<String> = []
    @State private var isConfirmingRemoval = false
    @State private var isRemoving = false
    @State private var removalMessage: String?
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
    /// Where each tile sits in the scrolling content, so a pinch can name the
    /// photo under the fingers and start the hero from its own box.
    @State private var tileRects: [String: CGRect] = [:]
    /// The header's height, measured: the film is centred in what the header
    /// leaves over, and the hero has to land on exactly that centre.
    @State private var headerHeight: CGFloat = 0
    /// The blurred line's height, same reason (landscape only).
    @State private var blurbHeight: CGFloat = 0
    /// Where the film actually sat the last time it was on screen. Exact beats
    /// arithmetic whenever the film has been seen, which is every hand-back.
    @State private var stripRect: CGRect?
    /// The photo the fingers grabbed, and how far it has travelled from its tile
    /// to the film's frame: 0 in the grid, 1 once it is where the film puts it.
    @State private var pinchAssetId: String?
    @State private var pinchProgress: CGFloat = 0
    @State private var pinchFromGrid = true
    @State private var heroStart: CGRect = .zero
    @State private var heroEnd: CGRect = .zero
    /// Fades the hero out once the real layout has taken its place.
    @State private var heroOpacity: Double = 1
    /// True once the live pinch has leaned past this layout's threshold, so the
    /// page can tick once under the fingers instead of only at release.
    @State private var pinchArmed = false

    private var layout: String { layoutOverride ?? app.photoLayout }

    private var isCompact: Bool { verticalSizeClass == .compact }

    private func ensureStripFocus() {
        if stripFocusId == nil { stripFocusId = assets.first?.id }
    }

    /// The two readings of a moment are one gesture apart, and the gesture acts
    /// on the photo, not on the page: spreading the grid hands that one photo to
    /// the film, closing the film hands the focused photo back to its tile.
    ///
    /// Only the release decides — the thresholds stay well off 1.0 so two
    /// fingers that merely steady themselves cannot flip the page — but the
    /// photo travels under the fingers the whole way, so the switch never comes
    /// as a surprise and a change of mind springs home.
    private func pinched(in viewport: CGSize) -> some Gesture {
        MagnifyGesture()
            .onChanged { value in
                if pinchAssetId == nil { beginPinch(at: value.startAnchor, viewport: viewport) }
                pinchProgress = MomentPinchMorph.progress(layout: layout, scale: value.magnification)
                let armed = MomentLayoutPinch.resolve(layout: layout, scale: value.magnification) != nil
                if armed != pinchArmed { pinchArmed = armed }
            }
            .onEnded { value in
                endPinch(scale: value.magnification)
            }
    }

    /// The film frame this asset will occupy: the measured strip when there is
    /// one, otherwise the layout's own arithmetic.
    private func filmFrameRect(for asset: PhotoAsset, in viewport: CGSize) -> CGRect {
        let filmWidth = (viewport.width - 4) * (isCompact ? 1 : 0.7)
        let size = filmFrameSize(
            ratio: aspectRatio(of: asset),
            height: stripHeight,
            maxWidth: filmWidth.rounded()
        )
        if let strip = stripRect,
           abs(strip.width - (viewport.width - 4)) < 1,
           abs(strip.height - stripHeight) < 1 {
            return CGRect(
                x: strip.midX - size.width / 2,
                y: strip.midY - size.height / 2,
                width: size.width,
                height: size.height
            )
        }
        return MomentPinchMorph.filmRect(
            viewport: viewport,
            headerHeight: headerHeight,
            blurbHeight: isCompact && !(shown.description ?? "").isEmpty ? blurbHeight : 0,
            filmSize: size
        )
    }

    /// Name the photo, and the two boxes its box travels between.
    private func beginPinch(at anchor: UnitPoint, viewport: CGSize) {
        guard let asset = pinchedAsset(at: anchor, viewport: viewport) else { return }
        let film = filmFrameRect(for: asset, in: viewport)
        let tile = tileRect(for: asset, viewport: viewport)
        pinchFromGrid = layout == "grid"
        pinchAssetId = asset.id
        heroOpacity = 1
        heroStart = pinchFromGrid ? tile : film
        heroEnd = pinchFromGrid ? film : tile
    }

    /// The photo the fingers are on. In the grid that is whatever tile holds the
    /// pinch's anchor (nearest tile when it lands in a gutter); in the film it
    /// is the focused frame, whichever part of the strip was touched.
    private func pinchedAsset(at anchor: UnitPoint, viewport: CGSize) -> PhotoAsset? {
        if layout == "timeline" {
            return assets.first { $0.id == stripFocusId } ?? assets.first
        }
        guard !assets.isEmpty else { return nil }
        let point = CGPoint(x: anchor.x * viewport.width, y: anchor.y * viewport.height)
        let visible = assets.compactMap { asset -> (PhotoAsset, CGRect)? in
            guard let rect = tileRects[asset.id] else { return nil }
            return (asset, rect.offsetBy(dx: 0, dy: -scrollOffset))
        }
        if let hit = visible.first(where: { $0.1.contains(point) }) { return hit.0 }
        return visible.min {
            hypot($0.1.midX - point.x, $0.1.midY - point.y)
                < hypot($1.1.midX - point.x, $1.1.midY - point.y)
        }?.0 ?? assets.first
    }

    /// A tile's box on screen. Returning to a grid that has never been drawn (a
    /// page opened straight into the film) has no measurement to use, so the
    /// first cell of the left column — where that photo would be — stands in.
    private func tileRect(for asset: PhotoAsset, viewport: CGSize) -> CGRect {
        if let rect = tileRects[asset.id] {
            return rect.offsetBy(dx: 0, dy: -scrollOffset)
        }
        let width = (viewport.width - 4) / 2
        return CGRect(
            x: 2,
            y: headerHeight + 14,
            width: width,
            height: width / max(aspectRatio(of: asset), 0.4)
        )
    }

    private func endPinch(scale: CGFloat) {
        let next = assets.isEmpty ? nil : MomentLayoutPinch.resolve(layout: layout, scale: scale)
        pinchArmed = false
        guard let next else {
            withAnimation(pinchSettle) { pinchProgress = 0 }
            clearPinch(after: 0.5)
            return
        }
        // The photo is already where the film will put it, so the swap happens
        // under the hero and nothing visibly moves: the layout is replaced, then
        // the hero dissolves over its own landing spot.
        withAnimation(pinchSettle) {
            layoutOverride = next
            if next == "timeline", let id = pinchAssetId { stripFocusId = id }
        }
        withAnimation(.easeOut(duration: 0.18)) { heroOpacity = 0 }
        clearPinch(after: 0.22)
    }

    private func clearPinch(after delay: Double) {
        Task {
            try? await Task.sleep(for: .seconds(delay))
            pinchAssetId = nil
            pinchProgress = 0
            heroOpacity = 1
        }
    }

    /// The release's spring: enough overshoot to read as elastic, short enough
    /// that the page never looks like it is wobbling on its own.
    private var pinchSettle: Animation {
        UIAccessibility.isReduceMotionEnabled
            ? .linear(duration: 0)
            : .spring(response: 0.36, dampingFraction: 0.62)
    }

    /// The swap between readings: the outgoing one fades while the incoming one
    /// springs in from just under full size, so the pinch has somewhere to land
    /// rather than the page cutting to a new layout.
    private var layoutSwap: AnyTransition {
        .opacity.combined(with: .scale(scale: 0.94, anchor: .center))
    }

    /// The coordinate space the tiles report their boxes in: the scrolling
    /// content's own, so a tile's box stays right while the page scrolls.
    private static let contentSpace = "moment-content"

    /// The page's own space: origin at its top-left, unaffected by scrolling.
    private static let pageSpace = "moment-page"

    /// The source layout steps aside as the hero leaves it — quickly, since the
    /// hero itself is a pixel copy of the tile it came from.
    private var sourceOpacity: Double {
        pinchAssetId == nil ? 1 : Double(max(0, 1 - pinchProgress * 2.4))
    }

    /// The photo in flight, drawn over the page so it can leave its own layout
    /// without dragging a re-layout behind it.
    @ViewBuilder
    private func hero(in viewport: CGSize) -> some View {
        if let id = pinchAssetId, let asset = assets.first(where: { $0.id == id }) {
            let rect = MomentPinchMorph.rect(from: heroStart, to: heroEnd, progress: pinchProgress)
            let progress = min(max(pinchProgress, 0), 1)
            ZStack(alignment: .topLeading) {
                // The rest of the page recedes behind the photo rather than
                // zooming with it.
                Color.black.opacity(0.55 * progress)
                thumbnail(asset)
                    .frame(width: rect.width, height: rect.height)
                    .clipShape(
                        RoundedRectangle(
                            cornerRadius: 3 + 9 * progress,
                            style: .continuous
                        )
                    )
                    .position(x: rect.midX, y: rect.midY)
            }
            .frame(width: viewport.width, height: viewport.height, alignment: .topLeading)
            .opacity(heroOpacity)
            .allowsHitTesting(false)
        }
    }

    var body: some View {
        GeometryReader { viewport in
            ZStack(alignment: .topLeading) {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        header
                            .background {
                                GeometryReader { proxy in
                                    Color.clear
                                        .onChange(of: proxy.size.height, initial: true) { _, height in
                                            headerHeight = height
                                        }
                                }
                            }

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
                                // Handing the photo back to the grid takes the
                                // film away as the hero leaves it.
                                .opacity(pinchFromGrid ? 1 : sourceOpacity)
                                // Exact home for the hero: the formula is only
                                // needed the first time the film is summoned.
                                .background {
                                    GeometryReader { proxy in
                                        Color.clear
                                            .onChange(
                                                of: proxy.frame(in: .named(Self.pageSpace)),
                                                initial: true
                                            ) { _, rect in stripRect = rect }
                                    }
                                }
                                .transition(layoutSwap)
                            // Landscape reads title → film → description, so the
                            // blurb moves below the strip instead of above it.
                            if isCompact, let description = shown.description,
                               !description.isEmpty {
                                Text(description)
                                    .font(.subheadline)
                                    .foregroundStyle(Theme.muted)
                                    .multilineTextAlignment(.center)
                                    .frame(maxWidth: .infinity)
                                    .padding(.horizontal, 18)
                                    .background {
                                        GeometryReader { proxy in
                                            Color.clear
                                                .onChange(of: proxy.size.height, initial: true) {
                                                    _, height in blurbHeight = height
                                                }
                                        }
                                    }
                            }
                            Spacer(minLength: 0)
                        } else {
                            masonry
                                // The tile the hero flew out of is a copy: it
                                // steps aside so the page never shows the photo
                                // twice. Its neighbours stay as context, dimmed
                                // by the hero's scrim.
                                .transition(layoutSwap)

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
                    // Tiles report where they sit so a pinch can name the photo
                    // under the fingers; the space is the content's own, so the
                    // boxes stay valid when the page is scrolled.
                    .coordinateSpace(name: Self.contentSpace)
                    .onPreferenceChange(TileRectKey.self) { rects in
                        tileRects = rects
                    }
                }
                // Simultaneous so the page keeps scrolling under the fingers: a
                // pinch is two touches, which the scroll view never claims.
                .simultaneousGesture(pinched(in: viewport.size))

                hero(in: viewport.size)
            }
            // The hero measures and lands in the page's own space, so the strip
            // can hand it a box that means the same thing in both layouts.
            .coordinateSpace(name: Self.pageSpace)
        }
        .sensoryFeedback(.selection, trigger: layout)
        // One light tick as the lean passes the point of no return, so the
        // fingers learn where the switch lives instead of finding out on lift.
        .sensoryFeedback(trigger: pinchArmed) { _, armed in
            armed ? .impact(weight: .light) : nil
        }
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
            ToolbarItemGroup(placement: .topBarTrailing) {
                if isSelecting {
                    Button("取消") { endSelection() }
                        .tint(Theme.muted)
                    Button(isRemoving ? "移除中…" : "移除\(selection.isEmpty ? "" : " \(selection.count)")") {
                        isConfirmingRemoval = true
                    }
                    .tint(Theme.danger)
                    .disabled(selection.isEmpty || isRemoving)
                } else {
                    // One tap flips the layout; the icon names the one on screen.
                    Button {
                        // Same spring as the pinch, so the two ways in feel like one
                        // gesture rather than two.
                        withAnimation(pinchSettle) {
                            layoutOverride = layout == "grid" ? "timeline" : "grid"
                        }
                        if layout == "timeline" { ensureStripFocus() }
                    } label: {
                        Image(systemName: layout == "grid" ? "square.grid.2x2" : "calendar.day.timeline.left")
                            // The timeline glyph is horizontal by design; stood up on
                            // end it reads as the vertical filmstrip this page shows.
                            .rotationEffect(.degrees(layout == "grid" ? 0 : 90))
                    }
                    .tint(Theme.accent)
                    .accessibilityLabel(layout == "grid" ? "切换到时间线" : "切换到宫格")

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
                        Button {
                            beginSelection()
                        } label: {
                            Label("多选移除", systemImage: "checkmark.circle")
                        }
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
        }
        .sheet(isPresented: $isImporting) {
            ImportSheet(mode: .append(moment))
        }
        // Centred, not anchored: iOS 26 renders a confirmation dialog as a
        // tooltip hanging off the button, which reads as a hint rather than a
        // decision. Destructive choices belong in the middle of the page.
        .alert("删除这个瞬间？", isPresented: $isConfirmingDelete) {
            Button("删除", role: .destructive) {
                Task { await deleteMoment() }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("瞬间和里面的 \(photoCount) 张照片会进入回收站，保留 7 天。")
        }
        .alert("移除这 \(selection.count) 张照片？", isPresented: $isConfirmingRemoval) {
            Button("移除", role: .destructive) {
                Task { await removeSelected() }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("照片会从瞬间里移出并进入回收站，保留 7 天。")
        }
        .alert("没有全部移除", isPresented: Binding(
            get: { removalMessage != nil },
            set: { if !$0 { removalMessage = nil } }
        )) {
            Button("好", role: .cancel) { removalMessage = nil }
        } message: {
            Text(removalMessage ?? "")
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
                            if isSelecting {
                                toggle(asset)
                            } else if let index = assets.firstIndex(of: asset) {
                                viewer = ViewerSelection(index: index)
                            }
                        } label: {
                            Color.clear
                                .aspectRatio(aspectRatio(of: asset), contentMode: .fit)
                                .overlay { thumbnail(asset) }
                                .overlay { selectionMark(for: asset) }
                                .clipShape(
                                    RoundedRectangle(cornerRadius: 3, style: .continuous)
                                )
                        }
                        .buttonStyle(.plain)
                        .onAppear { loadMoreIfNeeded(asset) }
                        // The hero is a copy of this tile: it must not be
                        // underneath it, or the photo would be in two places.
                        .opacity(pinchAssetId == asset.id && pinchFromGrid ? 0 : 1)
                        .background {
                            GeometryReader { proxy in
                                Color.clear.preference(
                                    key: TileRectKey.self,
                                    value: [asset.id: proxy.frame(in: .named(Self.contentSpace))]
                                )
                            }
                        }
                    }
                }
                .frame(maxWidth: .infinity)
            }
        }
    }

    /// Filmstrip, same metrics as the featured page's `MomentStrip`: one frame
    /// dead-centre, neighbours shrinking away on both sides, one frame per
    /// flick on each frame's own centre.
    ///
    /// The scrolling is UIKit's (`FilmReel`): SwiftUI can only re-aim a landing
    /// after the system has already coasted, which is the looseness that could
    /// not be tuned away. Everything the film needs to know — a frame's size,
    /// the end pads, the start/landing direction — still comes from the same
    /// analytic functions the featured strip uses, so the two cannot drift.
    private func strip(width pageWidth: CGFloat) -> some View {
        FilmReel(
            items: assets,
            ratios: assets.map(aspectRatio(of:)),
            widthFraction: isCompact ? 1 : 0.7,
            height: stripHeight,
            gap: MomentStrip.gap,
            focus: $stripFocusId
        ) { asset in
            Button {
                if isSelecting {
                    toggle(asset)
                } else if let index = assets.firstIndex(of: asset) {
                    viewer = ViewerSelection(index: index)
                }
            } label: {
                Color.clear
                    .overlay { thumbnail(asset) }
                    .overlay { selectionMark(for: asset) }
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
            .buttonStyle(.plain)
            .onAppear { loadMoreIfNeeded(asset) }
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

    // MARK: - Selection

    private func beginSelection() {
        withAnimation(.easeInOut(duration: 0.18)) {
            isSelecting = true
            selection.removeAll()
        }
    }

    private func endSelection() {
        withAnimation(.easeInOut(duration: 0.18)) {
            isSelecting = false
            selection.removeAll()
        }
    }

    private func toggle(_ asset: PhotoAsset) {
        if selection.contains(asset.id) {
            selection.remove(asset.id)
        } else {
            selection.insert(asset.id)
        }
    }

    /// A checkmark on the tile, plus a dim while unselected so the marked set
    /// stays readable against a wall of photos.
    @ViewBuilder
    private func selectionMark(for asset: PhotoAsset) -> some View {
        if isSelecting {
            PhotoSelectionMark(picked: selection.contains(asset.id))
        }
    }

    private func removeSelected() async {
        guard !selection.isEmpty, !isRemoving else { return }
        isRemoving = true
        defer { isRemoving = false }

        var failed = 0
        for id in selection {
            do {
                let _: APIEnvelope<DeletedRef> = try await app.client.delete("/api/assets/\(id)")
                assets.removeAll { $0.id == id }
                ImagePipeline.shared.invalidateAsset(id)
            } catch {
                failed += 1
            }
        }
        app.notifyLibraryChanged()
        if failed > 0 {
            removalMessage = "有 \(failed) 张没有移除成功，请稍后再试。"
        }
        endSelection()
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

/// Where each visible tile sits in the page's content space.
private struct TileRectKey: PreferenceKey {
    static var defaultValue: [String: CGRect] { [:] }

    static func reduce(value: inout [String: CGRect], nextValue: () -> [String: CGRect]) {
        value.merge(nextValue()) { _, new in new }
    }
}

private struct ViewerSelection: Identifiable {
    let id = UUID()
    let index: Int
}
