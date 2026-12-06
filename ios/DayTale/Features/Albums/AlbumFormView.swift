import SwiftUI

struct AlbumFormView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AppModel.self) private var app

    let onCreated: () -> Void

    @State private var title = ""
    @State private var description = ""
    @State private var busy = false
    @State private var message: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    TextField("相册名称", text: $title)
                        .field()

                    TextField("描述（可选）", text: $description, axis: .vertical)
                        .lineLimit(3...6)
                        .field()

                    if let message {
                        Text(message)
                            .font(.footnote)
                            .foregroundStyle(Color(red: 0.95, green: 0.45, blue: 0.45))
                    }
                }
                .padding(20)
            }
            .background(Theme.paper)
            .navigationTitle("新建相册")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                        .foregroundStyle(Theme.muted)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("创建") {
                        Task { await create() }
                    }
                    .disabled(!canSubmit || busy)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private var canSubmit: Bool {
        !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !busy
    }

    private func create() async {
        busy = true
        message = nil
        let trimmedTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedDescription = description.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            let _: APIEnvelope<AlbumSummary> = try await app.client.post(
                "/api/albums",
                body: CreateAlbumBody(
                    title: trimmedTitle,
                    description: trimmedDescription.isEmpty ? nil : trimmedDescription
                )
            )
            onCreated()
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
