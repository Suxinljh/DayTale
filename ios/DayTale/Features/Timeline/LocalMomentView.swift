import SwiftData
import SwiftUI

/// A moment whose photos are on this phone.
///
/// Nothing here touches the network. Removing a photo removes the reference and
/// leaves the system library alone — that is the whole point of the reference
/// model (PRD §4.3-3). Backing up arrives in Phase D.
struct LocalMomentView: View {
    let record: MomentRecord

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    @State private var viewerIndex = 0
    @State private var showsViewer = false
    @State private var pendingRemoval: PhotoRef?
    @State private var isConfirmingDelete = false
    @State private var errorMessage: String?
    /// Surfaced from the header's backup button; the footer that used to hold
    /// this text is gone.
    @State private var backupError: String?
    @State private var showsImport = false
    @State private var isEditing = false
    /// Same multi-select flow as the cloud moment page: the grid, the menu and
    /// the confirm all behave identically so the two detail pages feel like one.
    @State private var isSelecting = false
    @State private var selection: Set<String> = []
    @State private var isConfirmingBulkRemoval = false

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 8), count: 3)

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                header
                grid
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 32)
        }
        .background(Theme.paper)
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                if isSelecting {
                    Button("取消") { endSelection() }
                        .tint(Theme.muted)
                    Button("移除\(selection.isEmpty ? "" : " \(selection.count)")") {
                        isConfirmingBulkRemoval = true
                    }
                    .tint(Theme.danger)
                    .disabled(selection.isEmpty)
                } else {
                    Menu {
                        Button {
                            isEditing = true
                        } label: {
                            Label("编辑瞬间", systemImage: "pencil")
                        }
                        Button {
                            showsImport = true
                        } label: {
                            Label("添加照片", systemImage: "plus")
                        }
                        Button {
                            beginSelection()
                        } label: {
                            Label("多选移除", systemImage: "checkmark.circle")
                        }
                        Divider()
                        Button(role: .destructive) {
                            isConfirmingDelete = true
                        } label: {
                            Label("删除瞬间", systemImage: "trash")
                        }
                    } label: {
                        Image(systemName: "ellipsis")
                            .foregroundStyle(Theme.ink)
                    }
                }
            }
        }
        .sheet(isPresented: $showsImport) {
            ImportSheet(mode: .appendLocal(momentLocalId: record.localId))
        }
        .sheet(isPresented: $isEditing) {
            EditLocalMomentSheet(record: record)
        }
        .fullScreenCover(isPresented: $showsViewer) {
            LocalPhotoViewer(refs: refs, startIndex: viewerIndex) { ref in
                try app.momentStore.removeRef(ref)
            }
        }
        .alert("移除这 \(selection.count) 张照片？", isPresented: $isConfirmingBulkRemoval) {
            Button("移除", role: .destructive) { removeSelected() }
            Button("取消", role: .cancel) {}
        } message: {
            Text("只从瞬间里移出，系统相册里的照片会保留。")
        }
        .alert("删除这个瞬间？", isPresented: $isConfirmingDelete) {
            Button("删除", role: .destructive) { delete() }
            Button("取消", role: .cancel) {}
        } message: {
            Text("只删除这里的记录，系统相册里的照片不会被删掉。")
        }
        .alert("出错了", isPresented: Binding(
            get: { errorMessage != nil },
            set: { if !$0 { errorMessage = nil } }
        )) {
            Button("好", role: .cancel) { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
        .alert("备份没有完成", isPresented: Binding(
            get: { backupError != nil },
            set: { if !$0 { backupError = nil } }
        )) {
            Button("好", role: .cancel) { backupError = nil }
        } message: {
            Text(backupError ?? "")
        }
    }

    private var refs: [PhotoRef] {
        app.momentStore.refs(momentLocalId: record.localId)
    }

    /// References whose system photo is gone (deleted in Photos, or revoked
    /// through the limited picker). They keep their slot and show a placeholder:
    /// silently dropping them would rewrite the moment without asking.
    private var missingRefIds: Set<String> {
        app.momentStore.missingRefs(momentLocalId: record.localId)
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(Format.eventDate(record.eventDate))
                .font(.system(size: 10))
                .tracking(1.4)
                .foregroundStyle(Theme.muted)
            HStack(alignment: .center, spacing: 10) {
                Text(record.title)
                    .font(.display(.largeTitle))
                    .foregroundStyle(Theme.ink)
                Spacer(minLength: 0)
                // Trailing, not tucked behind the last word: a title that wraps
                // would otherwise push the action into the middle of the line.
                if needsBackup {
                    backupButton
                }
            }
            HStack(spacing: 8) {
                Text("\(refs.count) 张照片")
                    .font(.text(.caption))
                    .foregroundStyle(Theme.muted)
                Text(record.isBackedUp ? "已备份" : "仅本机")
                    .font(.system(size: 10, weight: .medium))
                    .foregroundStyle(record.isBackedUp ? Theme.muted : Theme.ink)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .background(Theme.raised, in: Capsule())
            }
            if let details = record.details, !details.isEmpty {
                CollapsibleText(text: details)
                    .padding(.top, 2)
            }
        }
        .padding(.top, 8)
    }

    private var grid: some View {
        let missing = missingRefIds
        return LazyVGrid(columns: columns, spacing: 8) {
            ForEach(Array(refs.enumerated()), id: \.element.refId) { index, ref in
                Color.clear
                    .aspectRatio(1, contentMode: .fit)
                    .overlay {
                        if missing.contains(ref.refId) {
                            MissingPhotoTile()
                        } else {
                            RemoteImage(source: ref.source, kind: .thumbnail)
                        }
                    }
                    .overlay {
                        if isSelecting {
                            PhotoSelectionMark(picked: selection.contains(ref.refId))
                        }
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .contentShape(Rectangle())
                    .onTapGesture {
                        if isSelecting {
                            toggle(ref)
                            return
                        }
                        guard !missing.contains(ref.refId) else { return }
                        viewerIndex = index
                        showsViewer = true
                    }
                    .contextMenu {
                        Button(role: .destructive) {
                            pendingRemoval = ref
                        } label: {
                            Label("从瞬间移除", systemImage: "minus.circle")
                        }
                    }
            }
        }
        .alert(
            "从瞬间移除这张照片？",
            isPresented: Binding(
                get: { pendingRemoval != nil },
                set: { if !$0 { pendingRemoval = nil } }
            )
        ) {
            Button("移除", role: .destructive) {
                if let ref = pendingRemoval { remove(ref) }
            }
            Button("取消", role: .cancel) { pendingRemoval = nil }
        } message: {
            Text("系统相册里的照片会保留。")
        }
    }

    /// Photos added after the backup ran. The icon exists for these, not for a
    /// moment that is already fully uploaded — that one has nothing left to do.
    private var unbackedRefs: [PhotoRef] {
        refs.filter { $0.backupState != .done }
    }

    private var needsBackup: Bool {
        !record.isBackedUp || !unbackedRefs.isEmpty
    }

    private var isBackingUp: Bool {
        app.backupCoordinator.isBusy
            && app.backupCoordinator.activeMomentId == record.localId
    }

    /// The same cloud glyph the old footer button carried, moved next to the
    /// title: one tap backs the moment up, and the line below the grid is free
    /// of a permanent call to action for something that usually runs by itself.
    private var backupButton: some View {
        Button {
            Task { await backUp() }
        } label: {
            Group {
                if isBackingUp {
                    ProgressView()
                        .controlSize(.small)
                        .tint(Theme.muted)
                } else {
                    Image(systemName: record.isBackedUp
                        ? "arrow.triangle.2.circlepath"
                        : "icloud.and.arrow.up")
                        .font(.system(size: 18, weight: .regular))
                }
            }
            .foregroundStyle(Theme.muted)
            .frame(width: 34, height: 34)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(app.backupCoordinator.isBusy)
        .accessibilityLabel(record.isBackedUp ? "备份新增的照片" : "备份这个瞬间")
    }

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

    private func toggle(_ ref: PhotoRef) {
        if selection.contains(ref.refId) {
            selection.remove(ref.refId)
        } else {
            selection.insert(ref.refId)
        }
    }

    private func removeSelected() {
        var failed = 0
        for ref in refs where selection.contains(ref.refId) {
            do {
                try app.momentStore.removeRef(ref)
            } catch {
                failed += 1
            }
        }
        if failed > 0 {
            errorMessage = "有 \(failed) 张没有移除成功，请稍后再试。"
        }
        endSelection()
    }

    private func backUp() async {
        await app.backupCoordinator.backup(record: record, refs: refs)
        if let error = app.backupCoordinator.lastError {
            backupError = error
        }
    }

    private func remove(_ ref: PhotoRef) {
        do {
            try app.momentStore.removeRef(ref)
            pendingRemoval = nil
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func delete() {
        do {
            try app.momentStore.delete(record)
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

/// A reference whose photo is no longer reachable. Says why instead of showing a
/// grey square the user cannot interpret.
struct MissingPhotoTile: View {
    var body: some View {
        ZStack {
            Theme.raised
            VStack(spacing: 4) {
                Image(systemName: "photo.badge.exclamationmark")
                    .font(.system(size: 16, weight: .light))
                Text("不可访问")
                    .font(.system(size: 9))
            }
            .foregroundStyle(Theme.muted)
        }
    }
}

/// Full-screen pager over local references.
///
/// The same shell as the cloud viewer, minus the two affordances that make no
/// sense here: there is no "save to library" because the photo already is in the
/// library, and the trash becomes "remove" — the reference goes, the system
/// photo stays (PRD §4.3-3).
struct LocalPhotoViewer: View {
    let refs: [PhotoRef]
    /// Drops the reference from the moment. Throws so a store failure is
    /// reported in place instead of closing on a photo that is still there.
    let onRemove: (PhotoRef) throws -> Void

    @State private var index: Int
    /// Same rule as the cloud viewer: one tap hides the chrome, the next brings
    /// it back.
    @State private var chromeShown = true
    @State private var isConfirmingRemoval = false
    @State private var isSharing = false
    @State private var shareURL: URL?
    @State private var showsInfo = false
    @State private var info: PhotoInfo?
    @State private var isLoadingInfo = false
    @State private var actionMessage: String?
    @State private var isBusy = false
    @State private var errorPulse = 0

    @Environment(\.dismiss) private var dismiss

    init(
        refs: [PhotoRef],
        startIndex: Int,
        onRemove: @escaping (PhotoRef) throws -> Void
    ) {
        self.refs = refs
        self.onRemove = onRemove
        _index = State(initialValue: min(max(startIndex, 0), max(refs.count - 1, 0)))
    }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()

            TabView(selection: $index) {
                ForEach(Array(refs.enumerated()), id: \.element.refId) { position, ref in
                    ZoomablePhoto(source: ref.source, kind: .original, onTap: toggleChrome)
                        .tag(position)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .ignoresSafeArea()

            VStack {
                HStack {
                    Button {
                        dismiss()
                    } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                            .padding(12)
                            .background(.black.opacity(0.45))
                            .clipShape(Circle())
                    }
                    Spacer()
                    Text("\(index + 1) / \(refs.count)")
                        .font(.text(.footnote).monospacedDigit())
                        .foregroundStyle(Theme.ink)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(.black.opacity(0.45))
                        .clipShape(Capsule())
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .opacity(chromeShown ? 1 : 0)
                .allowsHitTesting(chromeShown)

                Spacer()

                if let message = actionMessage {
                    Text(message)
                        .font(.text(.footnote))
                        .foregroundStyle(Theme.ink)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(.black.opacity(0.6))
                        .clipShape(Capsule())
                        .padding(.bottom, 8)
                }

                HStack(spacing: 18) {
                    ViewerCircleButton(systemName: "square.and.arrow.up", label: "分享") {
                        Task { await shareCurrent() }
                    }
                    ViewerCircleButton(systemName: "info.circle", label: "信息") {
                        Task { await showInfo() }
                    }
                    ViewerCircleButton(
                        systemName: "minus.circle",
                        label: "从瞬间移除",
                        isEnabled: !isBusy
                    ) {
                        isConfirmingRemoval = true
                    }
                }
                .padding(.bottom, 24)
                .opacity(chromeShown ? 1 : 0)
                .allowsHitTesting(chromeShown)
            }
        }
        .statusBarHidden()
        .alert("从瞬间移除这张照片？", isPresented: $isConfirmingRemoval) {
            Button("移除", role: .destructive) { removeCurrent() }
            Button("取消", role: .cancel) {}
        } message: {
            Text("系统相册里的照片会保留。")
        }
        .sensoryFeedback(.error, trigger: errorPulse)
        .onChange(of: index) { _, _ in
            actionMessage = nil
        }
        .sheet(isPresented: $isSharing) {
            if let shareURL {
                ShareSheet(items: [shareURL])
                    .ignoresSafeArea()
            }
        }
        .sheet(isPresented: $showsInfo) {
            PhotoInfoSheet(info: info, isLoading: isLoadingInfo)
                .presentationDetents([.fraction(0.5), .fraction(0.75)])
                .presentationDragIndicator(.visible)
                .presentationBackground(Theme.paper)
        }
    }

    private var currentRef: PhotoRef? {
        refs.indices.contains(index) ? refs[index] : nil
    }

    private func toggleChrome() {
        withAnimation(.easeInOut(duration: 0.22)) {
            chromeShown.toggle()
        }
    }

    private func shareCurrent() async {
        guard let ref = currentRef, let source = ref.source else { return }
        isBusy = true
        actionMessage = nil
        defer { isBusy = false }

        guard
            let data = await AssetImageProvider.shared.data(for: source),
            let file = try? PhotoExport.temporaryFile(
                data,
                filename: AssetImageProvider.shared.filename(for: source)
                    ?? "DayTale-\(index + 1).jpg"
            )
        else {
            actionMessage = PhotoExportError.noData.errorDescription
            errorPulse += 1
            return
        }
        shareURL = file
        isSharing = true
    }

    /// Opens the sheet with what the row knows, then fills in EXIF once the
    /// bytes arrive — the library has to hand over the original for that.
    private func showInfo() async {
        guard let ref = currentRef, let source = ref.source else { return }
        let filename = AssetImageProvider.shared.filename(for: source)
        info = PhotoInfo.read(ref, filename: filename, data: nil)
        isLoadingInfo = true
        showsInfo = true
        defer { isLoadingInfo = false }

        let data = await AssetImageProvider.shared.data(for: source)
        info = PhotoInfo.read(ref, filename: filename, data: data)
    }

    private func removeCurrent() {
        guard let ref = currentRef else { return }
        do {
            try onRemove(ref)
            dismiss()
        } catch {
            actionMessage = error.localizedDescription
            errorPulse += 1
        }
    }
}
