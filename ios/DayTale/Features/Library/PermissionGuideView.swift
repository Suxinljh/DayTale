import SwiftUI
import UIKit

/// Asks for the library before the system does, so the reason is on screen.
///
/// Rev.2 flipped the old zero-permission story: we do want the library, and the
/// only honest way to ask is to say what we do with it (PRD §3.1 / §3.5). The
/// App Review note in `App-Store-Submission.md` points here.
struct PermissionGuideView: View {
    /// Called after the user either granted access or gave up; the caller decides
    /// whether to open the picker.
    let onFinish: (PhotoLibrary.Access) -> Void

    @State private var requesting = false

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 26) {
            VStack(alignment: .leading, spacing: 10) {
                Text("用你自己的相册")
                    .font(.system(.title2).weight(.semibold))
                    .foregroundStyle(Theme.ink)
                Text("瞬间和相册是整理方式，照片本身留在你的相册里。")
                    .font(.text(.callout))
                    .foregroundStyle(Theme.muted)
            }

            VStack(alignment: .leading, spacing: 18) {
                point(
                    icon: "photo.on.rectangle",
                    title: "只读你挑中的照片",
                    detail: "我们不会扫描整个相册，也不会自己创建瞬间。"
                )
                point(
                    icon: "icloud.slash",
                    title: "不会自动上传",
                    detail: "备份默认关闭。只有你点了备份，那一个瞬间的照片才会离开手机。"
                )
                point(
                    icon: "hand.raised",
                    title: "随时可以收回",
                    detail: "在系统设置里改成「选中的照片」或关闭，都不会删除你已建的瞬间。"
                )
            }

            Spacer(minLength: 0)

            VStack(spacing: 10) {
                Button {
                    Task { await request() }
                } label: {
                    Text(requesting ? "正在请求…" : "允许访问相册")
                        .font(.text(.callout).weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 13)
                }
                .buttonStyle(.borderedProminent)
                .tint(Theme.accent)
                .disabled(requesting)

                Button("暂不开启，每次手动选") {
                    dismiss()
                    onFinish(.denied)
                }
                .font(.text(.footnote))
                .foregroundStyle(Theme.muted)
            }
        }
        .padding(24)
        .background(Theme.paper)
        .presentationDetents([.medium, .large])
    }

    private func point(icon: String, title: String, detail: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(Theme.accent)
                .frame(width: 24, height: 22)
            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(.text(.subheadline).weight(.medium))
                    .foregroundStyle(Theme.ink)
                Text(detail)
                    .font(.text(.footnote))
                    .foregroundStyle(Theme.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func request() async {
        requesting = true
        defer { requesting = false }
        let access = await PhotoLibrary.shared.request()
        dismiss()
        onFinish(access)
    }
}

/// Shown when access was denied: the only way back is the system settings page,
/// and pretending otherwise wastes the user's time.
struct PermissionDeniedView: View {
    let onClose: () -> Void

    var body: some View {
        VStack(spacing: 16) {
            Image(systemName: "photo.badge.exclamationmark")
                .font(.system(size: 30, weight: .light))
                .foregroundStyle(Theme.muted)
            Text("没有访问相册的权限")
                .font(.system(.headline))
                .foregroundStyle(Theme.ink)
            Text("你仍然可以点「从文件选择」逐次挑照片，只是每次都要重新选。")
                .font(.text(.footnote))
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)

            Button("打开系统设置") {
                guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
                UIApplication.shared.open(url)
            }
            .buttonStyle(.borderedProminent)
            .tint(Theme.accent)

            Button("知道了") { onClose() }
                .font(.text(.footnote))
                .foregroundStyle(Theme.muted)
        }
        .padding(24)
        .frame(maxWidth: .infinity)
        .background(Theme.paper)
        .presentationDetents([.height(300)])
    }
}
