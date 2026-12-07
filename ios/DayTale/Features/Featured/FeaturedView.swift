import SwiftUI

struct FeaturedView: View {
    @Environment(AppModel.self) private var app

    @State private var albums: [AlbumSummary] = []
    @State private var featuredAlbumId: String?
    @State private var moments: [MomentSummary] = []
    @State private var nextCursor: String?
    @State private var focusedId: String?
    @State private var openedMoment: MomentSummary?
    @State private var isImporting = false
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var cachedAt: Date?
    /// Set when the backup prompt is due, cleared once it has been shown.
    @State private var showsBackupNudge = false

    /// Insert-a-moment choreography (Web Animation-PRD §12, mirrored here).
    /// The anchor is the moment the slot opens after; while set, the strip is
    /// locked and the add button has flown into the slot's tile.
    @Namespace private var insertNamespace
    @State private var insertAnchorId: String?
    @State private var insertContentShown = false
    @State private var insertTileShown = false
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

    private var focusedMoment: MomentSummary? {
        guard let focusedId else { return moments.first }
        return moments.first(where: { $0.id == focusedId }) ?? moments.first
    }

    /// While the slot is open the heading stays on the anchor moment, even if
    /// the strip's scroll position reports a different focus mid-animation.
    private var displayedMoment: MomentSummary? {
        if let insertAnchorId,
           let anchored = moments.first(where: { $0.id == insertAnchorId }) {
            return anchored
        }
        return focusedMoment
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
        .sheet(isPresented: $isImporting) {
            if let album = activeAlbum {
                ImportSheet(mode: .newMoment(album))
                    .environment(app)
            }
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

                if let displayedMoment {
                    Text(
                        "\(Format.eventDate(displayedMoment.eventDate)) · \(displayedMoment.photoCount) 张照片"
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
                    insertAfterId: insertAnchorId,
                    insertNamespace: insertNamespace,
                    insertContentShown: insertContentShown,
                    insertTileShown: insertTileShown,
                    onInsertTap: { isImporting = true },
                    onReachEnd: {
                        if let nextCursor {
                            Task { await loadMore(cursor: nextCursor) }
                        }
                    }
                )
            }

            // The Web's pair of rounded-square actions: the strip scrubs,
            // these decide. The add button leaves for the strip while the slot
            // is up, so 查看 keeps the row to itself and sits centred; when the
            // insert is cancelled the returned add button pushes it back left.
            HStack(spacing: 12) {
                if displayedMoment != nil {
                    SquareActionButton(systemImage: "eye", label: "查看") {
                        openedMoment = displayedMoment
                    }
                }
                // The button stays until its stand-in takes off, so the flight
                // has a source the moment the tile appears.
                if insertAnchorId == nil || !insertTileShown {
                    SquareActionButton(systemImage: "plus", label: "添加") {
                        openInsert()
                    }
                    .matchedGeometryEffect(id: "featured-add", in: insertNamespace)
                }
            }
            .padding(.top, 2)
        }
    }

    private var headline: String {
        guard !moments.isEmpty else { return "还没有瞬间。" }
        return displayedMoment?.title ?? ""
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
        guard let anchor = focusedMoment?.id else {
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
            // layout, not a provisional one.
            try? await Task.sleep(for: .milliseconds(80))
            guard !Task.isCancelled else { return }
            withAnimation(InsertMotion.open) {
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
            insertAnchorId = nil
            insertContentShown = false
            // Scroll back to the moment the slot opened after.
            focusedId = anchor
        }
    }

    /// Asks at most three times in the app's life, and only when there is
    /// something to lose (PRD §5.7). The guard lives in `BackupNudge`; this just
    /// reports the decision.
    private func maybeNudgeBackup() {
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
