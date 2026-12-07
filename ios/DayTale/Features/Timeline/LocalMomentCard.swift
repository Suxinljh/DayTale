import SwiftData
import SwiftUI

/// Card for a moment that lives on this phone. Same silhouette as the cloud
/// card so the grid reads as one list, with a single badge telling the truth
/// about where the photos are (PRD §7.3-6).
struct LocalMomentCard: View {
    let record: MomentRecord

    @Environment(AppModel.self) private var app

    var body: some View {
        let sources = app.momentStore.coverSources(for: record)
        VStack(alignment: .leading, spacing: 0) {
            Color.clear
                .aspectRatio(1, contentMode: .fit)
                .overlay {
                    CoverStack(sources: sources)
                }
                .overlay(alignment: .topLeading) {
                    if !record.isBackedUp {
                        Label("仅本机", systemImage: "iphone")
                            .font(.system(size: 9, weight: .medium))
                            .foregroundStyle(Theme.ink)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 4)
                            .background(.black.opacity(0.45), in: Capsule())
                            .padding(8)
                    }
                }

            Text(Format.eventDate(record.eventDate))
                .font(.system(size: 10))
                .tracking(1.4)
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
                .padding(.top, 11)

            Text(record.title)
                .font(.system(size: 17))
                .tracking(-0.2)
                .foregroundStyle(Theme.ink)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
                .padding(.top, 5)

            Text("\(app.momentStore.refs(momentLocalId: record.localId).count) 张照片")
                .font(.system(size: 11))
                .foregroundStyle(Theme.muted)
                .padding(.top, 6)
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }
}
