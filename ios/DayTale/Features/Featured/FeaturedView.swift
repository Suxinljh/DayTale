import SwiftUI

struct FeaturedView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.verticalSizeClass) private var verticalSizeClass

    @State private var albums: [AlbumSummary] = []
    @State private var featuredAlbumId: String?
    /// Only the cloud half of the strip. Local moments are read from the store on
    /// every render, so a moment created offline shows up without a refetch.
    @State private var remoteMoments: [MomentSummary] = []
    @State private var nextCursor: String?
    @State private var focusedId: String?
    @State private var openedMoment: MomentSummary?
    @State private var openedLocal: MomentRecord?
    @State private var isImporting = false
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var cachedAt: Date?
    /// Set when the backup prompt is due, cleared once it has been shown.
    @State private var showsBackupNudge = false

    /// Insert-a-moment choreography (Web Animation-PRD §12, mirrored here).
    /// The anchor is the moment the slot opens after; while set, the strip is
    /// locked and the add button has flown into the slot's tile.
    @State private var insertAnchorId: String?
    @State private var insertContentShown = false
    @State private var insertTileShown = false
    /// The add tile's flight. A hosted cell cannot be a matched-geometry
    /// destination, so the page measures both ends — the button's box and the
    /// slot's tile box — and animates one explicit rect between them.
    @State private var addButtonWindowRect: CGRect?
    @State private var slotTileWindowRect: CGRect?
    @State private var insertFlightRect: CGRect?
    @State private var insertRevealTask: Task<Void, Never>?

    /// Light haptics: one tick when the strip lands on another moment (the
    /// same weight iOS gives a picker), one when the add button is pressed.
    /// Both are `selection`, the lightest the system offers.
    @State private var switchPulse = 0
    @State private var addPulse = 0
    /// Scrubbing fast crosses several cards in a few dozen milliseconds; one
    /// tick per 100ms keeps that a couple of light taps instead of a buzz.
    @State private var lastSwitchTick = Date.distantPast

    /// The album the page follows: the one marked featured in settings, else the
    /// most recently updated (the albums endpoint sorts by that).
    private var activeAlbum: AlbumSummary? {
        if let featuredAlbumId,
           let match = albums.first(where: { $0.id == featuredAlbumId }) {
            return match
        }
        return albums.first
    }

    /// Local records and the cloud page, merged on the server's own sort tuple.
    /// Reading the store here (not caching it in `@State`) is what makes a
    /// just-created moment appear in the strip immediately.
    private var entries: [TimelineEntry] {
        let _ = app.libraryRevision
        let _ = app.momentStore.revision
        guard let album = activeAlbum else { return [] }
        return TimelineEntry.merge(
            local: app.momentStore.moments(inAlbum: album.id),
            remote: remoteMoments
        )
    }

    private var stripMoments: [StripMoment] {
        entries.map { entry in
            switch entry {
            case let .local(record):
                let refs = app.momentStore.refs(momentLocalId: record.localId)
                return StripMoment(
                    id: entry.id,
                    title: record.title,
                    eventDate: record.eventDate,
                    photoCount: refs.count,
                    cover: refs.first?.source,
                    coverWidth: refs.first?.pixelWidth,
                    coverHeight: refs.first?.pixelHeight,
                    isLocalOnly: record.remoteMomentId == nil
                )
            case let .remote(moment):
                return StripMoment(
                    id: entry.id,
                    title: moment.title,
                    eventDate: moment.eventDate,
                    photoCount: moment.photoCount,
                    cover: AssetSource.remoteURL(moment.displayCoverUrl),
                    coverWidth: moment.coverWidth,
                    coverHeight: moment.coverHeight,
                    isLocalOnly: false
                )
            }
        }
    }

    private var focusedEntry: TimelineEntry? {
        guard !entries.isEmpty else { return nil }
        guard let focusedId else { return entries.first }
        return entries.first(where: { $0.id == focusedId }) ?? entries.first
    }

    /// While the slot is open the heading stays on the anchor moment, even if
    /// the strip's scroll position reports a different focus mid-animation.
    private var displayedEntry: TimelineEntry? {
        if let insertAnchorId,
           let anchored = entries.first(where: { $0.id == insertAnchorId }) {
            return anchored
        }
        return focusedEntry
    }

    /// Date and count line under the headline, from whichever side the moment is.
    private var displayedDetail: String? {
        guard let displayedEntry else { return nil }
        let count: Int
        switch displayedEntry {
        case let .local(record):
            count = app.momentStore.refs(momentLocalId: record.localId).count
        case let .remote(moment):
            count = moment.photoCount
        }
        let date = Format.eventDate(displayedEntry.eventDate)
        return "\(date) · \(count) 张照片"
    }

    /// Landscape phones: the vertical budget is roughly halved, so the chrome
    /// tightens and the scroll content keeps clear of the floating tab bar.
    private var isCompact: Bool { verticalSizeClass == .compact }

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

                    Spacer(minLength: isCompact ? 8 : 24)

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

                    Spacer(minLength: isCompact ? 8 : 24)

                    // Landscape: the action pair shares the tab rail's bottom
                    // baseline, leaving the whole middle to the film.
                    if isCompact {
                        actionsRow
                            .frame(maxWidth: .infinity)
                            .padding(.bottom, 8)
                    }
                }
                // Landscape fills the viewport so the action row's bottom
                // padding lands on the same baseline as the tab rail.
                .frame(minHeight: proxy.size.height - (isCompact ? 0 : 24))
            }
            .background(Theme.paper)
            .overlay(alignment: .topLeading) { insertFlight }
            // A plain tap anywhere outside the slot cancels the insertion.
            // Buttons (the slot itself, 查看, tabs) consume their own taps,
            // so this only fires on the "empty" page and the strip's cards.
            .onTapGesture { closeInsert() }
        }
        .toolbar(.hidden, for: .navigationBar)
        .refreshable { await load() }
        .task { await load() }
        .task { maybeNudgeBackup() }
        .alert("想让这些瞬间在网页也能看到吗？", isPresented: $showsBackupNudge) {
            Button("知道了", role: .cancel) { }
            Button("不再提醒", role: .destructive) {
                BackupNudge.shared.dismissForever()
            }
        } message: {
            Text("备份是手动的：只有你点了备份，那个瞬间的照片才会离开这台手机。没备份的瞬间只在这里。")
        }
        .onChange(of: app.libraryRevision) { _, _ in
            Task { await load() }
        }
        // A nil focus leaves the strip parked at its leading edge; portrait
        // margins happen to centre the first card there, landscape ones do
        // not. Claim the first moment so the centre anchor does the parking.
        .onChange(of: entries.first?.id, initial: true) { _, _ in
            ensureStripFocus()
        }
        .onChange(of: isCompact) { _, _ in
            recenterStrip()
        }
        .onChange(of: isImporting) { _, shown in
            // The sheet covers the stage; whether it published or was
            // dismissed, the insertion is over when it comes down.
            if !shown { closeInsert() }
        }
        .onChange(of: openedMoment) { _, moment in
            if moment != nil { closeInsert() }
        }
        // The strip's focus also passes through the slot's own id while the
        // insertion is open, and starts at nil on load — neither is a switch.
        .onChange(of: focusedId) { old, new in
            let now = Date()
            guard StripHaptic.allowsSwitch(
                from: old, to: new, lastTick: lastSwitchTick, now: now
            ) else { return }
            lastSwitchTick = now
            switchPulse += 1
        }
        .sensoryFeedback(.selection, trigger: switchPulse)
        .sensoryFeedback(.selection, trigger: addPulse)
        .navigationDestination(item: $openedMoment) { moment in
            MomentView(moment: moment)
        }
        .navigationDestination(item: $openedLocal) { record in
            LocalMomentView(record: record)
        }
        .sheet(isPresented: $isImporting) {
            if let album = activeAlbum {
                ImportSheet(mode: .newMoment(album))
                    .environment(app)
            }
        }
    }

    @ViewBuilder
    private var header: some View {
        if isCompact {
            compactHeader
        } else {
            portraitHeader
        }
    }

    /// Landscape: one top row — brand left, album and moment on a single
    /// centred line (same type size, their own colours), date and count under
    /// it. The backup badge lives in the tab rail's column instead, sharing
    /// its vertical axis.
    private var compactHeader: some View {
        ZStack(alignment: .top) {
            HStack(alignment: .top) {
                Text("DayTale")
                    .font(.brand(20))
                    .foregroundStyle(Theme.ink)
                Spacer(minLength: 0)
            }

            if let album = activeAlbum {
                VStack(spacing: 2) {
                    HStack(spacing: 4) {
                        NavigationLink {
                            TimelineView(album: album)
                        } label: {
                            HStack(spacing: 4) {
                                Text(album.title)
                                    .font(.display(.title3))
                                    .foregroundStyle(Theme.muted)
                                Image(systemName: "chevron.right")
                                    .font(.system(size: 10, weight: .semibold))
                                    .foregroundStyle(Theme.muted)
                            }
                        }
                        .buttonStyle(.plain)

                        Text(headline)
                            .font(.display(.title3))
                            .foregroundStyle(Theme.ink)
                            .lineLimit(1)
                    }

                    HStack(spacing: 6) {
                        if let displayedDetail {
                            Text(displayedDetail)
                                .font(.caption2)
                                .monospacedDigit()
                                .foregroundStyle(Theme.muted)
                        }
                        if case let .local(record) = displayedEntry, record.remoteMomentId == nil {
                            Text("仅本机")
                                .font(.system(size: 9, weight: .medium))
                                .foregroundStyle(Theme.muted)
                        }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 20)
        .padding(.top, 4)
    }

    private var portraitHeader: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 6) {
                Text("DayTale")
                    .font(.brand(34))
                    .foregroundStyle(Theme.ink)
                Text("Every day has a story.")
                    .font(.footnote)
                    .foregroundStyle(Theme.muted)
            }
            Spacer(minLength: 0)
            BackupBadge()
                .padding(.top, 4)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 20)
        .padding(.top, 8)
    }

    /// The album opens as a filmstrip of its moments: the heading tracks the
    /// card under the centre of the strip, which is the one the page is "on".
    private func stage(_ album: AlbumSummary) -> some View {
        VStack(spacing: isCompact ? 10 : 18) {
            // Landscape keeps the heading in the top bar instead of repeating
            // it above the strip.
            if !isCompact {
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

                    if let displayedDetail {
                        Text(displayedDetail)
                            .font(.caption2)
                            .monospacedDigit()
                            .foregroundStyle(Theme.muted)
                    }

                    // Being honest about the backup line beats a badge that implies
                    // something failed: this moment simply has not left the phone.
                    if case let .local(record) = displayedEntry, record.remoteMomentId == nil {
                        Text("仅本机")
                            .font(.system(size: 10, weight: .medium))
                            .foregroundStyle(Theme.muted)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 3)
                            .background(
                                Theme.raised,
                                in: Capsule()
                            )
                    }
                }
                .padding(.horizontal, 20)
            }

            if entries.isEmpty {
                EmptyStateView(
                    title: "还没有瞬间",
                    message: "在这本相册里添加第一个瞬间，它会出现在这里。"
                )
            } else {
                MomentStrip(
                    moments: stripMoments,
                    focusedId: $focusedId,
                    insertAfterId: insertAnchorId,
                    insertContentShown: insertContentShown,
                    insertTileShown: insertTileShown,
                    onInsertTap: { isImporting = true },
                    onSlotTileFrame: { slotTileWindowRect = $0 },
                    onReachEnd: {
                        if let nextCursor {
                            Task { await loadMore(cursor: nextCursor) }
                        }
                    }
                )
            }

            // Portrait keeps the pair under the film; landscape pins it to the
            // bottom baseline from the body instead.
            if !isCompact {
                actionsRow
            }
        }
    }

    /// The add tile in the air: one rect, animated between the button's box and
    /// the slot's tile box. Drawn above the film because the slot lives inside
    /// the reel's UIKit tree and cannot host the flight itself.
    @ViewBuilder
    private var insertFlight: some View {
        if let rect = insertFlightRect {
            GeometryReader { space in
                let origin = space.frame(in: .global).origin
                InsertTilePlate()
                    .frame(width: rect.width, height: rect.height)
                    .position(x: rect.midX - origin.x, y: rect.midY - origin.y)
            }
            .allowsHitTesting(false)
        }
    }

    /// The Web's pair of rounded-square actions: the strip scrubs, these
    /// decide. The add button leaves for the strip while the slot is up, so
    /// 查看 keeps the row to itself and sits centred; when the insert is
    /// cancelled the returned add button pushes it back left.
    private var actionsRow: some View {
        HStack(spacing: 12) {
            if let displayedEntry {
                SquareActionButton(systemImage: "eye", label: "查看") {
                    open(displayedEntry)
                }
            }
            // The button keeps its box while its stand-in is in the air, so the
            // flight has a source and the row does not re-centre under a tile
            // that is still taking off; it leaves only once the tile has landed.
            if insertAnchorId == nil || !insertTileShown {
                SquareActionButton(systemImage: "plus", label: "添加") {
                    openInsert()
                }
                .opacity(insertFlightRect == nil ? 1 : 0)
                .allowsHitTesting(insertFlightRect == nil)
                // Where the flight starts. Measured while the button is still
                // standing, so the tile can take off from its exact box.
                .background {
                    GeometryReader { proxy in
                        Color.clear
                            .onChange(of: proxy.frame(in: .global), initial: true) { _, rect in
                                addButtonWindowRect = rect
                            }
                    }
                }
            }
        }
        .padding(.top, 2)
    }

    private var headline: String {
        guard !entries.isEmpty else { return "还没有瞬间。" }
        return displayedEntry?.title ?? ""
    }

    private func ensureStripFocus() {
        if focusedId == nil { focusedId = entries.first?.id }
    }

    /// Rotation resizes every frame but the scroll view keeps its old offset,
    /// so the focused card drifts off centre. Re-assigning the id (the same
    /// mechanism the insert slot uses) parks it under the centre anchor again.
    private func recenterStrip() {
        let target = focusedId ?? entries.first?.id
        focusedId = nil
        Task { @MainActor in focusedId = target }
    }

    /// One tap target for both sides: a local record opens the local detail, a
    /// cloud moment the existing remote one.
    private func open(_ entry: TimelineEntry) {
        switch entry {
        case let .local(record): openedLocal = record
        case let .remote(moment): openedMoment = moment
        }
    }

    /// The add button takes off. Two beats on purpose: the strip first parks
    /// the slot under the centre (its own quick curve), then the tile appears
    /// and the button flies into a target that is already standing still —
    /// animating both at once dragged the flight path sideways.
    private func openInsert() {
        guard insertAnchorId == nil else { return }
        // The press lands before anything moves, so the tap is acknowledged
        // even when the sheet opens instead of the slot.
        addPulse += 1
        guard let anchor = focusedEntry?.id else {
            isImporting = true
            return
        }
        insertRevealTask?.cancel()
        insertRevealTask = Task { @MainActor in
            // Park the strip before anything flies. Both the slot and the
            // scroll are placed without animating: the scroll's own duration is
            // ScrollView's to decide (it ignores the requested curve), so any
            // animated scroll would still be moving when the tile took off and
            // would bow the flight path. Snapping keeps the target fixed.
            var snap = Transaction()
            snap.disablesAnimations = true
            withTransaction(snap) {
                insertAnchorId = anchor
                // Centre the slot: a landscape cover can fill the strip's
                // width, so the boundary after it may start off screen.
                focusedId = InsertMotion.slotId
            }
            // One frame's worth of settle so the flight starts from a final
            // layout, not a provisional one: the slot is parked, and its tile
            // has reported where it now sits.
            try? await Task.sleep(for: .milliseconds(80))
            guard !Task.isCancelled else { return }
            if let start = addButtonWindowRect, let end = slotTileWindowRect {
                // Take off from the button's box without animating the first
                // frame, then fly the rect into the slot's tile and let the real
                // tile take over in the same instant it lands.
                insertFlightRect = start
                try? await Task.sleep(for: .milliseconds(16))
                guard !Task.isCancelled else { return }
                withAnimation(InsertMotion.open) {
                    insertFlightRect = end
                } completion: {
                    var settle = Transaction()
                    settle.disablesAnimations = true
                    withTransaction(settle) {
                        insertFlightRect = nil
                        insertTileShown = true
                    }
                }
            } else {
                // No measurement (a frame too early, or reduce motion): land the
                // tile in place rather than leaving the slot empty.
                insertTileShown = true
            }
            // Decoration follows the landing, not the takeoff.
            try? await Task.sleep(for: .milliseconds(InsertMotion.revealDelayMilliseconds))
            guard !Task.isCancelled else { return }
            withAnimation(InsertMotion.reveal) { insertContentShown = true }
        }
    }

    /// Rewind from whatever pose the animations currently hold — SwiftUI
    /// retargets in flight, so a tap outside mid-open stays smooth.
    private func closeInsert() {
        guard let anchor = insertAnchorId else { return }
        insertRevealTask?.cancel()
        withAnimation(InsertMotion.close) {
            insertTileShown = false
            insertFlightRect = nil
            insertAnchorId = nil
            insertContentShown = false
            slotTileWindowRect = nil
            // Scroll back to the moment the slot opened after.
            focusedId = anchor
        }
    }

    /// Asks at most three times in the app's life, and only when there is
    /// something to lose (PRD §5.7). The guard lives in `BackupNudge`; this just
    /// reports the decision.
    private func maybeNudgeBackup() {
        // Automatic backup already answers the question this prompt asks. Nagging
        // on top of a running backup would be the app arguing with itself.
        guard !BackupPreferences.autoBackupEnabled else { return }
        let _ = app.momentStore.revision
        let summary = app.momentStore.backupSummary()
        guard BackupNudge.shared.shouldPrompt(summary: summary) else { return }
        BackupNudge.shared.recordPrompt()
        showsBackupNudge = true
    }

    private func load() async {
        // A reload can replace the moments array — drop any insertion in flight.
        insertRevealTask?.cancel()
        insertAnchorId = nil
        insertContentShown = false
        insertTileShown = false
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
                    moments: remoteMoments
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
                remoteMoments = snapshot.moments ?? []
                focusedId = nil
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
            remoteMoments = reset ? page.data : remoteMoments + page.data
            nextCursor = page.meta?.nextCursor
            // A fresh page invalidates the old focus; the strip opens on the
            // newest moment of this album.
            if reset || focusedId == nil { focusedId = entries.first?.id }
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
            remoteMoments.append(contentsOf: page.data)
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

/// Rounded-square icon button used under the featured strip, matching the
/// Web's pair (40pt plate, 12pt continuous corner).
private struct SquareActionButton: View {
    let systemImage: String
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: 16, weight: .regular))
                .foregroundStyle(Theme.ink)
                .frame(width: 40, height: 40)
                .background(
                    Theme.raised,
                    in: RoundedRectangle(cornerRadius: 12, style: .continuous)
                )
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}
