import SwiftUI
import UIKit

/// A horizontal film whose scrolling belongs to UIKit.
///
/// SwiftUI's `ScrollTargetBehavior` only *proposes* a landing: the system coasts
/// on its own curve first and the behaviour re-aims afterwards, which reads as a
/// loose, rubber-bandy film — a light flick still travels, and a hard one
/// overshoots and is dragged back. UIKit exposes the moment that actually
/// decides the landing, `scrollViewWillEndDragging(_:withVelocity:targetContentOffset:)`,
/// plus a deceleration rate. That is what the reference carousels
/// (`CenteredCollectionView`, `SnappingLayout`) use, and it parks the film
/// before the system starts coasting instead of after it has overshot.
///
/// Everything else stays analytic: each frame's size comes from its own cover
/// ratio, the end pads are half of whatever the end frame does not cover, and
/// depth is a function of the distance from the middle — the same three rules as
/// before, only enforced by a scroll view that can actually be told where to
/// stop.
struct FilmReel<Item: Identifiable, Cell: View>: UIViewRepresentable where Item.ID == String {
    let items: [Item]
    /// Cover ratio (width / height) per item, parallel to `items`.
    let ratios: [CGFloat]
    /// Share of the film's width a frame may use: the whole width in landscape,
    /// ~70% in portrait so the neighbours keep a slice each.
    let widthFraction: CGFloat
    let height: CGFloat
    let gap: CGFloat
    /// The centred frame. Written back while the finger moves, read when the
    /// page asks for a frame (opening, inserting, rotating).
    @Binding var focus: String?
    /// One SwiftUI subtree per frame.
    @ViewBuilder let cell: (Item) -> Cell

    func makeCoordinator() -> Coordinator {
        Coordinator(parent: self)
    }

    func makeUIView(context: Context) -> ReelView {
        let layout = FilmReelLayout()
        let view = ReelView(frame: .zero, collectionViewLayout: layout)
        view.backgroundColor = .clear
        view.showsHorizontalScrollIndicator = false
        // The film is a page surface, not a scrolling document: no automatic
        // safe-area inset, or the first frame's pad would be eaten at the edge.
        view.contentInsetAdjustmentBehavior = .never
        view.decelerationRate = .fast
        view.alwaysBounceHorizontal = true
        view.dataSource = context.coordinator
        view.delegate = context.coordinator
        view.register(FilmReelCell.self, forCellWithReuseIdentifier: FilmReelCell.reuseIdentifier)
        view.onLayout = { [weak coordinator = context.coordinator] in
            coordinator?.didLayout()
        }
        context.coordinator.view = view
        context.coordinator.layout = layout
        return view
    }

    func updateUIView(_ view: ReelView, context: Context) {
        context.coordinator.parent = self
        context.coordinator.reload()
    }

    final class Coordinator: NSObject, UICollectionViewDataSource, UICollectionViewDelegateFlowLayout {
        var parent: FilmReel
        weak var view: ReelView?
        weak var layout: FilmReelLayout?

        private var ids: [String] = []
        private var sizes: [CGSize] = []
        private var lastWidth: CGFloat = 0
        /// True while the film is being parked by the page, so a landing cannot
        /// be mistaken for a gesture and reported back.
        private var isParking = false

        init(parent: FilmReel) {
            self.parent = parent
        }

        // MARK: Data

        func numberOfSections(in collectionView: UICollectionView) -> Int { 1 }

        func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int {
            ids.count
        }

        func collectionView(
            _ collectionView: UICollectionView,
            layout collectionViewLayout: UICollectionViewLayout,
            sizeForItemAt indexPath: IndexPath
        ) -> CGSize {
            sizes.indices.contains(indexPath.item) ? sizes[indexPath.item] : .zero
        }

