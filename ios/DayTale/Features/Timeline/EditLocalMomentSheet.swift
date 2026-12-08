import SwiftUI

/// Edits a moment that only lives on this phone. Deliberately the same sheet as
/// the album form: two plain fields, cancel/save in the bar, medium detent. The
/// cloud moment page keeps its own sheet because it also re-picks the cover and
/// moves the date through the API.
struct EditLocalMomentSheet: View {
    let record: MomentRecord

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    @State private var title: String
    @State private var description: String
    @State private var busy = false
    @State private var message: String?

    init(record: MomentRecord) {
        self.record = record
        _title = State(initialValue: record.title)
        _description = State(initialValue: record.details ?? "")
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    TextField(
                        "瞬间名称",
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
            .navigationTitle("编辑瞬间")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                        .foregroundStyle(Theme.muted)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        save()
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

    private func save() {
        guard canSubmit else { return }
        busy = true
        message = nil

        do {
            try app.momentStore.update(
                record,
                title: title.trimmingCharacters(in: .whitespacesAndNewlines),
                details: description.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            dismiss()
        } catch {
            message = (error as? LocalizedError)?.errorDescription
                ?? error.localizedDescription
        }
        busy = false
    }
}
