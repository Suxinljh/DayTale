import SwiftUI

/// Full-screen viewer: horizontal paging over originals, pinch/double-tap zoom,
/// swipe-down to dismiss. Adjacent originals warm the cache through the image
/// pipeline so paging feels immediate (V2.0 PRD §8.4).
struct PhotoViewerView: View {
    let assets: [PhotoAsset]
    /// Deletes the current photo on the server; the caller owns the refresh and
    /// tells us whether the photo is gone so we only close on success.
    let onDelete: (PhotoAsset) async -> Bool
    @State private var index: Int
    @State private var isConfirmingDelete = false
    @State private var isDeleting = false
    @State private var deleteError: String?
    @State private var shareURL: URL?
    @State private var isSharing = false
    @State private var showsInfo = false
    @State private var info = PhotoInfo?.none
    @State private var isLoadingInfo = false
    @State private var actionMessage: String?
    @State private var isBusy = false
    @State private var successPulse = 0
    @State private var errorPulse = 0
    /// The chrome (close, count, the four actions) on show. One tap on the
    /// photo takes it away, the next brings it back — the photo is the subject,
    /// the controls are furniture.
    @State private var chromeShown = true

    @Environment(\.dismiss) private var dismiss

    init(
        assets: [PhotoAsset],
        startIndex: Int,
        onDelete: @escaping (PhotoAsset) async -> Bool
    ) {
        self.assets = assets
        self.onDelete = onDelete
        _index = State(initialValue: min(max(startIndex, 0), max(assets.count - 1, 0)))
    }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()

            TabView(selection: $index) {
                ForEach(Array(assets.enumerated()), id: \.element.id) { position, asset in
                    ZoomablePhoto(url: originalURL(for: asset), onTap: toggleChrome)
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
                    Text("\(index + 1) / \(assets.count)")
                        .font(.text(.footnote).monospacedDigit())
                        .foregroundStyle(Theme.ink)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(.black.opacity(0.45))
                        .clipShape(Capsule())
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                // The top strip leaves with the bottom one, and leaves hit
                // testing with it so a tap there reaches the photo again.
                .opacity(chromeShown ? 1 : 0)
                .allowsHitTesting(chromeShown)

                Spacer()

                if let message = actionMessage ?? deleteError {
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
                    ViewerCircleButton(systemName: "square.and.arrow.down", label: "保存到相册") {
                        Task { await saveCurrent() }
                    }
                    ViewerCircleButton(systemName: "info.circle", label: "信息") {
                        Task { await showInfo() }
                    }
                    ViewerCircleButton(
                        systemName: "trash",
                        label: "删除",
                        isEnabled: !(isDeleting || isBusy)
                    ) {
                        isConfirmingDelete = true
                    }
                }
                .padding(.bottom, 24)
                .opacity(chromeShown ? 1 : 0)
                .allowsHitTesting(chromeShown)
            }
        }
        .statusBarHidden()
        // An alert, not a confirmation dialog: the dialog anchors itself to the
        // button it came from (a tooltip with an arrow on iOS 26), which reads
        // as a hint rather than a decision. A destructive choice belongs in the
        // middle of the page, where it stops the eye.
        .alert("删除这张照片？", isPresented: $isConfirmingDelete) {
            Button("删除", role: .destructive) {
                Task { await deleteCurrent() }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("照片会进入回收站，保留 7 天。")
        }
        .sensoryFeedback(.success, trigger: successPulse)
        .sensoryFeedback(.error, trigger: errorPulse)
        .onAppear { preloadNeighbours() }
        .onChange(of: index) { _, _ in
            actionMessage = nil
            preloadNeighbours()
        }
        .sheet(isPresented: $isSharing) {
            if let shareURL {
                ShareSheet(items: [shareURL])
                    .ignoresSafeArea()
            }
        }
        .sheet(isPresented: $showsInfo) {
            // Always a real view, never `if let info`: the sheet opens the moment
            // the button is hit, and an empty content view would present as a
            // blank full-height page until the metadata lands.
            PhotoInfoSheet(info: info, isLoading: isLoadingInfo)
                // A glance, not a page: half height, pullable to three quarters,
                // never over the photo. Declared at the presentation so a sheet
                // inside a full-screen cover reliably reads the detents.
                .presentationDetents([.fraction(0.5), .fraction(0.75)])
                .presentationDragIndicator(.visible)
                .presentationBackground(Theme.paper)
        }
    }

    /// One tap on the photo: the chrome steps aside, or comes back.
    private func toggleChrome() {
        withAnimation(.easeInOut(duration: 0.22)) {
            chromeShown.toggle()
        }
    }

    private func deleteCurrent() async {
        guard assets.indices.contains(index) else { return }
        isDeleting = true
        defer { isDeleting = false }
        deleteError = nil

        if await onDelete(assets[index]) {
            successPulse += 1
            dismiss()
        } else {
            deleteError = "删除失败，请稍后重试。"
            errorPulse += 1
        }
    }

    private var current: PhotoAsset? {
        assets.indices.contains(index) ? assets[index] : nil
    }

    /// Shares the original file, falling back to the cached thumbnail only when
    /// the original could not be fetched.
    private func shareCurrent() async {
        guard let asset = current else { return }
        isBusy = true
        actionMessage = nil
        defer { isBusy = false }

        guard
            let url = originalURL(for: asset),
            let data = await ImagePipeline.shared.data(for: url),
            let file = try? PhotoExport.temporaryFile(data, filename: asset.filename)
        else {
            actionMessage = PhotoExportError.noData.errorDescription
            return
        }
        shareURL = file
        isSharing = true
    }

