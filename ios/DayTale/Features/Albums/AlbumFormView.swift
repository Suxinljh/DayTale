import SwiftUI

/// One sheet for both 新建 and 编辑: the fields and validation are identical, only
/// the verb and the request differ.
struct AlbumFormView: View {
    enum Mode {
        case create
        case edit(AlbumSummary)
    }

    @Environment(\.dismiss) private var dismiss
    @Environment(AppModel.self) private var app

    let mode: Mode
    let onSaved: () -> Void

    @State private var title: String
    @State private var description: String
    @State private var busy = false
    @State private var message: String?

    init(mode: Mode, onSaved: @escaping () -> Void) {
        self.mode = mode
        self.onSaved = onSaved
        switch mode {
        case .create:
            _title = State(initialValue: "")
            _description = State(initialValue: "")
        case let .edit(album):
            _title = State(initialValue: album.title)
            _description = State(initialValue: album.description ?? "")
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    TextField(
                        "相册名称",
                        text: $title
                    )
                    .textLimit($title, TextLimit.titleUnits)
                    .field()

                    TextField(
                        "描述（可选）",
                        text: $description,
                        axis: .vertical
                    )
                    .textLimit($description, TextLimit.descriptionUnits)
                    .lineLimit(3...6)
                    .field()

                    if let message {
                        Text(message)
                            .font(.text(.footnote))
                            .foregroundStyle(Theme.danger)
                    }
                }
                .padding(20)
            }
            .background(Theme.paper)
            .navigationTitle(isEditing ? "编辑相册" : "新建相册")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                        .foregroundStyle(Theme.muted)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isEditing ? "保存" : "创建") {
                        Task { await submit() }
                    }
                    .disabled(!canSubmit || busy)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private var isEditing: Bool {
        if case .edit = mode { return true }
        return false
    }

    private var canSubmit: Bool {
        !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !busy
    }

    private func submit() async {
        busy = true
        message = nil
        let trimmedTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedDescription = description.trimmingCharacters(in: .whitespacesAndNewlines)
        let text = trimmedDescription.isEmpty ? nil : trimmedDescription
        do {
            switch mode {
            case .create:
                let _: APIEnvelope<AlbumSummary> = try await app.client.post(
                    "/api/albums",
                    body: CreateAlbumBody(title: trimmedTitle, description: text)
                )
            case let .edit(album):
                // A nil description must reach the server as an explicit null,
                // otherwise clearing the field silently keeps the old text.
                let _: APIEnvelope<AlbumSummary> = try await app.client.patch(
                    "/api/albums/\(album.id)",
                    body: UpdateAlbumBody(title: trimmedTitle, description: text)
                )
            }
            onSaved()
            dismiss()
        } catch {
            message = error.localizedDescription
        }
        busy = false
    }
}

private struct CreateAlbumBody: Encodable {
    let title: String
    let description: String?
}

private struct UpdateAlbumBody: Encodable {
    let title: String
    let description: String?

    private enum CodingKeys: String, CodingKey {
        case title, description
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(title, forKey: .title)
        // `encode` (not `encodeIfPresent`) so nil becomes an explicit null.
        try container.encode(description, forKey: .description)
    }
}
