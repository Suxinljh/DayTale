import SwiftUI

struct EmptyStateView: View {
    let title: String
    let message: String

    var body: some View {
        VStack(spacing: 10) {
            Text(title)
                .font(.display(.title3))
                .foregroundStyle(Theme.ink)
            Text(message)
                .font(.text(.subheadline))
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 48)
        .padding(.horizontal, 24)
    }
}

struct ErrorStateView: View {
    let message: String
    let retry: () -> Void

    var body: some View {
        VStack(spacing: 14) {
            Text(message)
                .font(.text(.subheadline))
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
            Button("重试", action: retry)
                .buttonStyle(.bordered)
                .tint(Theme.accent)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 40)
        .padding(.horizontal, 24)
    }
}

struct SectionHeader: View {
    let title: String

    var body: some View {
        Text(title)
            .font(.text(.footnote))
            .tracking(1.2)
            .foregroundStyle(Theme.muted)
            .textCase(.uppercase)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct FilledButtonStyle: ButtonStyle {
    var enabled: Bool = true

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.text(.subheadline).weight(.semibold))
            .foregroundStyle(Theme.ink)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .background(enabled ? Theme.accent : Theme.muted.opacity(0.35))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .opacity(configuration.isPressed ? 0.82 : 1)
    }
}

struct FieldStyle: ViewModifier {
    func body(content: Content) -> some View {
        content
            .font(.text(.body))
            .foregroundStyle(Theme.ink)
            .padding(.horizontal, 14)
            .padding(.vertical, 13)
            .background(Theme.raised)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
    }
}

extension View {
    func field() -> some View {
        modifier(FieldStyle())
    }
}

/// Album/moment cover with the stacked first-photo treatment used on the Web.
struct CoverImage: View {
    let url: URL?
    var cornerRadius: CGFloat = Theme.corner

    var body: some View {
        RemoteImage(url: url)
            .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
    }
}

/// The checkmark a photo tile wears while its moment is being multi-selected.
/// Shared by the local and the cloud moment grids so the two read the same.
struct PhotoSelectionMark: View {
    let picked: Bool

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Color.black.opacity(picked ? 0 : 0.35)
            Image(systemName: picked ? "checkmark.circle.fill" : "circle")
                .font(.system(size: 20, weight: .semibold))
                .symbolRenderingMode(.palette)
                .foregroundStyle(
                    picked ? Theme.ink : Theme.ink.opacity(0.9),
                    picked ? Theme.accent : Color.black.opacity(0.35)
                )
                .padding(6)
        }
    }
}


/// Two-line description that opens in place. The hidden copy behind the visible
/// text measures whether anything is actually hidden, so a short blurb gets no
/// toggle and no extra row.
struct CollapsibleText: View {
    let text: String
    var lineLimit = 2
    var font: Font = .subheadline
    var color: Color = Theme.muted

    @State private var expanded = false
    @State private var truncated = false

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(text)
                .font(font)
                .foregroundStyle(color)
                .multilineTextAlignment(.leading)
                .lineLimit(expanded ? nil : lineLimit)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background {
                    ViewThatFits(in: .vertical) {
                        Text(text)
                            .font(font)
                            .preference(key: DescriptionOverflowKey.self, value: false)
                        Color.clear
                            .preference(key: DescriptionOverflowKey.self, value: true)
                    }
                    .hidden()
                }
                .onPreferenceChange(DescriptionOverflowKey.self) { overflow in
                    // While expanded the frame fits everything, so the measurement
                    // says "no overflow". Keeping the collapsed answer is what
                    // leaves a 收起 control on screen.
                    if !expanded { truncated = overflow }
                }
                .onTapGesture {
                    if truncated { toggle() }
                }

            if truncated {
                Button(expanded ? "收起" : "展开") {
                    toggle()
                }
                .font(.text(.caption))
                .foregroundStyle(Theme.accent)
                .buttonStyle(.plain)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func toggle() {
        withAnimation(.easeInOut(duration: 0.2)) { expanded.toggle() }
    }
}

private struct DescriptionOverflowKey: PreferenceKey {
    static var defaultValue = false

    static func reduce(value: inout Bool, nextValue: () -> Bool) {
        value = value || nextValue()
    }
}
