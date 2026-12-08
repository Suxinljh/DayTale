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

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 8), count: 3)

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                header
                grid
                footer
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 32)
        }
        .background(Theme.paper)
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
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
        .fullScreenCover(isPresented: $showsViewer) {
            LocalPhotoViewer(refs: refs, startIndex: viewerIndex)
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
            Text(record.title)
                .font(.display(.largeTitle))
                .foregroundStyle(Theme.ink)
            HStack(spacing: 8) {
                Text("\(refs.count) 张照片")
                    .font(.caption)
                    .foregroundStyle(Theme.muted)
                Text(record.isBackedUp ? "已备份" : "仅本机")
                    .font(.system(size: 10, weight: .medium))
                    .foregroundStyle(record.isBackedUp ? Theme.muted : Theme.ink)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .background(Theme.raised, in: Capsule())
            }
            if let details = record.details, !details.isEmpty {
                Text(details)
                    .font(.subheadline)
                    .foregroundStyle(Theme.muted)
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
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .contentShape(Rectangle())
                    .onTapGesture {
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

    /// Photos added after the backup ran. The button exists for these, not for a
    /// moment that is already fully uploaded — that one has nothing left to do.
    private var unbackedRefs: [PhotoRef] {
        refs.filter { $0.backupState != .done }
    }

    @ViewBuilder
    private var footer: some View {
        if !record.isBackedUp || !unbackedRefs.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Button {
                    Task {
                        await app.backupCoordinator.backup(record: record, refs: refs)
                    }
                } label: {
                    HStack {
                        if app.backupCoordinator.isBusy,
                           app.backupCoordinator.activeMomentId == record.localId {
                            ProgressView()
                                .tint(Theme.muted)
                            Text("正在备份 \(Int(app.backupCoordinator.progress * 100))%")
                                .foregroundStyle(Theme.muted)
                        } else {
                            Image(systemName: record.isBackedUp ? "arrow.triangle.2.circlepath" : "icloud.and.arrow.up")
                            Text(record.isBackedUp ? "备份新增的 \(unbackedRefs.count) 张照片" : "备份这个瞬间")
                                .foregroundStyle(Theme.ink)
                        }
                        Spacer()
                    }
                    .font(.callout)
                    .padding(15)
                    .frame(maxWidth: .infinity)
                    .background(Theme.raised)
                    .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
                }
                .disabled(app.backupCoordinator.isBusy)

                if let error = app.backupCoordinator.lastError,
                   app.backupCoordinator.activeMomentId == nil {
                    Text(error)
                        .font(.caption2)
                        .foregroundStyle(Theme.danger)
                } else {
                    Text("备份后会传到云端，网页和其他设备才能看到。照片本身仍留在你的相册里。")
                        .font(.caption2)
                        .foregroundStyle(Theme.muted)
                }
            }
            .padding(.top, 6)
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

/// Full-screen pager over local references. No delete or share chrome yet: the
/// point is to look at your own photos, and everything else already lives in the
/// system library.
struct LocalPhotoViewer: View {
    let refs: [PhotoRef]
    @State private var index: Int
    /// Same rule as the cloud viewer: one tap hides the close button, the next
    /// brings it back.
    @State private var chromeShown = true

    @Environment(\.dismiss) private var dismiss

    init(refs: [PhotoRef], startIndex: Int) {
        self.refs = refs
        _index = State(initialValue: min(max(startIndex, 0), max(refs.count - 1, 0)))
    }

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.black.ignoresSafeArea()
            TabView(selection: $index) {
                ForEach(Array(refs.enumerated()), id: \.element.refId) { position, ref in
                    ZoomablePhoto(source: ref.source, kind: .original) {
                        withAnimation(.easeInOut(duration: 0.22)) { chromeShown.toggle() }
                    }
                    .tag(position)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .ignoresSafeArea()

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
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .opacity(chromeShown ? 1 : 0)
            .allowsHitTesting(chromeShown)
        }
        .statusBarHidden()
    }
}
