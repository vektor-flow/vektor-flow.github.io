import {nativeOutlineRings} from './vf-native-plot-labels.mjs';
import {unionOutlines} from './vf-selection-outline.mjs';

// Public geometry observation for the current native label layer. Layout/caret/
// hit rectangles remain separate. No typesetter, host font, raster tracing,
// bounding-box substitute or inferred TeX segmentation can enter this path.
export function nativeGlyphSelectionContours(outlines, {
  elementIds, gap = 4, width = 2, pixelRatio = 1, toleranceDevice = 0.125,
  maxInstances = 100000, clip = null,
} = {}) {
  if (!Array.isArray(outlines) || !Number.isSafeInteger(maxInstances) || maxInstances < 1 ||
      outlines.length > maxInstances || !Number.isFinite(gap) || gap < 0 ||
      !Number.isFinite(width) || width <= 0 || !Number.isFinite(pixelRatio) || pixelRatio <= 0 ||
      !Number.isFinite(toleranceDevice) || toleranceDevice <= 0)
    throw new TypeError('Native selection requires bounded physical outlines and CSS stroke dimensions');
  if (elementIds !== undefined && (!Array.isArray(elementIds) ||
      elementIds.some(id => typeof id !== 'string' || !id.length)))
    throw new TypeError('Native selection requires actual issued element identities');
  const selected = elementIds === undefined ? null : new Set(elementIds);
  const clipping = clip === null ? null : structuredClone(clip);
  const regions = [], provenance = [];
  // All source geometry is snapshotted before union/dilation. A later in-place
  // camera/text edit cannot alter an already returned selection observation.
  for (const outline of outlines) {
    const origin = outline?.provenance;
    if (selected && !selected.has(origin?.elementId)) continue;
    if (!origin?.engineIdentity || !origin.resourceIdentity || !origin.elementId ||
        !outline.physicalIdentity || outline.fillRule !== 'nonzero')
      throw new TypeError('Current native glyph/rule resource identity and nonzero fill required');
    const commands = outline.commands?.map(command => [...command]);
    const matrix = outline.matrix && [...outline.matrix];
    if (!commands || !matrix || matrix.length !== 6 || !matrix.every(Number.isFinite))
      throw new TypeError('Complete native contour placement required');
    // Matrices already place the physical path in CSS coordinates, including
    // camera, native baseline flip, glyph scale and accepted frame animation.
    // DPR changes flattening accuracy only; gap/width are applied once in CSS.
    const rings = nativeOutlineRings(commands, matrix, {tolerance:toleranceDevice / pixelRatio});
    if (rings.length) regions.push({rings, fillRule:'nonzero', clip:clipping});
    provenance.push(structuredClone({physicalIdentity:outline.physicalIdentity, origin, matrix}));
  }
  const options = {tolerance:toleranceDevice / pixelRatio};
  const outer = unionOutlines(regions, {...options, padding:gap + width});
  const inner = unionOutlines(regions, {...options, padding:gap});
  // Union each dilation BEFORE subtracting. Combined even-odd rings represent
  // outer-minus-inner, preserving counters/disconnected native components and
  // removing seams between neighbouring selected glyphs.
  const rings = [...outer, ...inner];
  const path = rings.map(ring => ring.length ? 'M' + ring.map(p => p.join(' ')).join('L') + 'Z' : '').join('');
  return Object.freeze({schema:'vektor-flow/native-glyph-selection-contours/1',
    coordinateSpace:'css-pixel', fillRule:'evenodd', gap, width, pixelRatio,
    toleranceDevice, clip:clipping, rings, path, provenance, nativeInstances:provenance.length,
    source:'native-physical-glyph-and-rule-contours', boundsAreVisualSelection:false});
}

export async function nativeWindowSelectionContours(VfDisplay, windowId, options) {
  if (typeof VfDisplay?.nativeLabelFrameSourcesAsync !== 'function')
    throw new TypeError('Current native label completion/source-contour SDK required');
  return nativeGlyphSelectionContours(await VfDisplay.nativeLabelFrameSourcesAsync(windowId), options);
}
