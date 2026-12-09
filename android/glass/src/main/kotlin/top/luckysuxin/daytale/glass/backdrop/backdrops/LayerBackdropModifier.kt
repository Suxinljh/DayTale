package top.luckysuxin.daytale.glass.backdrop.backdrops

import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.drawscope.ContentDrawScope
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.node.DrawModifierNode
import androidx.compose.ui.node.GlobalPositionAwareModifierNode
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.invalidateDraw
import androidx.compose.ui.platform.InspectorInfo
import top.luckysuxin.daytale.glass.GlassPatchRegistry
import top.luckysuxin.daytale.glass.backdrop.internal.recordLayer

/**
 * Records the host's content into [backdrop] and puts the frost on that layer.
 *
 * The `RenderEffect` has to be attached here, right after the record, rather than by
 * whoever replays the layer: mutations made to a layer after it was recorded are
 * dropped by this renderer, so a blur set at replay time never reaches the screen.
 */
fun Modifier.layerBackdrop(
    backdrop: LayerBackdrop,
    patches: GlassPatchRegistry? = null,
): Modifier = this then LayerBackdropElement(backdrop, patches)

private class LayerBackdropElement(
    val backdrop: LayerBackdrop,
    val patches: GlassPatchRegistry?,
) : ModifierNodeElement<LayerBackdropNode>() {

    override fun create(): LayerBackdropNode = LayerBackdropNode(backdrop, patches)

    override fun update(node: LayerBackdropNode) {
        if (node.backdrop != backdrop) {
            node.backdrop.layerCoordinates = null
            node.backdrop = backdrop
        }
        node.patches = patches
        node.invalidateDraw()
    }

    override fun InspectorInfo.inspectableProperties() {
        name = "layerBackdrop"
        properties["backdrop"] = backdrop
    }

    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is LayerBackdropElement) return false
        if (backdrop != other.backdrop) return false
        if (patches !== other.patches) return false
        return true
    }

    override fun hashCode(): Int = 31 * backdrop.hashCode() + (patches?.hashCode() ?: 0)
}

private class LayerBackdropNode(
    var backdrop: LayerBackdrop,
    var patches: GlassPatchRegistry?,
) : DrawModifierNode, GlobalPositionAwareModifierNode, Modifier.Node() {

    override fun ContentDrawScope.draw() {
        drawContent()
        val layer = backdrop.graphicsLayer
        recordLayer(this@LayerBackdropNode, layer) {
            backdrop.onDraw(this@draw)
        }
    }

    override fun onGloballyPositioned(coordinates: LayoutCoordinates) {
        if (coordinates.isAttached) {
            backdrop.layerCoordinates = coordinates
        }
    }

    override fun onDetach() {
        backdrop.layerCoordinates = null
    }
}
