import SwiftUI

/// Local image cache, promoted from a settings row to its own screen so the two
/// budgets can be read (and cleared) without crowding the list. Mirrors the
/// Web's cache section copy: only this device's copies go away.
struct CacheView: View {
    @State private var usage = DiskUsage()
    @State private var isConfirmingClear = false
    @State private var message: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("共 \(Format.bytes(usage.total))")
                    .font(.footnote.monospacedDigit())
                    .foregroundStyle(Theme.muted)
                    .padding(.horizontal, 4)

                cacheCard("缩略图", Format.bytes(usage.thumbnails), note: "浏览时下载的小图")
                cacheCard("原图", Format.bytes(usage.originals), note: "看原图时留下的副本")

                Text("只删除这台设备上的副本，云端照片和相册不受影响。")
                    .font(.caption)
                    .foregroundStyle(Theme.muted)
                    .padding(.horizontal, 4)

                if let message {
                    Text(message)
                        .font(.caption)
                        .foregroundStyle(Theme.muted)
                        .padding(.horizontal, 4)
                }
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 32)
        }
        .background(Theme.paper)
        .navigationTitle("本地缓存")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { usage = ImagePipeline.shared.diskUsage() }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("清理") { isConfirmingClear = true }
                    .tint(Theme.accent)
                    .disabled(usage.total == 0)
            }
        }
        .confirmationDialog(
            "清理本地缓存？",
            isPresented: $isConfirmingClear,
            titleVisibility: .visible
        ) {
            Button("清理", role: .destructive) { clearCache() }
            Button("取消", role: .cancel) {}
        } message: {
            Text("只删除手机上的缓存文件，云端照片不受影响。")
        }
    }

    private func cacheCard(_ title: String, _ size: String, note: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.subheadline)
                .foregroundStyle(Theme.ink)
            Text(size)
                .font(.system(.title3, design: .default).weight(.semibold).monospacedDigit())
                .foregroundStyle(Theme.ink)
            Text(note)
                .font(.caption2)
                .foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Theme.raised)
        .clipShape(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous))
    }

    private func clearCache() {
        let freed = usage.total
        ImagePipeline.shared.reset()
        usage = ImagePipeline.shared.diskUsage()
        message = freed > 0
            ? "已清理 \(Format.bytes(freed))，下拉或重新进入可继续浏览。"
            : "缓存已经是空的。"
    }
}