        func collectionView(
            _ collectionView: UICollectionView,
            cellForItemAt indexPath: IndexPath
        ) -> UICollectionViewCell {
            let cell = collectionView.dequeueReusableCell(
                withReuseIdentifier: FilmReelCell.reuseIdentifier,
                for: indexPath
            )
            guard let reelCell = cell as? FilmReelCell,
                  parent.items.indices.contains(indexPath.item) else { return cell }
            var config = UIHostingConfiguration { [parent] in
                parent.cell(parent.items[indexPath.item])
            }
            // The frame draws its own rounded plate; hosting margins would
            // shrink it and break the widths the snap aims at.
            config = config.margins(.all, 0)
            reelCell.contentConfiguration = config
            return cell
        }

        // MARK: Geometry

        /// Recompute the frames from the film's own width, then park.
        func reload() {
            guard let view, view.bounds.width > 0 else { return }
            let newIds = parent.items.map(\.id)
            let newSizes = parent.items.enumerated().map { index, _ -> CGSize in
                let ratio = parent.ratios.indices.contains(index) ? parent.ratios[index] : 1
                return filmFrameSize(
                    ratio: ratio,
                    height: parent.height,
                    maxWidth: (view.bounds.width * parent.widthFraction).rounded()
                )
            }
            let changed = newIds != ids || newSizes != sizes
            ids = newIds
            sizes = newSizes
            guard changed else {
                parkIfNeeded(animated: false)
                return
            }
            layout?.sizes = newSizes
            layout?.gap = parent.gap
            view.reloadData()
            view.layoutIfNeeded()
            parkIfNeeded(animated: false)
            applyDepth()
        }

        /// Run after every real layout: a width change (rotation, a cover ratio
        /// landing, the page finishing its first measurement) re-frames the
        /// covers, so the centred frame has to be parked on its new width.
        func didLayout() {
            guard let view else { return }
            if view.bounds.width != lastWidth {
                lastWidth = view.bounds.width
                reload()
            }
            applyDepth()
        }

        private var centredIndex: Int {
            guard let view, let layout else { return 0 }
            return filmSnapIndex(
                centers: layout.centers,
                aim: view.contentOffset.x + view.bounds.width / 2,
                releasedAt: nil,
                velocity: 0
            ) ?? 0
        }

        /// Centre a frame, clamped to the content. The end pads make the first
        /// and last frame reach the middle exactly, so the clamp only ever bites
        /// on bounce, never on a real frame.
        func park(_ index: Int, animated: Bool) {
            guard let view, let layout else { return }
            let centers = layout.centers
            guard centers.indices.contains(index), view.bounds.width > 0 else { return }
            let x = centers[index] - view.bounds.width / 2
            let maxX = max(view.contentSize.width - view.bounds.width, 0)
            let target = min(max(x, 0), maxX)
            guard abs(view.contentOffset.x - target) > 0.5 else { return }
            isParking = true
            view.setContentOffset(CGPoint(x: target, y: 0), animated: animated)
            isParking = false
            applyDepth()
        }

        /// The page's request wins, but a finger always outranks it: parking
        /// mid-gesture is what made the old film fight its own scrolling.
        func parkIfNeeded(animated: Bool) {
            guard let view, let layout else { return }
            guard !view.isDragging, !view.isDecelerating, !view.isTracking else { return }
            let index: Int
            if let focus = parent.focus, let match = ids.firstIndex(of: focus) {
                index = match
            } else {
                index = centredIndex
            }
            park(index, animated: animated)
        }

        // MARK: Scrolling

        func scrollViewDidScroll(_ scrollView: UIScrollView) {
            applyDepth()
            guard !isParking, let view, let layout else { return }
            let middle = view.contentOffset.x + view.bounds.width / 2
            let index = filmSnapIndex(centers: layout.centers, aim: middle, releasedAt: nil, velocity: 0) ?? 0
            guard ids.indices.contains(index) else { return }
            let id = ids[index]
            guard parent.focus != id else { return }
            parent.focus = id
        }

