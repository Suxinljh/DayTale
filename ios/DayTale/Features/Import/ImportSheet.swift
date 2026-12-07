import PhotosUI
import SwiftUI
import UIKit

/// Import photos: pick with PHPicker (no library permission), then watch each
/// photo go through the queue. Creating a moment also asks for a name and date;
/// appending to an existing moment only adds photos.
struct ImportSheet: View {
    enum Mode {
        case newMoment(AlbumSummary)
        case append(MomentSummary)
    }

    /// Why the permission guide is on screen: a first ask, or a recovery path
    /// after the user said no. They read differently, so they are separate cases.
    enum PermissionGuideTarget: String, Identifiable {
        case request
        case denied

        var id: String { rawValue }
    }

    let mode: Mode

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    @State private var selection: [PhotosPickerItem] = []
    /// One row per picked photo. Library picks carry only an identifier; the
    /// downgraded picker carries bytes (PRD §4.1).
    @State private var photos: [PickedAsset] = []
    @State private var showLibraryPicker = false
    @State private var guideTarget: PermissionGuideTarget?
    @State private var title = ""
    @State private var eventDate = Date()
    @State private var isLoadingSelection = false
    @State private var isImporting = false
    @State private var errorMessage: String?
    @State private var successPulse = 0
    @State private var errorPulse = 0

    var body: some View {
        content
            .sensoryFeedback(.success, trigger: successPulse)
            .sensoryFeedback(.error, trigger: errorPulse)
    }

