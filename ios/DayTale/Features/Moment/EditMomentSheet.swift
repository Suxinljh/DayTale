import SwiftUI

/// Edits the fields the API accepts on a moment: title, event date, description
/// and cover. The photo set is edited elsewhere (append via the `+` entry, and
/// per-photo delete from the viewer), so this sheet never touches assets.
struct EditMomentSheet: View {
    let moment: MomentSummary
    let assets: [PhotoAsset]
    let onSaved: (MomentSummary) -> Void

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    @State private var title: String
    @State private var eventDate: Date
    @State private var summary: String
    /// `nil` means "let the server pick the first ready photo".
    @State private var coverAssetId: String?
    @State private var isSaving = false
    @State private var errorMessage: String?

    init(
        moment: MomentSummary,
        assets: [PhotoAsset],
        onSaved: @escaping (MomentSummary) -> Void
    ) {
        self.moment = moment
        self.assets = assets
        self.onSaved = onSaved
        _title = State(initialValue: moment.title)
        _eventDate = State(initialValue: Self.parse(moment.eventDate) ?? Date())
        _summary = State(initialValue: moment.description ?? "")
        _coverAssetId = State(initialValue: moment.coverAssetId)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    field(title: "瞬间名称") {
                        TextField(
                            "例如：海边的一天",
                            text: $title
                        )
                        .textLimit($title, TextLimit.titleUnits)
                        .textInputAutocapitalization(.never)
                    }

                    field(title: "发生日期") {
                        DatePicker("", selection: $eventDate, displayedComponents: .date)
                            .labelsHidden()
                            .datePickerStyle(.compact)
                    }

                    field(title: "描述") {
                        TextField(
                            "写点什么，也可以留空",
                            text: $summary,
                            axis: .vertical
                        )
                        .textLimit($summary, TextLimit.descriptionUnits)
                        .lineLimit(3...6)
                    }

                    coverPicker

                    if let errorMessage {
                        Text(errorMessage)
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
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button {
                        Task { await save() }
                    } label: {
                        if isSaving {
                            ProgressView().tint(Theme.ink)
                        } else {
                            Text("保存").bold()
                        }
                    }
                    .disabled(isSaving || !isValid)
                }
            }
        }
    }

    // MARK: - Pieces

    private var coverPicker: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("封面")
                .font(.text(.footnote))
                .foregroundStyle(Theme.muted)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    autoCoverChip
                    ForEach(assets) { asset in
                        Button {
                            coverAssetId = asset.id
                        } label: {
                            Color.clear
                                .frame(width: 76, height: 76)
                                .overlay {
                                    RemoteImage(
                                        url: AccessURLStore.shared.url(
                                            assetId: asset.id,
                                            variant: .thumbnail,
                                            fallback: asset.thumbnailUrl
                                        ),
                                        assetId: asset.id
                                    )
                                }
                                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                .overlay {
                                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                                        .stroke(Theme.accent, lineWidth: coverAssetId == asset.id ? 2 : 0)
                                }
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .opacity(assets.isEmpty ? 0 : 1)
        }
    }

    private var autoCoverChip: some View {
        Button {
            coverAssetId = nil
        } label: {
            Text("自动")
                .font(.text(.footnote))
                .foregroundStyle(coverAssetId == nil ? Theme.paper : Theme.ink)
                .frame(width: 76, height: 76)
                .background(coverAssetId == nil ? Theme.ink : Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
        .buttonStyle(.plain)
    }

    private func field(title: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.text(.footnote))
                .foregroundStyle(Theme.muted)
            content()
                .foregroundStyle(Theme.ink)
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Theme.raised)
                .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
        }
    }

    // MARK: - Saving

    private var isValid: Bool {
        !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private func save() async {
        isSaving = true
        errorMessage = nil
        defer { isSaving = false }

        let trimmed = summary.trimmingCharacters(in: .whitespacesAndNewlines)
        let payload = EditPayload(
            title: title.trimmingCharacters(in: .whitespacesAndNewlines),
            eventDate: Self.format(eventDate),
            description: trimmed.isEmpty ? nil : trimmed,
            coverAssetId: coverAssetId
        )

        do {
            let response: APIEnvelope<MomentSummary> = try await app.client.patch(
                "/api/moments/\(moment.id)",
                body: payload
            )
            onSaved(response.data)
            app.notifyLibraryChanged()
            dismiss()
        } catch {
            errorMessage = (error as? LocalizedError)?.errorDescription
                ?? error.localizedDescription
        }
    }

    /// Sent whole rather than as a diff: an explicit `null` is how the API
    /// clears a description or a hand-picked cover.
    private struct EditPayload: Encodable {
        let title: String
        let eventDate: String
        let description: String?
        let coverAssetId: String?

        enum CodingKeys: String, CodingKey {
            case title
            case eventDate
            case description
            case coverAssetId
        }

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: CodingKeys.self)
            try container.encode(title, forKey: .title)
            try container.encode(eventDate, forKey: .eventDate)
            try container.encode(description, forKey: .description)
            try container.encode(coverAssetId, forKey: .coverAssetId)
        }
    }

    static func parse(_ day: String) -> Date? {
        dayFormatter.date(from: day)
    }

    static func format(_ date: Date) -> String {
        dayFormatter.string(from: date)
    }

    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()
}
