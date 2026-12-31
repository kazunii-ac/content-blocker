(function (root) {
  'use strict';
  root.CB = root.CB || {};

  const VEIL_ATTR = 'data-contents-blocker-veil';
  const WRAP_ATTR = 'data-contents-blocker-wrap';
  const POS_ATTR = 'data-cb-pos';
  const SKIP_TAGS = {
    SCRIPT: true,
    STYLE: true,
    LINK: true,
    META: true,
    NOSCRIPT: true,
    TEMPLATE: true,
    HEAD: true,
    BR: true,
    WBR: true,
    COL: true,
    COLGROUP: true,
  };
  const REPLACED_TAGS = {
    IMG: true,
    INPUT: true,
    TEXTAREA: true,
    SELECT: true,
    IFRAME: true,
    VIDEO: true,
    CANVAS: true,
    OBJECT: true,
    EMBED: true,
    SVG: true,
  };

  function Overlay() {
    this.mounted = false;
    this.veils = [];
    this.wrappers = [];
    this.positioned = [];
  }

  Overlay.prototype.isVeil = function (node) {
    return Boolean(node && node.nodeType === 1 && node.hasAttribute(VEIL_ATTR));
  };

  Overlay.prototype.isWrap = function (node) {
    return Boolean(node && node.nodeType === 1 && node.hasAttribute(WRAP_ATTR));
  };

  function containsProtected(el, protectedSet) {
    if (protectedSet.has(el)) return true;
    const nodes = el.querySelectorAll('*');
    for (let i = 0; i < nodes.length; i += 1) {
      if (protectedSet.has(nodes[i])) return true;
    }
    return false;
  }

  function ensurePosition(el, positioned) {
    const computed = window.getComputedStyle(el).position;
    if (computed !== 'static') return;
    if (!el.hasAttribute(POS_ATTR)) {
      el.setAttribute(POS_ATTR, el.style.position || '');
      positioned.push(el);
    }
    el.style.position = 'relative';
  }

  function makeVeil(color, opacity) {
    const veil = document.createElement('div');
    veil.setAttribute(VEIL_ATTR, '1');
    veil.setAttribute('aria-hidden', 'true');
    veil.style.cssText = [
      'all: initial',
      'display: block',
      'position: absolute',
      'left: 0',
      'top: 0',
      'right: 0',
      'bottom: 0',
      'width: auto',
      'height: auto',
      'margin: 0',
      'padding: 0',
      'border: 0',
      'pointer-events: none',
      'z-index: 2147483646',
      'background: ' + color,
      'opacity: ' + String(opacity),
    ].join(';');
    return veil;
  }

  Overlay.prototype.coverElement = function (el, color, opacity) {
    if (!el || el.nodeType !== 1) return;
    if (this.isVeil(el) || this.isWrap(el)) return;
    ensurePosition(el, this.positioned);
    let veil = null;
    for (let i = 0; i < el.children.length; i += 1) {
      if (this.isVeil(el.children[i])) {
        veil = el.children[i];
        break;
      }
    }
    if (!veil) {
      veil = makeVeil(color, opacity);
      el.appendChild(veil);
    } else {
      veil.style.background = color;
      veil.style.opacity = String(opacity);
    }
    this.veils.push(veil);
  };

  Overlay.prototype.wrapAndCover = function (el, color, opacity) {
    if (!el || !el.parentNode || this.isWrap(el.parentNode)) {
      if (el && this.isWrap(el.parentNode)) this.coverElement(el.parentNode, color, opacity);
      return;
    }
    const wrap = document.createElement('span');
    wrap.setAttribute(WRAP_ATTR, '1');
    const display = window.getComputedStyle(el).display;
    wrap.style.cssText = 'display:' + (display === 'inline' ? 'inline-block' : display) + ';position:relative;';
    el.parentNode.insertBefore(wrap, el);
    wrap.appendChild(el);
    this.wrappers.push(wrap);
    this.coverElement(wrap, color, opacity);
  };

  Overlay.prototype.coverTree = function (node, protectedSet, color, opacity) {
    if (!node) return;
    if (node.nodeType === 3) return;
    if (node.nodeType !== 1) return;
    if (this.isVeil(node) || SKIP_TAGS[node.tagName]) return;
    if (protectedSet.has(node)) return;
    if (node === document.documentElement || node === document.body) {
      const children = Array.prototype.slice.call(node.childNodes);
      for (let i = 0; i < children.length; i += 1) {
        this.coverChild(node, children[i], protectedSet, color, opacity);
      }
      return;
    }
    if (!containsProtected(node, protectedSet)) {
      if (REPLACED_TAGS[node.tagName]) this.wrapAndCover(node, color, opacity);
      else this.coverElement(node, color, opacity);
      return;
    }
    const children = Array.prototype.slice.call(node.childNodes);
    for (let i = 0; i < children.length; i += 1) {
      this.coverChild(node, children[i], protectedSet, color, opacity);
    }
  };

  Overlay.prototype.coverChild = function (parent, child, protectedSet, color, opacity) {
    if (!child) return;
    if (child.nodeType === 3) {
      if (!String(child.textContent || '').trim()) return;
      const wrap = document.createElement('span');
      wrap.setAttribute(WRAP_ATTR, '1');
      wrap.style.cssText = 'position:relative;';
      parent.insertBefore(wrap, child);
      wrap.appendChild(child);
      this.wrappers.push(wrap);
      this.coverElement(wrap, color, opacity);
      return;
    }
    this.coverTree(child, protectedSet, color, opacity);
  };

  Overlay.prototype.render = function (protectedElements, options) {
    this.unmount();
    const opts = options || {};
    const color = opts.color || '#ffffff';
    const opacity = opts.opacity == null ? 0.9 : opts.opacity;
    const protectedSet = new Set();
    for (let i = 0; i < protectedElements.length; i += 1) {
      if (protectedElements[i]) protectedSet.add(protectedElements[i]);
    }
    this.coverTree(document.body, protectedSet, color, opacity);
    this.mounted = this.veils.length > 0;
  };

  Overlay.prototype.unmount = function () {
    const veils = document.querySelectorAll('[' + VEIL_ATTR + ']');
    for (let i = 0; i < veils.length; i += 1) veils[i].remove();
    const wraps = document.querySelectorAll('[' + WRAP_ATTR + ']');
    for (let i = wraps.length - 1; i >= 0; i -= 1) {
      const wrap = wraps[i];
      const parent = wrap.parentNode;
      if (!parent) continue;
      while (wrap.firstChild) parent.insertBefore(wrap.firstChild, wrap);
      wrap.remove();
    }
    const positioned = document.querySelectorAll('[' + POS_ATTR + ']');
    for (let i = 0; i < positioned.length; i += 1) {
      const el = positioned[i];
      el.style.position = el.getAttribute(POS_ATTR) || '';
      el.removeAttribute(POS_ATTR);
    }
    this.veils = [];
    this.wrappers = [];
    this.positioned = [];
    this.mounted = false;
  };

  Overlay.prototype.isMounted = function () {
    return Boolean(document.querySelector('[' + VEIL_ATTR + ']'));
  };

  root.CB.Overlay = Overlay;
  root.CB.VEIL_ATTR = VEIL_ATTR;
})(typeof globalThis !== 'undefined' ? globalThis : this);