    private var content: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    if app.importCoordinator.isBusy || !app.importCoordinator.items.isEmpty {
                        queueSection
                    } else {
                        picker

                        if !photos.isEmpty {
                            previewGrid
                        }

                        if case .newMoment = mode {
                            field(title: "瞬间名称") {
                                TextField("例如：海边的一天", text: $title)
                                    .textInputAutocapitalization(.never)
                            }

                            field(title: "发生日期") {
                                DatePicker("", selection: $eventDate, displayedComponents: .date)
                                    .labelsHidden()
                                    .datePickerStyle(.compact)
                            }
                        }
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.footnote)
                            .foregroundStyle(Theme.danger)
                    }
                }
                .padding(20)
            }
            .background(Theme.paper)
            .navigationTitle(isAppend ? "添加照片" : "添加瞬间")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(app.importCoordinator.isBusy ? "后台继续" : "关闭") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if !app.importCoordinator.isBusy && app.importCoordinator.items.isEmpty {
                        Button {
                            Task { await startImport() }
                        } label: {
                            if isImporting {
                                ProgressView().tint(Theme.ink)
                            } else {
                                Text("保存").bold()
                            }
                        }
                        .disabled(photos.isEmpty || isImporting || isLoadingSelection)
                    }
                }
            }
            .onChange(of: selection) { _, items in
                Task { await loadSelection(items) }
            }
        }
        .interactiveDismissDisabled(app.importCoordinator.isBusy)
        // Reopening the sheet should start from the picker, not the last batch.
        .onAppear { app.importCoordinator.clearFinishedItems() }
    }

    private var isAppend: Bool {
        if case .append = mode { return true }
        return false
    }

    // MARK: - Queue

    private var queueSection: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("\(doneCount) / \(app.importCoordinator.items.count) 已完成")
                    .font(.subheadline)
                    .foregroundStyle(Theme.ink)
                Spacer()
                if app.importCoordinator.isBusy {
                    ProgressView().tint(Theme.muted)
                }
            }

            ForEach(app.importCoordinator.items) { item in
                HStack(spacing: 12) {
                    QueuedThumbnail(url: item.thumbnailURL)
                        .frame(width: 52, height: 52)
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))

                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.filename)
                            .font(.footnote)
                            .foregroundStyle(Theme.ink)
                            .lineLimit(1)
                        Text(statusText(item))
                            .font(.caption2)
                            .foregroundStyle(item.state == .failed ? Theme.danger : Theme.muted)
                            .lineLimit(2)
                        if item.state == .uploading || item.state == .completing {
                            ProgressView(value: item.progress)
                                .tint(Theme.accent)
                        }
                    }

                    Spacer()

                    if item.state == .failed {
                        Button("重试") {
                            Task { await app.importCoordinator.retry(clientId: item.id) }
                        }
                        .font(.caption)
                        .foregroundStyle(Theme.accent)
                    } else if item.state == .done {
                        Image(systemName: "checkmark")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Theme.accent)
                    }
                }
            }
        }
    }

    private var doneCount: Int {
        app.importCoordinator.items.filter { $0.state == .done }.count
    }

    private func statusText(_ item: ImportItem) -> String {
        switch item.state {
        case .staged: return item.failure ?? "等待上传"
        case .uploading: return "上传中 \(Int(item.progress * 100))%"
        case .completing: return "确认中"
        case .done: return "已完成"
        case .failed: return item.failure ?? "上传失败"
        }
    }

    // MARK: - Pieces

    /// Two entry points on purpose: the library grid is the normal path, the
    /// system picker stays as the escape hatch when access is refused or the
    /// photo lives in Files rather than Photos (PRD §3.4).
    private var picker: some View {
        VStack(spacing: 10) {
            if PhotoLibrary.shared.access.canRead {
                libraryButton
            } else {
                Button {
                    guideTarget = PhotoLibrary.shared.access == .denied ? .denied : .request
                } label: {
                    HStack(spacing: 10) {
                        Image(systemName: "photo.on.rectangle")
                        Text(photos.isEmpty ? "从相册选择" : "重新选择（已选 \(photos.count) 张）")
                        Spacer()
                        if isLoadingSelection { ProgressView().tint(Theme.muted) }
                    }
                    .font(.subheadline)
                    .foregroundStyle(Theme.ink)
                    .padding(16)
                    .background(Theme.raised)
                    .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
                }
            }

            PhotosPicker(
                selection: $selection,
                maxSelectionCount: 30,
                selectionBehavior: .ordered,
                matching: .images,
                photoLibrary: .shared()
            ) {
                HStack(spacing: 10) {
                    Image(systemName: "folder")
                    Text("从文件选择")
                    Spacer()
                }
                .font(.footnote)
                .foregroundStyle(Theme.muted)
                .padding(.horizontal, 4)
            }
        }
        .sheet(isPresented: $showLibraryPicker) {
            LibraryPickerView(limit: 30) { picked in
                photos = picked
            }
        }
        .sheet(item: $guideTarget) { target in
            switch target {
            case .request:
                PermissionGuideView { access in
                    if access.canRead { showLibraryPicker = true }
                }
            case .denied:
                PermissionDeniedView { guideTarget = nil }
            }
        }
        .onChange(of: showLibraryPicker) { _, open in
            if !open { PhotoLibrary.shared.refresh() }
        }
    }

    private var libraryButton: some View {
        Button {
            showLibraryPicker = true
        } label: {
            HStack(spacing: 10) {
                Image(systemName: "photo.on.rectangle")
                Text(photos.isEmpty ? "从相册选择" : "重新选择（已选 \(photos.count) 张）")
                Spacer()
                if isLoadingSelection { ProgressView().tint(Theme.muted) }
            }
            .font(.subheadline)
            .foregroundStyle(Theme.ink)
            .padding(16)
            .background(Theme.raised)
            .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
        }
    }

    private var previewGrid: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 8) {
            ForEach(photos) { photo in
                Group {
                    if let identifier = photo.localIdentifier {
                        RemoteImage(
                            source: .photoKit(localIdentifier: identifier),
                            kind: .thumbnail
                        )
                    } else if let data = photo.data {
                        LocalThumbnail(data: data)
                    } else {
                        Theme.raised
                    }
                }
                .aspectRatio(1, contentMode: .fill)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            }
        }
    }

    private func field(title: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.footnote)
                .foregroundStyle(Theme.muted)
            content()
                .foregroundStyle(Theme.ink)
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
        }
    }

    // MARK: - Loading

    private func loadSelection(_ items: [PhotosPickerItem]) async {
        guard !items.isEmpty else {
            photos = []
            return
        }
        isLoadingSelection = true
        defer { isLoadingSelection = false }

        var loaded: [PickedAsset] = []
        for (index, item) in items.enumerated() {
            do {
                // `.current` keeps the original HEIC bytes and its EXIF; asking
                // Photos to convert would drop GPS and the original dimensions.
                if let data = try await item.loadTransferable(type: Data.self) {
                    let ext = item.supportedContentTypes.first?.preferredFilenameExtension ?? "jpg"
                    let size = Self.pixelSize(of: data)
                    loaded.append(
                        PickedAsset(
                            data: data,
                            filename: "photo-\(index + 1).\(ext)",
                            pixelWidth: size.width,
                            pixelHeight: size.height,
                            capturedAt: ImageNormalizer.captureDate(in: data)
                        )
                    )
                }
            } catch {
                errorMessage = "有一张照片无法读取，已跳过。"
            }
        }
        photos = loaded

        if let captured = loaded.first?.capturedAt {
            eventDate = captured
        }
    }

    /// Dimensions without decoding the image: the backup path needs them for the
    /// upload intent, and asking ImageIO is cheap.
    private static func pixelSize(of data: Data) -> (width: Int, height: Int) {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil)
                as? [CFString: Any]
        else { return (0, 0) }
        let width = properties[kCGImagePropertyPixelWidth] as? Int ?? 0
        let height = properties[kCGImagePropertyPixelHeight] as? Int ?? 0
        return (width, height)
    }

    /// Writes local rows and closes. No draft, no upload, no wait: the moment is
    /// on screen before the sheet finishes dismissing (PRD §4.1). Backup is a
    /// separate button on the moment itself.
    private func startImport() async {
        guard !photos.isEmpty else { return }
        isImporting = true
        errorMessage = nil
        defer { isImporting = false }

        do {
            switch mode {
            case let .newMoment(album):
                let name = title.trimmingCharacters(in: .whitespacesAndNewlines)
                try app.momentStore.create(
                    albumId: album.id,
                    title: name.isEmpty ? defaultTitle(for: eventDate) : name,
                    eventDate: eventDate,
                    details: nil,
                    assets: photos
                )
            case let .append(moment):
                // An appended photo joins the local twin; the backup queue picks
                // it up on the next sync of that moment.
                try app.momentStore.append(photos, toLocalTwinOfMoment: moment)
            }
            successPulse += 1
            dismiss()
        } catch {
            errorMessage = (error as? LocalizedError)?.errorDescription
                ?? error.localizedDescription
            errorPulse += 1
        }
    }

    private func defaultTitle(for date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.dateFormat = "M月d日的瞬间"
        return formatter.string(from: date)
    }

    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()
}

