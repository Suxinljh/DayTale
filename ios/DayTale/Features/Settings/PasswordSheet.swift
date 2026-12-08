import SwiftUI

/// Password credential management (Sign PRD §5.5, V2.0 PRD §6.4 listing "修改密码").
/// Two shapes share one sheet: accounts registered by email code have no password
/// yet, so they set the first one without a current-password field.
struct PasswordSheet: View {
    let passwordSet: Bool
    /// Forced first-password setup: no cancel, no swipe-away (deletion plan §6.1).
    let required: Bool
    let onCompleted: () -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(AppModel.self) private var app

    @State private var currentPassword = ""
    @State private var newPassword = ""
    @State private var confirmation = ""
    @State private var busy = false
    @State private var message: String?
    @State private var done = false

    init(
        passwordSet: Bool,
        required: Bool = false,
        onCompleted: @escaping () -> Void = {}
    ) {
        self.passwordSet = passwordSet
        self.required = required
        self.onCompleted = onCompleted
    }

    private var trimmedCurrent: String { currentPassword }
    private var isValid: Bool {
        newPassword.count >= 8
            && newPassword == confirmation
            && (passwordSet ? !trimmedCurrent.isEmpty : true)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if passwordSet {
                        SecureField("当前密码", text: $currentPassword)
                            .field()
                            .textContentType(.password)
                    }
                    SecureField("新密码（至少 8 位）", text: $newPassword)
                        .field()
                        .textContentType(.newPassword)
                    SecureField("再输入一次新密码", text: $confirmation)
                        .field()
                        .textContentType(.newPassword)

                    if !confirmation.isEmpty, newPassword != confirmation {
                        hint("两次输入的新密码不一致。")
                    } else if !newPassword.isEmpty, newPassword.count < 8 {
                        hint("新密码至少 8 位。")
                    }
                    if let message {
                        hint(message)
                    }

                    if required {
                        Text("设置密码后才能退出登录，也才能在需要时注销账号。")
                            .font(.text(.caption))
                            .foregroundStyle(Theme.muted)
                    } else if passwordSet {
                        Text("修改后其他设备上的登录会保留，可在需要时手动退出。")
                            .font(.text(.caption))
                            .foregroundStyle(Theme.muted)
                    } else {
                        Text("设置密码后，除验证码外也可以用密码登录。")
                            .font(.text(.caption))
                            .foregroundStyle(Theme.muted)
                    }
                }
                .padding(20)
            }
            .background(Theme.paper)
            .navigationTitle(required ? "设置密码" : (passwordSet ? "修改密码" : "设置密码"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if !required {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("取消") { dismiss() }
                            .foregroundStyle(Theme.accent)
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(passwordSet ? "保存" : "设置") {
                        Task { await submit() }
                    }
                    .disabled(!isValid || busy)
                }
            }
        }
        .presentationDetents([.medium, .large])
        .interactiveDismissDisabled(required)
        .alert("已完成", isPresented: $done) {
            Button("好", role: .cancel) {
                dismiss()
                onCompleted()
            }
        } message: {
            Text(passwordSet ? "密码已更新。" : "密码已设置，下次可以用它登录。")
        }
    }

    private func hint(_ text: String) -> some View {
        Text(text)
            .font(.text(.footnote))
            .foregroundStyle(Theme.danger)
    }

    private func submit() async {
        busy = true
        message = nil
        defer { busy = false }

        do {
            if passwordSet {
                let _: APIEnvelope<PasswordState> = try await app.client.post(
                    "/api/settings/password/change",
                    body: ChangePasswordBody(
                        currentPassword: trimmedCurrent,
                        newPassword: newPassword
                    )
                )
            } else {
                let _: APIEnvelope<PasswordState> = try await app.client.post(
                    "/api/settings/password",
                    body: NewPasswordBody(newPassword: newPassword)
                )
            }
            done = true
        } catch {
            message = (error as? LocalizedError)?.errorDescription
                ?? error.localizedDescription
        }
    }
}

private struct NewPasswordBody: Encodable {
    let newPassword: String
}

private struct ChangePasswordBody: Encodable {
    let currentPassword: String
    let newPassword: String
}
