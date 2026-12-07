import Foundation

/// One row in an album timeline, whichever side of the backup line it lives on.
///
/// The server's cursor orders moments by `(eventDate, sortOrder, createdAt, id)`
/// and this keeps the identical tuple, so a local moment lands exactly where it
/// would have landed had it been uploaded (PRD §4.2-5). Local rows use their
/// creation time and a sortOrder of 0.
enum TimelineEntry: Identifiable {
    case local(MomentRecord)
    case remote(MomentSummary)

    var id: String {
        switch self {
        case let .local(record): return "local:\(record.localId)"
        case let .remote(moment): return "remote:\(moment.id)"
        }
    }

    /// Same key the worker sorts on. Compared as a tuple so the merge is a plain
    /// ordered walk instead of a re-sort on every page.
    var sortKey: (String, Int, Int64, String) {
        switch self {
        case let .local(record):
            return (record.eventDate, record.sortOrder, Int64(record.createdAt.timeIntervalSince1970 * 1000), record.localId)
        case let .remote(moment):
            return (moment.eventDate, 0, moment.createdAt, moment.id)
        }
    }

    var title: String {
        switch self {
        case let .local(record): return record.title
        case let .remote(moment): return moment.title
        }
    }

    /// `YYYY-MM-DD` on both sides, which is why the two lists can share one sort.
    var eventDate: String {
        switch self {
        case let .local(record): return record.eventDate
        case let .remote(moment): return moment.eventDate
        }
    }

    var isLocalOnly: Bool {
        switch self {
        case let .local(record): return record.remoteMomentId == nil
        case .remote: return false
        }
    }
}

extension TimelineEntry {
    /// Merges the local moments of one album into the server page.
    ///
    /// A local record whose `remoteMomentId` matches a server moment replaces it:
    /// the twin may hold photos that are not backed up yet, so it is the more
    /// truthful view. Without this, appending to a cloud moment would show the
    /// same moment twice.
    static func merge(local: [MomentRecord], remote: [MomentSummary]) -> [TimelineEntry] {
        let covered = Set(local.compactMap(\.remoteMomentId))
        let localEntries = local
            .map(TimelineEntry.local)
            .sorted { $0.sortKey < $1.sortKey }
        let remoteEntries = remote
            .filter { !covered.contains($0.id) }
            .map(TimelineEntry.remote)

        var merged: [TimelineEntry] = []
        merged.reserveCapacity(localEntries.count + remoteEntries.count)
        var left = 0
        var right = 0
        while left < localEntries.count, right < remoteEntries.count {
            if localEntries[left].sortKey <= remoteEntries[right].sortKey {
                merged.append(localEntries[left])
                left += 1
            } else {
                merged.append(remoteEntries[right])
                right += 1
            }
        }
        merged.append(contentsOf: localEntries[left...])
        merged.append(contentsOf: remoteEntries[right...])
        return merged
    }
}
