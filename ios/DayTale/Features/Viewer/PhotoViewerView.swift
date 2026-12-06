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
                    ZoomablePhoto(url: originalURL(for: asset))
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
                        .font(.footnote.monospacedDigit())
                        .foregroundStyle(Theme.ink)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(.black.opacity(0.45))
                        .clipShape(Capsule())
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)

                Spacer()

                if let deleteError {
                    Text(deleteError)
                        .font(.footnote)
                        .foregroundStyle(Theme.ink)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(.black.opacity(0.6))
                        .clipShape(Capsule())
                        .padding(.bottom, 8)
                }

                Button {
                    isConfirmingDelete = true
                } label: {
                    Image(systemName: "trash")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(Theme.ink)
                        .padding(14)
                        .background(.black.opacity(0.45))
                        .clipShape(Circle())
                }
                .disabled(isDeleting)
                .padding(.bottom, 24)
            }
        }
        .statusBarHidden()
        .confirmationDialog("删除这张照片？", isPresented: $isConfirmingDelete, titleVisibility: .visible) {
            Button("删除", role: .destructive) {
                Task { await deleteCurrent() }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("照片会进入回收站，保留 7 天。")
        }
        .onAppear { preloadNeighbours() }
        .onChange(of: index) { _, _ in preloadNeighbours() }
    }

    private func deleteCurrent() async {
        guard assets.indices.contains(index) else { return }
        isDeleting = true
        defer { isDeleting = false }
        deleteError = nil

        if await onDelete(assets[index]) {
            dismiss()
        } else {
            deleteError = "删除失败，请稍后重试。"
        }
    }

    private func originalURL(for asset: PhotoAsset) -> URL? {
        URL(string: asset.originalUrl ?? asset.thumbnailUrl ?? "")
    }

    private func preloadNeighbours() {
        for offset in [-1, 1] {
            let position = index + offset
            guard assets.indices.contains(position),
                  let url = originalURL(for: assets[position]) else { continue }
            Task { _ = await ImagePipeline.shared.image(for: url) }
        }
    }
}

private struct ZoomablePhoto: View {
    let url: URL?

    @State private var scale: CGFloat = 1
    @State private var lastScale: CGFloat = 1
    @State private var offset: CGSize = .zero
    @State private var lastOffset: CGSize = .zero

    var body: some View {
        GeometryReader { proxy in
            RemoteImage(url: url, contentMode: .fit)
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
