package top.luckysuxin.daytale.glass

import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.ContentDrawScope
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.node.DrawModifierNode
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.invalidateDraw
import androidx.compose.ui.platform.InspectorInfo
import androidx.compose.ui.unit.toSize
import top.luckysuxin.daytale.glass.backdrop.backdrops.LayerBackdrop

/**
 * Paints each registered surface's slice of the host capture, *before* the chrome that
 * sits on top of it.
 *
 * Order is the whole point: the page is already drawn by the backdrop slot, the frost
 * has to land under the surface's veil and icons, and a surface cannot paint it
 * itself — a `RenderNode` replay ignores the canvas `translate` that would be needed
 * to line it up. Clipping in host space sidesteps the shift entirely.
 */
internal fun Modifier.glassPatches(
    registry: GlassPatchRegistry,
    backdrop: LayerBackdrop,
): Modifier = this then GlassPatchesElement(registry, backdrop)

private class GlassPatchesElement(
    val registry: GlassPatchRegistry,
    val backdrop: LayerBackdrop,
) : ModifierNodeElement<GlassPatchesNode>() {

    override fun create(): GlassPatchesNode = GlassPatchesNode(registry, backdrop)

    override fun update(node: GlassPatchesNode) {
        node.registry = registry
        node.backdrop = backdrop
        node.invalidateDraw()
    }

    override fun InspectorInfo.inspectableProperties() {
        name = "glassPatches"
        properties["registry"] = registry
    }

    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is GlassPatchesElement) return false
        return registry === other.registry && backdrop === other.backdrop
    }

    override fun hashCode(): Int = 31 * registry.hashCode() + backdrop.hashCode()
}

private class GlassPatchesNode(
    var registry: GlassPatchRegistry,
    var backdrop: LayerBackdrop,
) : DrawModifierNode, Modifier.Node() {

    private val path = Path()

    override fun ContentDrawScope.draw() {
        val layer = backdrop.graphicsLayer
        val host = backdrop.layerCoordinates
        if (host != null && host.isAttached) {
            registry.forEach { patch -> patch.draw(this, host, layer) }
        }
        drawContent()
    }

    private fun GlassPatch.draw(
        scope: ContentDrawScope,
        host: LayoutCoordinates,
        layer: androidx.compose.ui.graphics.layer.GraphicsLayer,
    ) {
        val coordinates = coordinates ?: return
        if (!coordinates.isAttached) return
        val shape = shape ?: return
        val size = coordinates.size
        if (size.width <= 0 || size.height <= 0) return
        val offset = host.localPositionOf(coordinates, androidx.compose.ui.geometry.Offset.Zero)
        val outline = shape.createOutline(size.toSize(), scope.layoutDirection, scope)
        path.reset()
        when (outline) {
            is Outline.Rectangle -> path.addRect(outline.rect)
            is Outline.Rounded -> path.addRoundRect(outline.roundRect)
            is Outline.Generic -> path.addPath(outline.path)
        }
        path.translate(offset)
        with(scope) {
            clipPath(path) { drawLayer(layer) }
        }
    }
}
