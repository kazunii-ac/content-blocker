(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.CB = root.CB || {};
  root.CB.geometry = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function rectFromEdges(left, top, right, bottom) {
    const width = right - left;
    const height = bottom - top;
    if (!(width > 0) || !(height > 0)) return null;
    return { left, top, right, bottom, width, height };
  }

  function normalizeRect(rect) {
    if (!rect) return null;
    const left = Number(rect.left);
    const top = Number(rect.top);
    const right = rect.right != null ? Number(rect.right) : left + Number(rect.width);
    const bottom = rect.bottom != null ? Number(rect.bottom) : top + Number(rect.height);
    if (![left, top, right, bottom].every(Number.isFinite)) return null;
    return rectFromEdges(left, top, right, bottom);
  }

  function intersectRect(a, b) {
    const ra = normalizeRect(a);
    const rb = normalizeRect(b);
    if (!ra || !rb) return null;
    return rectFromEdges(
      Math.max(ra.left, rb.left),
      Math.max(ra.top, rb.top),
      Math.min(ra.right, rb.right),
      Math.min(ra.bottom, rb.bottom)
    );
  }

  function rectArea(rect) {
    const r = normalizeRect(rect);
    return r ? r.width * r.height : 0;
  }

  function rectsAlmostEqual(a, b, epsilon) {
    const ra = normalizeRect(a);
    const rb = normalizeRect(b);
    const eps = epsilon == null ? 0.5 : epsilon;
    if (!ra || !rb) return false;
    return (
      Math.abs(ra.left - rb.left) <= eps &&
      Math.abs(ra.top - rb.top) <= eps &&
      Math.abs(ra.right - rb.right) <= eps &&
      Math.abs(ra.bottom - rb.bottom) <= eps
    );
  }

  function unionAreaApprox(rects) {
    if (!rects || rects.length === 0) return 0;
    if (rects.length === 1) return rectArea(rects[0]);
    let area = 0;
    const seen = [];
    for (let i = 0; i < rects.length; i += 1) {
      const current = normalizeRect(rects[i]);
      if (!current) continue;
      let duplicate = false;
      for (let j = 0; j < seen.length; j += 1) {
        if (rectsAlmostEqual(current, seen[j], 0.5)) {
          duplicate = true;
          break;
        }
      }
      if (!duplicate) {
        seen.push(current);
        area += rectArea(current);
      }
    }
    return area;
  }

  function viewportRect(width, height) {
    return rectFromEdges(0, 0, width, height);
  }

  function expandRect(rect, padding) {
    const r = normalizeRect(rect);
    if (!r) return null;
    const p = Number(padding) || 0;
    return rectFromEdges(r.left - p, r.top - p, r.right + p, r.bottom + p);
  }

  function rectsOverlap(a, b) {
    return Boolean(intersectRect(a, b));
  }

  return {
    normalizeRect,
    intersectRect,
    rectArea,
    rectsAlmostEqual,
    unionAreaApprox,
    viewportRect,
    expandRect,
    rectsOverlap,
    rectFromEdges,
  };
});
