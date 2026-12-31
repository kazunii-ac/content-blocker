(function (root) {
  'use strict';
  root.CB = root.CB || {};

  const HOST_ATTR = 'data-contents-blocker-host';
  const MIN_SIZE = 8;
  const VIEWPORT_COVER_RATIO = 0.8;

  function isExtensionNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.hasAttribute && (node.hasAttribute(HOST_ATTR) || node.hasAttribute('data-contents-blocker-veil') || node.hasAttribute('data-contents-blocker-wrap'))) {
      return true;
    }
    return Boolean(
      node.closest &&
        node.closest('[data-contents-blocker-host], [data-contents-blocker-veil], [data-contents-blocker-wrap]')
    );
  }

  function isForbiddenRoot(el) {
    const tag = el.tagName;
    return tag === 'HTML' || tag === 'BODY' || tag === 'MAIN' || tag === 'ARTICLE';
  }

  function isHiddenElement(el, win) {
    if (!el || el.nodeType !== 1) return true;
    if (el.hidden) return true;
    let current = el;
    while (current && current.nodeType === 1) {
      let style;
      try {
        style = win.getComputedStyle(current);
      } catch (err) {
        return true;
      }
      if (!style) return true;
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
        return true;
      }
      if (current !== el && parseFloat(style.opacity) === 0) return true;
      if (current === el && parseFloat(style.opacity) === 0) return true;
      current = current.parentElement;
    }
    return false;
  }

  function hasBackgroundImage(el, win) {
    try {
      const bg = win.getComputedStyle(el).backgroundImage;
      return Boolean(bg && bg !== 'none');
    } catch (err) {
      return false;
    }
  }

  function hasRenderableContent(el, win) {
    const tag = el.tagName;
    if (
      tag === 'IMG' ||
      tag === 'IFRAME' ||
      tag === 'CANVAS' ||
      tag === 'VIDEO' ||
      tag === 'SVG' ||
      tag === 'PICTURE' ||
      tag === 'OBJECT' ||
      tag === 'EMBED' ||
      tag === 'IMAGE'
    ) {
      return true;
    }
    if (el.querySelector('img,iframe,canvas,video,svg,picture,object,embed')) return true;
    if (hasBackgroundImage(el, win)) return true;
    const descendants = el.querySelectorAll('*');
    const limit = Math.min(descendants.length, 40);
    for (let i = 0; i < limit; i += 1) {
      if (hasBackgroundImage(descendants[i], win)) return true;
    }
    const text = String(el.innerText || el.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (text.length > 0) return true;
    if (el.querySelector('input,button,textarea,select')) return true;
    return false;
  }

  function querySafe(doc, selector) {
    try {
      return Array.prototype.slice.call(doc.querySelectorAll(selector));
    } catch (err) {
      return [];
    }
  }

  function isYahooClickUrl(value) {
    const href = String(value || '');
    return href.indexOf('https://apm.yahoo.co.jp/rd?ep=') === 0 || href.indexOf('http://apm.yahoo.co.jp/rd?ep=') === 0;
  }

  function promoteAdFrame(el, win) {
    let current = el;
    let rect = current.getBoundingClientRect();
    while (current.parentElement) {
      const parent = current.parentElement;
      if (isForbiddenRoot(parent) || isExtensionNode(parent)) break;
      if (parent === win.document.body || parent === win.document.documentElement) break;
      const parentRect = parent.getBoundingClientRect();
      const similar =
        Math.abs(parentRect.width - rect.width) <= 24 &&
        Math.abs(parentRect.height - rect.height) <= 24;
      if (!similar) break;
      current = parent;
      rect = parentRect;
    }
    return current;
  }

  function collectYahooFrames(doc) {
    const found = [];
    const iframes = doc.querySelectorAll('iframe');
    for (let i = 0; i < iframes.length; i += 1) {
      const iframe = iframes[i];
      const id = iframe.id || '';
      if (id.indexOf('yads_') === 0 || id.indexOf('yads-') === 0 || id === 'GDN_ad_frame') {
        found.push(iframe);
        continue;
      }
      try {
        const frameDoc = iframe.contentDocument;
        if (frameDoc && frameDoc.querySelector('a[href^="https://apm.yahoo.co.jp/rd?ep="], a[href^="http://apm.yahoo.co.jp/rd?ep="]')) {
          found.push(iframe);
        }
      } catch (err) {
        /* cross-origin frames stay outer-only and are ignored unless identified by id */
      }
    }
    return found;
  }

  function collectRawCandidates(doc, selectors) {
    const found = [];
    const seen = new Set();
    function add(el) {
      if (!el || seen.has(el)) return;
      seen.add(el);
      found.push(el);
    }
    for (let i = 0; i < selectors.length; i += 1) {
      const nodes = querySafe(doc, selectors[i]);
      for (let j = 0; j < nodes.length; j += 1) add(nodes[j]);
    }
    const yahooFrames = collectYahooFrames(doc);
    for (let i = 0; i < yahooFrames.length; i += 1) add(yahooFrames[i]);
    return found;
  }

  function filterCandidates(elements, win) {
    const kept = [];
    for (let i = 0; i < elements.length; i += 1) {
      const el = elements[i];
      if (!el || el.nodeType !== 1) continue;
      if (isExtensionNode(el) || isForbiddenRoot(el)) continue;
      if (isHiddenElement(el, win)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < MIN_SIZE || rect.height < MIN_SIZE) continue;
      if (!hasRenderableContent(el, win)) continue;
      kept.push(el);
    }
    return kept;
  }

  function keepOutermost(elements) {
    return elements.filter(function (el) {
      for (let i = 0; i < elements.length; i += 1) {
        const other = elements[i];
        if (other !== el && other.contains(el)) return false;
      }
      return true;
    });
  }

  function looksLikeCloseControl(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    const role = (el.getAttribute('role') || '').toLowerCase();
    const aria = (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '');
    const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
    const ident = ((el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '')).toLowerCase();
    const label = (aria + ' ' + text).toLowerCase();
    const named =
      /閉じる|閉じて|close|dismiss|skip|スキップ|とじる/.test(label) ||
      /(?:^|[\s_-])(close|dismiss|skip|ad-close|btn-close)(?:$|[\s_-])/.test(ident);
    const glyph = text === '×' || text === '✕' || text === '✖' || text === 'x' || text === 'X';
    if (!(named || glyph)) return false;
    if (tag === 'BUTTON' || tag === 'A' || role === 'button' || named || glyph) {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      if (rect.width > 96 || rect.height > 96) return named && rect.width <= 160 && rect.height <= 64;
      return true;
    }
    return false;
  }

  function collectCloseControls(ad, win) {
    const geometry = root.CB.geometry;
    const adRect = ad.getBoundingClientRect();
    const searchRoot = ad.parentElement || ad;
    const pool = [];
    const local = searchRoot.querySelectorAll('button,a,[role="button"],[aria-label],[title],span,div');
    for (let i = 0; i < local.length; i += 1) pool.push(local[i]);
    if (ad.parentElement && ad.parentElement.parentElement) {
      const outer = ad.parentElement.parentElement.querySelectorAll(
        'button,a,[role="button"],[aria-label],[title]'
      );
      for (let i = 0; i < outer.length; i += 1) pool.push(outer[i]);
    }
    const controls = [];
    const seen = new Set();
    const near = geometry.expandRect(adRect, 48);
    for (let i = 0; i < pool.length; i += 1) {
      const el = pool[i];
      if (seen.has(el) || el === ad || ad.contains(el) && !looksLikeCloseControl(el)) continue;
      if (isExtensionNode(el) || isHiddenElement(el, win)) continue;
      if (!looksLikeCloseControl(el)) continue;
      const rect = el.getBoundingClientRect();
      if (!geometry.rectsOverlap(near, rect) && !ad.contains(el)) continue;
      seen.add(el);
      controls.push(el);
    }
    return controls;
  }

  function clipRectToVisible(el, win, geometry) {
    let clip = geometry.viewportRect(win.innerWidth, win.innerHeight);
    let current = el;
    let rect = geometry.intersectRect(el.getBoundingClientRect(), clip);
    if (!rect) return null;
    current = el.parentElement;
    while (current && current !== win.document.documentElement) {
      let style;
      try {
        style = win.getComputedStyle(current);
      } catch (err) {
        break;
      }
      const overflowX = style.overflowX;
      const overflowY = style.overflowY;
      const clips =
        overflowX === 'hidden' ||
        overflowX === 'scroll' ||
        overflowX === 'auto' ||
        overflowX === 'clip' ||
        overflowY === 'hidden' ||
        overflowY === 'scroll' ||
        overflowY === 'auto' ||
        overflowY === 'clip';
      if (clips) {
        const box = current.getBoundingClientRect();
        const clipped = geometry.intersectRect(rect, box);
        if (!clipped) return null;
        rect = clipped;
      }
      current = current.parentElement;
    }
    return geometry.intersectRect(rect, clip);
  }

  function uniqueByRect(items, geometry) {
    const unique = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      let dup = false;
      for (let j = 0; j < unique.length; j += 1) {
        if (item.visible && unique[j].visible && geometry.rectsAlmostEqual(item.visible, unique[j].visible, 1)) {
          dup = true;
          break;
        }
        if (
          !item.visible &&
          !unique[j].visible &&
          geometry.rectsAlmostEqual(item.raw, unique[j].raw, 1)
        ) {
          dup = true;
          break;
        }
      }
      if (!dup) unique.push(item);
    }
    return unique;
  }

  function detectAds(doc, win, selectors) {
    const geometry = root.CB.geometry;
    const raw = collectRawCandidates(doc, selectors).map(function (el) {
      if (!el || el.nodeType !== 1) return el;
      if (el.tagName === 'IFRAME' || (el.tagName === 'A' && isYahooClickUrl(el.getAttribute('href')))) {
        return promoteAdFrame(el, win);
      }
      return el;
    });
    const filtered = keepOutermost(filterCandidates(raw, win));
    const records = [];
    for (let i = 0; i < filtered.length; i += 1) {
      const el = filtered[i];
      const rawRect = geometry.normalizeRect(el.getBoundingClientRect());
      const visible = clipRectToVisible(el, win, geometry);
      const controls = collectCloseControls(el, win);
      const holes = [];
      if (visible) holes.push(visible);
      for (let c = 0; c < controls.length; c += 1) {
        const controlVisible = clipRectToVisible(controls[c], win, geometry);
        if (controlVisible) holes.push(controlVisible);
      }
      records.push({
        element: el,
        raw: rawRect,
        visible: visible,
        holes: holes,
        controls: controls,
      });
    }
    const unique = uniqueByRect(records, geometry);
    const viewportArea = Math.max(1, win.innerWidth * win.innerHeight);
    let coversTooMuch = false;
    for (let i = 0; i < unique.length; i += 1) {
      if (unique[i].visible && geometry.rectArea(unique[i].visible) / viewportArea > VIEWPORT_COVER_RATIO) {
        coversTooMuch = true;
        break;
      }
    }
    const visibleCount = unique.filter(function (item) {
      return Boolean(item.visible);
    }).length;
    return {
      records: unique,
      visibleCount: visibleCount,
      coversTooMuch: coversTooMuch,
    };
  }

  function snapshotRects(records) {
    return records.map(function (item) {
      const r = item.element.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height].join(',');
    });
  }

  function adsAreAnimating(records) {
    for (let i = 0; i < records.length; i += 1) {
      const el = records[i].element;
      try {
        if (typeof el.getAnimations === 'function') {
          const anims = el.getAnimations({ subtree: true });
          for (let a = 0; a < anims.length; a += 1) {
            if (anims[a].playState === 'running') return true;
          }
        }
      } catch (err) {
        return true;
      }
      let current = el;
      while (current && current.nodeType === 1) {
        try {
          if (typeof current.getAnimations === 'function') {
            const anims = current.getAnimations();
            for (let a = 0; a < anims.length; a += 1) {
              if (anims[a].playState === 'running') return true;
            }
          }
        } catch (err) {
          return true;
        }
        current = current.parentElement;
      }
    }
    return false;
  }

  root.CB.detect = {
    HOST_ATTR: HOST_ATTR,
    MIN_SIZE: MIN_SIZE,
    isExtensionNode: isExtensionNode,
    detectAds: detectAds,
    clipRectToVisible: clipRectToVisible,
    snapshotRects: snapshotRects,
    adsAreAnimating: adsAreAnimating,
    looksLikeCloseControl: looksLikeCloseControl,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
