/**
 * SVG refraction filter for `.liquid-glass`, mounted once by AppShell.
 *
 * Applied through `backdrop-filter: blur(...) url(#liquid-glass) saturate(...)`
 * (see index.css). The filter itself only displaces; the frost blur and tone
 * stay in CSS, *before* the url() reference. This split is deliberate, verified
 * in headless Chrome at DPR 1 and 2: CSS filter functions are DPR-aware, while
 * SVG primitives inside a backdrop-filter run in device-pixel space — an
 * internal feGaussianBlur renders at half strength on retina and can leak
 * unfiltered backdrop at the rim (hard rectangular seams). Displacing after
 * the blur also keeps the chromatic fringe from being smeared away.
 *
 * The displacement map is a capsule-shaped PNG generated from the shape's SDF:
 * R/G encode an outward push that peaks at the rim and decays to zero ~12px
 * inside, so the centre stays undistorted. feImage stretches it to whatever
 * box the filter runs on. Three passes at slightly different scales per RGB
 * channel, screen-blended back, produce the faint chromatic fringe real glass
 * shows at its edge.
 *
 * Chromium-only in practice: Safari rejects url() in backdrop-filter, so the
 * @supports gate in CSS leaves it on the plain blur fallback.
 */

const DISPLACEMENT_MAP =
  "data:image/png;base64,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";

/** Keep in sync with the `url(#…)` reference in index.css. */
export const LIQUID_GLASS_FILTER_ID = "liquid-glass";

export function LiquidGlassFilter() {
  return (
    <svg aria-hidden width="0" height="0" className="absolute">
      <defs>
        <filter
          id={LIQUID_GLASS_FILTER_ID}
          x="0"
          y="0"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={DISPLACEMENT_MAP}
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            result="map"
          />

          {/* Slightly different scales per channel → chromatic dispersion.
              18 is the sweet spot on photo content: clearly readable rim
              refraction without turning the backdrop into a funhouse mirror. */}
          <feDisplacementMap
            in="SourceGraphic"
            in2="map"
            scale="19.5"
            xChannelSelector="R"
            yChannelSelector="G"
            result="shiftR"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="map"
            scale="18"
            xChannelSelector="R"
            yChannelSelector="G"
            result="shiftG"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="map"
            scale="16.5"
            xChannelSelector="R"
            yChannelSelector="G"
            result="shiftB"
          />

          <feColorMatrix
            in="shiftR"
            type="matrix"
            values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="chanR"
          />
          <feColorMatrix
            in="shiftG"
            type="matrix"
            values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="chanG"
          />
          <feColorMatrix
            in="shiftB"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
            result="chanB"
          />
          <feBlend in="chanR" in2="chanG" mode="screen" result="rg" />
          <feBlend in="rg" in2="chanB" mode="screen" />
        </filter>
      </defs>
    </svg>
  );
}
