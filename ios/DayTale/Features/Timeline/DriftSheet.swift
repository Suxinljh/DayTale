import SwiftUI

/// What to do about moments deleted on another device.
///
/// Two honest choices and no default: remove the phone's copy, or keep it here.
/// Deleting without asking would destroy photos the user never asked to lose.
struct DriftSheet: View {
    let albumId: String

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var errorMessage: String?

    private var findings: [DriftAuditor.Finding] {
        app.driftAuditor.findings(inAlbum: albumId)
    }

    var body: some View {
        NavigationStack {
            Group {
                if findings.isEmpty {
                    EmptyStateView(
                        title: "没有需要处理的瞬间",
                        message: "云端和本机已经一致。"
                    )
                } else {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 12) {
                            Text("这些瞬间在网页或其他设备上被删除了。照片文件仍在这台手机上，云端已经没有副本。")
                                .font(.text(.footnote))
                                .foregroundStyle(Theme.muted)
                                .padding(.horizontal, 2)

                            ForEach(findings) { finding in
                                row(finding)
                            }
                        }
                        .padding(20)
                    }
                }
            }
            .background(Theme.paper)
            .navigationTitle("已在云端删除")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("完成") { dismiss() }
                }
            }
            .alert("操作失败", isPresented: .constant(errorMessage != nil)) {
                Button("好", role: .cancel) { errorMessage = nil }
            } message: {
                Text(errorMessage ?? "")
            }
        }
    }

    private func row(_ finding: DriftAuditor.Finding) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 3) {
                Text(finding.record.title.isEmpty ? "未命名瞬间" : finding.record.title)
                    .font(.text(.footnote).weight(.medium))
                    .foregroundStyle(Theme.ink)
                Text("\(finding.record.eventDate) · \(app.momentStore.refs(momentLocalId: finding.record.localId).count) 张照片")
                    .font(.text(.caption2))
                    .monospacedDigit()
                    .foregroundStyle(Theme.muted)
            }

            HStack(spacing: 10) {
                Button("保留在这里") {
                    app.driftAuditor.keepLocal(finding)
                }
                .font(.text(.caption))
                .foregroundStyle(Theme.ink)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(Theme.paper, in: Capsule())

                Button("移除本机副本", role: .destructive) {
                    do {
                        try app.driftAuditor.removeLocal(finding)
                    } catch {
                        errorMessage = error.localizedDescription
                    }
                }
                .font(.text(.caption))
                .foregroundStyle(.red)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(Theme.paper, in: Capsule())
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(
            Theme.raised,
            in: RoundedRectangle(cornerRadius: 14, style: .continuous)
        )
    }
}