/// Downsampled preview so a 30-photo selection does not materialise 30 full
/// images in the layout pass.
struct LocalThumbnail: View {    let data: Data
    @State private var image: UIImage?

    var body: some View {
        Color.black
            .overlay {
                if let image {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFill()
                }
            }
            .clipped()
            .task(id: data.count) {
                guard image == nil else { return }
                let bytes = data
                image = await Task.detached(priority: .utility) {
                    LocalThumbnail.downsample(bytes, maxPixel: 240)
                }.value
            }
    }

    static func downsample(_ data: Data, maxPixel: CGFloat) -> UIImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixel,
        ]
        guard let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
        else { return nil }
        return UIImage(cgImage: cgImage)
    }
}

/// Preview for a file already staged in Application Support — the picker bytes
/// are gone by the time the queue view renders.
struct QueuedThumbnail: View {
    let url: URL?
    @State private var image: UIImage?

    var body: some View {
        Color(white: 0.1)
            .overlay {
                if let image {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFill()
                }
            }
            .clipped()
            .task(id: url?.path) {
                guard image == nil, let url else { return }
                let path = url
                image = await Task.detached(priority: .utility) {
                    guard let data = try? Data(contentsOf: path) else { return nil }
                    return LocalThumbnail.downsample(data, maxPixel: 160)
                }.value
            }
    }
}
