import SwiftUI

/// The 7-day trash: everything the user deleted, newest first, with restore and
/// permanent delete. Roots (album / moment / photo) are the only entries — the
/// children they cascade-deleted travel with them.
struct TrashView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    @State private var items: [TrashItem] = []
    @State private var nextCursor: String?
    @State private var isLoading = true
    @State private var busyId: String?
    @State private var errorMessage: String?
    @State private var isConfirmingEmpty = false
    @State private var isConfirmingPurge: TrashItem?
    @State private var successPulse = 0
    @State private var errorPulse = 0

    var body: some View {
        content
            .sensoryFeedback(.success, trigger: successPulse)
            .sensoryFeedback(.error, trigger: errorPulse)
    }

    private var content: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if isLoading {
                    ProgressView()
                        .tint(Theme.muted)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 60)
                } else if let errorMessage {
                    ErrorStateView(message: errorMessage) {
                        Task { await load(reset: true) }
                    }
                } else if items.isEmpty {
                    EmptyStateView(
                        title: "回收站是空的",
                        message: "删除的相册、瞬间和照片会先放在这里，保留 7 天。"
                    )
                } else {
                    ForEach(items) { item in
                        row(item)
                    }

                    if nextCursor != nil {
                        ProgressView()
                            .tint(Theme.muted)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .onAppear {
                                Task { await load(reset: false) }
                            }
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 32)
        }
        .background(Theme.paper)
        .navigationTitle("回收站")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("清空") { isConfirmingEmpty = true }
                    .disabled(items.isEmpty || busyId != nil)
                    .tint(Theme.danger)
            }
        }
        .refreshable { await load(reset: true) }
        .task { if items.isEmpty { await load(reset: true) } }
        .confirmationDialog(
            "清空回收站？",
            isPresented: $isConfirmingEmpty,
            titleVisibility: .visible
        ) {
            Button("永久删除全部", role: .destructive) {
                Task { await emptyTrash() }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("清空后无法恢复，云端文件会被删除。")
        }
        .confirmationDialog(
            "永久删除这一项？",
            isPresented: Binding(
                get: { isConfirmingPurge != nil },
                set: { if !$0 { isConfirmingPurge = nil } }
            ),
            titleVisibility: .visible
        ) {
            Button("永久删除", role: .destructive) {
                if let item = isConfirmingPurge {
                    Task { await purge(item) }
                }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text("不会进入回收站，也无法恢复。")
        }
    }

    // MARK: - Rows

    private func row(_ item: TrashItem) -> some View {
        HStack(spacing: 12) {
            Color.clear
                .frame(width: 64, height: 64)
                .overlay {
                    RemoteImage(url: AlbumSummary.url(item.thumbnailUrl))
                }
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

            VStack(alignment: .leading, spacing: 4) {
                Text(item.title.isEmpty ? item.typeLabel : item.title)
                    .font(.subheadline)
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                Text(subtitle(item))
                    .font(.caption2)
                    .foregroundStyle(Theme.muted)
                    .lineLimit(2)
            }

            Spacer()

            if busyId == item.id {
                ProgressView().tint(Theme.muted)
            } else {
                Menu {
                    Button("恢复") {
                        Task { await restore(item) }
                    }
                    Button("永久删除", role: .destructive) {
                        isConfirmingPurge = item
                    }
                } label: {
                    Image(systemName: "ellipsis")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Theme.muted)
                        .padding(8)
                }
            }
        }
        .padding(12)
        .background(Theme.raised)
        .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
    }

    private func subtitle(_ item: TrashItem) -> String {
        var parts = [item.typeLabel]
        if item.momentCount > 0 { parts.append("\(item.momentCount) 个瞬间") }
        if item.photoCount > 0 { parts.append("\(item.photoCount) 张") }
        parts.append(Format.bytes(item.bytes))
        parts.append("\(remainingDays(item.expiresAt))")
        return parts.joined(separator: " · ")
    }

    private func remainingDays(_ expiresAt: Int64) -> String {
        let deadline = Date(timeIntervalSince1970: Double(expiresAt) / 1000)
        let days = Calendar.current.dateComponents([.day], from: Date(), to: deadline).day ?? 0
        if days <= 0 { return "今天清理" }
        return "\(days) 天后清理"
    }

    // MARK: - Actions

    private func load(reset: Bool) async {
        if reset {
            isLoading = items.isEmpty
            errorMessage = nil
        }
        var query = [URLQueryItem(name: "limit", value: "30")]
        if !reset, let cursor = nextCursor {
            query.append(URLQueryItem(name: "cursor", value: cursor))
        }
        do {
            let page: APIEnvelope<[TrashItem]> = try await app.client.get(
                "/api/trash",
                query: query
            )
            if reset {
                items = page.data
            } else {
                items.append(contentsOf: page.data.filter { fresh in
                    !items.contains { $0.type == fresh.type && $0.id == fresh.id }
                })
            }
            nextCursor = page.meta?.nextCursor
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }

    private func restore(_ item: TrashItem) async {
        busyId = item.id
        defer { busyId = nil }
        do {
            let _: APIEnvelope<RestoreResult> = try await app.client.post(
                "/api/trash/\(item.type)/\(item.id)/restore",
                body: EmptyBody()
            )
            items.removeAll { $0.id == item.id && $0.type == item.type }
            app.notifyLibraryChanged()
            successPulse += 1
        } catch {
            errorMessage = (error as? LocalizedError)?.errorDescription
                ?? error.localizedDescription
            errorPulse += 1
        }
    }

    private func purge(_ item: TrashItem) async {
        busyId = item.id
        defer { busyId = nil }
        do {
            let _: APIEnvelope<PurgeResult> = try await app.client.delete(
                "/api/trash/\(item.type)/\(item.id)"
            )
            switch item.type {
            case "album": ImagePipeline.shared.invalidateAlbum(item.id)
            case "moment": ImagePipeline.shared.invalidateMoment(item.id)
            default: ImagePipeline.shared.invalidateAsset(item.id)
            }
            items.removeAll { $0.id == item.id && $0.type == item.type }
            successPulse += 1
        } catch {
            errorMessage = (error as? LocalizedError)?.errorDescription
                ?? error.localizedDescription
            errorPulse += 1
        }
    }

    private func emptyTrash() async {
        do {
            // The endpoint purges a bounded batch per call and reports what is
            // left, so keep calling until the trash really is empty.
            for _ in 0..<5 {
                let result: APIEnvelope<EmptyTrashResult> = try await app.client.post(
                    "/api/trash/empty",
                    body: EmptyBody()
                )
                if result.data.remaining == 0 { break }
            }
            await load(reset: true)
        } catch {
            errorMessage = (error as? LocalizedError)?.errorDescription
                ?? error.localizedDescription
        }
    }
}

private struct RestoreResult: Decodable {
    let id: String
    let restored: Bool
}

private struct PurgeResult: Decodable {
    let id: String
    let purged: Bool
}

private struct EmptyTrashResult: Decodable {
    let purged: Int
    let remaining: Int
}
