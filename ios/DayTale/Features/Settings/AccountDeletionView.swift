import SwiftUI

/// Account deletion sheet (V2.0 iOS PRD §6.4, plan §6.2).
///
/// Deliberately heavy: the scope is spelled out, the confirm phrase has to be
/// typed, and the current password is the only accepted proof of identity.
/// There is no cool-off period, so this screen is the last chance to stop.
struct AccountDeletionView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AppModel.self) private var app

    @State private var reachedBottom = false
    @State private var confirmation = ""
    @State private var password = ""
    @State private var busy = false
    @State private var message: String?

    /// Mirrors the server's literal; typing it is the anti-mistake guard.
    static let phrase = "注销账号"

    private var canSubmit: Bool {
        confirmation == Self.phrase && !password.isEmpty && !busy
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Text("注销后，以下内容会被永久删除")
                        .font(.text(.headline))
                        .foregroundStyle(Theme.ink)

                    VStack(alignment: .leading, spacing: 10) {
                        scopeRow("账号与登录信息（邮箱、密码）")
                        scopeRow("全部相册、瞬间与照片")
                        scopeRow("照片的云端原图与缩略图")
                        scopeRow("回收站里的内容与浏览偏好")
                    }

                    Text("删除不可恢复，没有冷静期。账号会立即无法登录，照片会在 7 个工作日内从服务器与对象存储中清理完毕。")
                        .font(.text(.footnote))
                        .foregroundStyle(Theme.muted)

                    Text("如果只是想换设备或暂时离开，退出登录即可；注销请仅在确定不再使用时进行。")
                        .font(.text(.footnote))
                        .foregroundStyle(Theme.muted)

                    Divider().overlay(Theme.line)

                    Text("确认注销")
                        .font(.text(.headline))
                        .foregroundStyle(Theme.ink)

                    TextField("输入「\(Self.phrase)」", text: $confirmation)
                        .field()
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    SecureField("当前密码", text: $password)
                        .field()
                        .textContentType(.password)

                    if let message {
                        Text(message)
                            .font(.text(.footnote))
                            .foregroundStyle(Theme.danger)
                    }

                    Button {
                        Task { await submit() }
                    } label: {
                        Text(busy ? "正在注销…" : "永久注销账号")
                            .font(.text(.subheadline).weight(.semibold))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 15)
                            .background(Theme.danger.opacity(canSubmit ? 1 : 0.35))
                            .clipShape(
                                RoundedRectangle(cornerRadius: Theme.corner, style: .continuous)
                            )
                    }
                    .buttonStyle(.plain)
                    .disabled(!canSubmit)

                    if !reachedBottom {
                        Text("读完后向下滚动即可继续。")
                            .font(.text(.caption2))
                            .foregroundStyle(Theme.muted)
                    }
                }
                .padding(20)
            }
            .background(Theme.paper)
            .navigationTitle("注销账号")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                        .foregroundStyle(Theme.muted)
                        .disabled(busy)
                }
            }
            /// The button only lights up after the whole explanation was seen.
            .onScrollGeometryChange(for: Bool.self) { geometry in
                geometry.contentOffset.y + geometry.containerSize.height
                    >= geometry.contentSize.height - 24
            } action: { _, reached in
                if reached { reachedBottom = true }
            }
        }
        .presentationDetents([.large])
        .interactiveDismissDisabled(busy)
    }

    private func scopeRow(_ text: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: "xmark.circle.fill")
                .font(.text(.footnote))
                .foregroundStyle(Theme.danger)
            Text(text)
                .font(.text(.footnote))
                .foregroundStyle(Theme.ink)
        }
    }

    private func submit() async {
        busy = true
        message = nil
        defer { busy = false }

        // The gate is enforced by the API as well; this only keeps the primary
        // button honest while the explanation has not been scrolled through.
        guard reachedBottom else {
            message = "请先阅读完整的说明。"
            return
        }

        do {
            try await app.deleteAccount(password: password)
            dismiss()
        } catch {
            message = (error as? LocalizedError)?.errorDescription
                ?? error.localizedDescription
        }
    }
}
