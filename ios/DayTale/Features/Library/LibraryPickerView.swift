import Photos
import SwiftUI

/// The system library, laid out as a grid we control.
///
/// This is not a photo browser for its own sake: it exists so picking belongs to
/// the moment you are making (PRD §7.1-5) and so a limited library can be
/// explained in place, which the system picker cannot do.
struct LibraryPickerView: View {
    /// Ordered selection: the order the user tapped becomes the order in the
    /// moment, which is the only ordering the grid can later show as "first".
    @State private var selected: [String] = []
    @State private var assets: [PHAsset] = []
    @State private var isReading = false
    @State private var readProgress: Double = 0
    @State private var errorMessage: String?

    let limit: Int
    let onDone: ([PickedPhoto]) -> Void

    @Environment(\.dismiss) private var dismiss

    private static let maxSelection = 30
    /// A library can hold tens of thousands of photos. The grid is a picker, not
    /// an archive, so it starts from the most recent and stops somewhere sane.
    private static let fetchLimit = 3000

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 3), count: 4)

    var body: some View {
        NavigationStack {
            Group {
                if assets.isEmpty {
                    emptyState
                } else {
                    grid
                }
            }
            .background(Theme.paper)
            .navigationTitle("选择照片")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                        .disabled(isReading)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") {
                        Task { await readSelection() }
                    }
                    .disabled(selected.isEmpty || isReading)
                }
            }
            .safeAreaInset(edge: .bottom) {
                footer
            }
            .overlay {
                if isReading {
                    readingOverlay
                }
            }
            .alert("读取失败", isPresented: Binding(
                get: { errorMessage != nil },
                set: { if !$0 { errorMessage = nil } }
            )) {
                Button("好", role: .cancel) { errorMessage = nil }
            } message: {
                Text(errorMessage ?? "")
            }
        }
        .onAppear(perform: load)
        // Registering here means a limited-library change flows straight into the
        // grid instead of leaving it stale until relaunch.
        .onChange(of: PhotoLibrary.shared.revision) { _, _ in load() }
    }

    private var grid: some View {
        ScrollView {
            LazyVGrid(columns: columns, spacing: 3) {
                ForEach(assets, id: \.localIdentifier) { asset in
                    cell(asset)
                }
            }
            .padding(.top, 2)
        }
    }

    private func cell(_ asset: PHAsset) -> some View {
        let position = selected.firstIndex(of: asset.localIdentifier)
        return Color.clear
            .aspectRatio(1, contentMode: .fit)
            .overlay {
                RemoteImage(
                    source: .photoKit(localIdentifier: asset.localIdentifier),
                    kind: .thumbnail
                )
            }
            .clipShape(RoundedRectangle(cornerRadius: 2, style: .continuous))
            .overlay {
                if position != nil {
                    RoundedRectangle(cornerRadius: 2, style: .continuous)
                        .stroke(Theme.accent, lineWidth: 3)
                }
            }
            .overlay(alignment: .topTrailing) {
                if let position {
                    Text("\(position + 1)")
                        .font(.caption2.monospacedDigit().weight(.semibold))
                        .foregroundStyle(.white)
                        .frame(width: 20, height: 20)
                        .background(Theme.accent, in: Circle())
                        .padding(5)
                }
            }
            .contentShape(Rectangle())
            .onTapGesture { toggle(asset) }
            // The system's own selection feedback; keeps the grid feeling native
            // without hand-rolling an animation.
            .sensoryFeedback(.selection, trigger: position)
    }

    private var footer: some View {
        HStack {
            if PhotoLibrary.shared.access == .limited {
                Button {
                    Task { await PhotoLibrary.shared.presentLimitedPicker() }
                } label: {
                    Label("选择更多照片", systemImage: "photo.badge.plus")
                        .font(.footnote)
                }
                .tint(Theme.ink)
            }
            Spacer()
            Text(selected.isEmpty ? "最多 \(min(limit, Self.maxSelection)) 张" : "已选 \(selected.count) 张")
                .font(.footnote)
                .foregroundStyle(Theme.muted)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(.ultraThinMaterial)
    }

    private var emptyState: some View {
        VStack(spacing: 14) {
            Image(systemName: "photo.on.rectangle.angled")
                .font(.system(size: 32, weight: .light))
                .foregroundStyle(Theme.muted)
            Text(PhotoLibrary.shared.access == .limited
                 ? "还没有可以访问的照片"
                 : "相册里还没有照片")
                .font(.callout)
                .foregroundStyle(Theme.muted)
            if PhotoLibrary.shared.access == .limited {
                Button("选择照片") {
                    Task { await PhotoLibrary.shared.presentLimitedPicker() }
                }
                .buttonStyle(.borderedProminent)
                .tint(Theme.accent)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var readingOverlay: some View {
        ZStack {
            Color.black.opacity(0.55).ignoresSafeArea()
            VStack(spacing: 12) {
                ProgressView(value: readProgress)
                    .tint(Theme.accent)
                    .frame(width: 180)
                Text("正在读取 \(Int(readProgress * 100))%")
                    .font(.footnote)
                    .foregroundStyle(Theme.ink)
                // iCloud-only originals have to come down first; saying so beats
                // a bar that looks stuck (PRD §8.2).
                Text("iCloud 中的原图会先下载")
                    .font(.caption2)
                    .foregroundStyle(Theme.muted)
            }
            .padding(20)
            .background(Theme.raised, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
    }

    // MARK: - Actions

    private func load() {
        let result = PhotoLibrary.shared.assets(limit: Self.fetchLimit)
        var items: [PHAsset] = []
        items.reserveCapacity(result.count)
        result.enumerateObjects { asset, _, _ in items.append(asset) }
        assets = items
        // Drop selections that the user just revoked through the limited picker.
        let available = Set(items.map(\.localIdentifier))
        selected.removeAll { !available.contains($0) }
    }

    private func toggle(_ asset: PHAsset) {
        let id = asset.localIdentifier
        if let index = selected.firstIndex(of: id) {
            selected.remove(at: index)
            return
        }
        guard selected.count < min(limit, Self.maxSelection) else { return }
        selected.append(id)
    }

    /// Reads original bytes one by one. This is the only place that pays the
    /// iCloud cost, and it pays it for the photos the user actually chose.
    private func readSelection() async {
        guard !selected.isEmpty, !isReading else { return }
        isReading = true
        readProgress = 0
        errorMessage = nil
        defer { isReading = false }

        var picked: [PickedPhoto] = []
        var failed = 0
        for (index, id) in selected.enumerated() {
            guard let asset = PhotoLibrary.shared.asset(for: id) else {
                failed += 1
                continue
            }
            if let data = await AssetImageProvider.shared.data(for: .photoKit(localIdentifier: id)) {
                let name = PHAssetResource.assetResources(for: asset).first?.originalFilename
                    ?? "photo-\(index + 1).heic"
                picked.append(PickedPhoto(data: data, filename: name))
            } else {
                failed += 1
            }
            readProgress = Double(index + 1) / Double(selected.count)
        }

        guard !picked.isEmpty else {
            errorMessage = "这些照片读不出来，可能还在 iCloud 里下载。"
            return
        }
        if failed > 0 {
            errorMessage = "有 \(failed) 张读取失败，已跳过。"
        }
        onDone(picked)
        dismiss()
    }
}