    private func saveCurrent() async {
        guard let asset = current else { return }
        isBusy = true
        actionMessage = nil
        defer { isBusy = false }

        guard
            let url = originalURL(for: asset),
            let data = await ImagePipeline.shared.data(for: url)
        else {
            actionMessage = PhotoExportError.noData.errorDescription
            return
        }
        do {
            try await PhotoExport.saveToLibrary(data, filename: asset.filename)
            actionMessage = "已保存到相册"
            successPulse += 1
        } catch {
            actionMessage = error.localizedDescription
            errorPulse += 1
        }
    }

    /// Opens the sheet immediately with what the asset row knows, then fills in
    /// EXIF once the original bytes arrive.
    private func showInfo() async {
        guard let asset = current else { return }
        info = PhotoInfo.read(asset, data: nil)
        isLoadingInfo = true
        showsInfo = true
        defer { isLoadingInfo = false }

        guard let url = originalURL(for: asset) else { return }
        let data = await ImagePipeline.shared.data(for: url)
        info = PhotoInfo.read(asset, data: data)
    }

    private func originalURL(for asset: PhotoAsset) -> URL? {
        AccessURLStore.shared.url(
            assetId: asset.id,
            variant: .original,
            fallback: asset.originalUrl ?? asset.thumbnailUrl
        )
    }

    private func preloadNeighbours() {
        guard PreloadPolicy.shared.allowsPreload else { return }
        let window = [index - 1, index, index + 1]
            .filter { assets.indices.contains($0) }
            .map { assets[$0].id }

        // Sign the window in one call before any of it is requested, so a
        // viewer opened after the list URLs expired does not race a 403.
        Task {
            await AccessURLStore.shared.warm(window, variant: .original)
            for assetId in window {
                guard let position = assets.firstIndex(where: { $0.id == assetId }),
                      [index - 1, index + 1].contains(position),
                      let url = originalURL(for: assets[position]) else { continue }
                _ = await ImagePipeline.shared.image(for: url)
            }
        }
    }
}

/// Shared by the cloud viewer and the local one: the gestures do not care where
/// the pixels came from.
struct ZoomablePhoto: View {
    let source: AssetSource?
    var kind: AssetImageKind = .original
    /// A single tap on the photo itself. The viewer uses it to hide its chrome;
    /// screens with nothing to hide leave it out.
    var onTap: (() -> Void)?

    @State private var scale: CGFloat = 1
    @State private var lastScale: CGFloat = 1
    @State private var offset: CGSize = .zero
    @State private var lastOffset: CGSize = .zero

    init(url: URL?, onTap: (() -> Void)? = nil) {
        self.source = AssetSource.remoteURL(url)
        self.kind = .original
        self.onTap = onTap
    }

    init(
        source: AssetSource?,
        kind: AssetImageKind = .original,
        onTap: (() -> Void)? = nil
    ) {
        self.source = source
        self.kind = kind
        self.onTap = onTap
    }

    var body: some View {
        GeometryReader { proxy in
            // A fitted photo leaves bars around itself, and those bars are the
            // page: black, so the photo sits in the void rather than in a raised
            // grey card.
            RemoteImage(source: source, contentMode: .fit, kind: kind, backdrop: .black)
                .scaleEffect(scale)
                .offset(offset)
                .frame(width: proxy.size.width, height: proxy.size.height)
                .contentShape(Rectangle())
                // The drag exists to pan a zoomed photo. Attached unconditionally
                // it also swallows horizontal swipes, so the pager dies as soon
                // as a pinch leaves a scale slightly above 1.
                .gesture(drag, including: scale > 1.01 ? .all : .none)
                .simultaneousGesture(magnification)
                .onTapGesture(count: 2) {
                    withAnimation(.easeInOut(duration: 0.22)) {
                        if scale > 1 {
                            reset()
                        } else {
                            scale = 2.5
                            lastScale = 2.5
                        }
                    }
                }
                // Declared after the double tap on purpose: SwiftUI holds a
                // single tap until the second one fails to arrive, so zooming
                // never doubles as a chrome toggle.
                .onTapGesture { onTap?() }
        }
    }

    private func reset() {
        scale = 1
        lastScale = 1
        offset = .zero
        lastOffset = .zero
    }

    private var magnification: some Gesture {
        MagnificationGesture()
            .onChanged { value in
                scale = min(max(lastScale * value, 1), 6)
            }
            .onEnded { _ in
                // A pinch rarely lands exactly on 1. Snapping the dead zone back
                // keeps the photo unzoomed — and the pager usable.
                if scale < 1.1 {
                    withAnimation(.easeInOut(duration: 0.2)) { reset() }
                } else {
                    lastScale = scale
                }
            }
    }

    private var drag: some Gesture {
        DragGesture()
            .onChanged { value in
                guard scale > 1 else { return }
                offset = CGSize(
                    width: lastOffset.width + value.translation.width,
                    height: lastOffset.height + value.translation.height
                )
            }
            .onEnded { _ in
                guard scale > 1 else { return }
                lastOffset = offset
            }
    }
}

/// Round translucent control shared by the cloud viewer and the local one, so
/// the two stay the same size and sit on the same scrim.
struct ViewerCircleButton: View {
    let systemName: String
    let label: String
    var isEnabled = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(Theme.ink)
                .frame(width: 46, height: 46)
                .background(.black.opacity(0.45))
                .clipShape(Circle())
        }
        .disabled(!isEnabled)
        .accessibilityLabel(label)
    }
}