        /// Depth is the web film's curve — the same exponential falloff the two
        /// strips already shared — read off the distance from the middle, so a
        /// landscape viewport at full scale and a portrait one at 70% cannot
        /// drift apart.
        func applyDepth() {
            guard let view, let layout else { return }
            let middle = view.contentOffset.x + view.bounds.width / 2
            for cell in view.visibleCells {
                guard let indexPath = view.indexPath(for: cell),
                      let center = layout.center(at: indexPath.item) else { continue }
                let distance = abs(center - middle)
                let fall = MomentStrip.falloff(distance: distance)
                guard abs(fall.scale - 1) > 0.0005 || cell.transform != .identity else {
                    cell.alpha = 1
                    continue
                }
                // Pull toward the middle by half the painted shrink, as on web:
                // a plain scale would open the inner gutters.
                let pull = (1 - fall.scale) * cell.bounds.width / 2 * (center < middle ? 1 : -1)
                cell.transform = CGAffineTransform(translationX: pull, y: 0)
                    .scaledBy(x: fall.scale, y: fall.scale)
                cell.alpha = fall.opacity
            }
        }
    }
}

/// One frame. SwiftUI content lives inside; the cell itself only carries reuse.
final class FilmReelCell: UICollectionViewCell {
    static let reuseIdentifier = "film-reel-frame"

    override func prepareForReuse() {
        super.prepareForReuse()
        contentConfiguration = nil
        transform = .identity
        alpha = 1
    }
}

/// A collection view that reports every real layout, so the film can re-park
/// when a frame's width changes under it.
final class ReelView: UICollectionView {
    var onLayout: (() -> Void)?

    override func layoutSubviews() {
        super.layoutSubviews()
        onLayout?()
    }
}

/// Lays the frames out by their own widths and decides where a flick lands.
///
/// `targetContentOffset(forProposedContentOffset:withVelocity:)` is the same
/// entry point `CenteredCollectionView` and `SnappingLayout` use: take the frame
/// nearest the projected landing, then — when the flick has real speed — make
/// sure the film moves at least one frame *in the direction the finger went* and
/// never backwards. A distance budget cannot express "one frame per flick"
/// because a frame's width depends on its cover.
final class FilmReelLayout: UICollectionViewFlowLayout {
    var sizes: [CGSize] = [] {
        didSet {
            if sizes != oldValue { invalidateLayout() }
        }
    }
    var gap: CGFloat = 4 {
        didSet {
            if gap != oldValue { invalidateLayout() }
        }
    }
    override func prepare() {
        super.prepare()
        scrollDirection = .horizontal
        minimumLineSpacing = gap
        minimumInteritemSpacing = 0
        guard let collectionView, let first = sizes.first, let last = sizes.last else {
            sectionInset = .zero
            return
        }
        let viewport = collectionView.bounds.width
        sectionInset = UIEdgeInsets(
            top: 0,
            left: max((viewport - first.width) / 2, 0),
            bottom: 0,
            right: max((viewport - last.width) / 2, 0)
        )
    }

    /// Frame centres in content coordinates, in order.
    var centers: [CGFloat] {
        (0..<sizes.count).compactMap { center(at: $0) }
    }

    func center(at index: Int) -> CGFloat? {
        let attributes = layoutAttributesForItem(at: IndexPath(item: index, section: 0))
        return attributes?.center.x
    }

    override func targetContentOffset(
        forProposedContentOffset proposed: CGPoint,
        withScrollingVelocity velocity: CGPoint
    ) -> CGPoint {
        guard let collectionView, !sizes.isEmpty else { return proposed }
        let viewport = collectionView.bounds.width
        let centers = centers
        guard !centers.isEmpty else { return proposed }

        // One rule, shared with the tests: nearest frame, then at least one
        // frame in the direction the finger went and never backwards.
        let landed = filmSnapIndex(
            centers: centers,
            aim: proposed.x + viewport / 2,
            releasedAt: collectionView.contentOffset.x + viewport / 2,
            velocity: velocity.x
        ) ?? 0
        let x = centers[landed] - viewport / 2
        let maxX = max(collectionView.contentSize.width - viewport, 0)
        return CGPoint(x: min(max(x, 0), maxX), y: proposed.y)
    }
}
