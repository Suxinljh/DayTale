import SwiftUI

/// Sign-in mirrors the Web flow: email OTP is the baseline (it also registers
/// unknown addresses), password is the opt-in path for accounts that set one.
struct SignInView: View {
    private enum Mode: String, CaseIterable, Identifiable {
        case code = "邮箱验证码"
        case password = "密码"

        var id: String { rawValue }
    }

    @Environment(AppModel.self) private var app

    @State private var mode: Mode = .code
    @State private var email = ""
    @State private var password = ""
    @State private var code = ""
    @State private var codeSent = false
    @State private var busy = false
    @State private var message: String?
    @State private var failed = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                header
                modePicker
                fields

                Button(action: primaryAction) {
                    Text(actionTitle)
                }
                .buttonStyle(FilledButtonStyle(enabled: canSubmit && !busy))
                .disabled(!canSubmit || busy)

                if let message {
                    Text(message)
                        .font(.text(.footnote))
                        .foregroundStyle(failed ? Color(red: 0.95, green: 0.45, blue: 0.45) : Theme.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                legalFooter

                Spacer(minLength: 0)
            }
            .padding(.horizontal, 24)
            .padding(.top, 56)
        }
        .background(Theme.paper)
        .scrollDismissesKeyboard(.interactively)
    }

    // MARK: - Sections

    private var header: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("DayTale")
                .font(.brand(34))
                .foregroundStyle(Theme.ink)
            Text("Every day has a story.")
                .font(.text(.subheadline))
                .foregroundStyle(Theme.muted)
            Text("把日子，留成故事。")
                .font(.text(.footnote))
                .foregroundStyle(Theme.muted)
        }
    }

    /// App Review expects the terms and privacy policy to be reachable inside
    /// an app that creates accounts (App Store checklist §11.2). One line, as the
    /// footer is a disclosure and not a paragraph: the two links stay tappable
    /// through their AttributedString runs.
    private var legalFooter: some View {
        Text(legalLine)
            .font(.text(.caption))
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 4)
    }

    private var legalLine: AttributedString {
        var line = AttributedString("继续即表示你已阅读并同意《用户协议》与《隐私政策》")
        line.foregroundColor = Theme.muted
        if let range = line.range(of: "《用户协议》") {
            line[range].link = AppConfig.legalURL("terms")
            line[range].foregroundColor = Theme.ink
            line[range].underlineStyle = .single
        }
        if let range = line.range(of: "《隐私政策》") {
            line[range].link = AppConfig.legalURL("privacy")
            line[range].foregroundColor = Theme.ink
            line[range].underlineStyle = .single
        }
        return line
    }

    private var modePicker: some View {
        HStack(spacing: 0) {
            ForEach(Mode.allCases) { item in
                Button {
                    guard mode != item else { return }
                    mode = item
                    codeSent = false
                    code = ""
                    message = nil
                } label: {
                    Text(item.rawValue)
                        .font(.text(.footnote).weight(.medium))
                        .foregroundStyle(mode == item ? Theme.ink : Theme.muted)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(mode == item ? Theme.raised : Color.clear)
                        .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
                }
                .buttonStyle(.plain)
            }
        }
        .padding(4)
        .background(Theme.raised.opacity(0.5))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    @ViewBuilder
    private var fields: some View {
        VStack(spacing: 12) {
            TextField("邮箱", text: $email)
                .textInputAutocapitalization(.never)
                .keyboardType(.emailAddress)
                .autocorrectionDisabled()
                .field()

            switch mode {
            case .code:
                if codeSent {
                    TextField("6 位验证码", text: $code)
                        .keyboardType(.numberPad)
                        .field()
                    Button("换一个邮箱 / 重新发送") {
                        codeSent = false
                        code = ""
                        message = nil
                    }
                    .font(.text(.footnote))
                    .foregroundStyle(Theme.muted)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            case .password:
                SecureField("密码", text: $password)
                    .textContentType(.password)
                    .field()
            }
        }
    }

    // MARK: - Actions

    private var canSubmit: Bool {
        switch mode {
        case .code:
            return email.contains("@") && (codeSent ? code.count >= 4 : true)
        case .password:
            return email.contains("@") && !password.isEmpty
        }
    }

    private var actionTitle: String {
        switch mode {
        case .code:
            return codeSent ? "登录" : "发送验证码"
        case .password:
            return "登录"
        }
    }

    private func primaryAction() {
        guard canSubmit, !busy else { return }
        busy = true
        failed = false
        message = nil

        Task {
            do {
                switch mode {
                case .code:
                    if codeSent {
                        try await app.signIn(email: email.trimmed, code: code.trimmed)
                    } else {
                        try await app.requestCode(email: email.trimmed)
                        codeSent = true
                        message = "验证码已发送，请查收邮箱。"
                    }
                case .password:
                    try await app.signIn(email: email.trimmed, password: password)
                }
            } catch {
                failed = true
                message = error.localizedDescription
            }
            busy = false
        }
    }
}

private extension String {
    var trimmed: String {
        trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
