(function (root) {
  'use strict';
  root.CB = root.CB || {};

  const HOST_ATTR = 'data-contents-blocker-host';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function Overlay() {
    this.host = null;
    this.shadow = null;
    this.svg = null;
    this.mask = null;
    this.veil = null;
    this.baseMask = null;
    this.mounted = false;
  }

  Overlay.prototype.mount = function () {
    if (this.mounted && this.host && this.host.isConnected) return;
    this.unmount();
    const host = document.createElement('div');
    host.setAttribute(HOST_ATTR, '1');
    host.setAttribute('aria-hidden', 'true');
    host.setAttribute('role', 'presentation');
    host.tabIndex = -1;
    host.style.cssText = [
      'all: initial',
      'display: block',
      'position: fixed',
      'inset: 0',
      'width: 100%',
      'height: 100%',
      'margin: 0',
      'padding: 0',
      'border: 0',
      'pointer-events: none',
      'z-index: 2147483647',
      'overflow: hidden',
    ].join(';');

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent =
      ':host{all:initial}' +
      'svg{position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;display:block}';
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');

    const defs = document.createElementNS(SVG_NS, 'defs');
    const mask = document.createElementNS(SVG_NS, 'mask');
    mask.setAttribute('id', 'cb-veil-mask');
    mask.setAttribute('maskUnits', 'userSpaceOnUse');
    mask.setAttribute('maskContentUnits', 'userSpaceOnUse');
    const baseMask = document.createElementNS(SVG_NS, 'rect');
    baseMask.setAttribute('fill', 'white');
    baseMask.setAttribute('x', '0');
    baseMask.setAttribute('y', '0');
    mask.appendChild(baseMask);
    defs.appendChild(mask);

    const veil = document.createElementNS(SVG_NS, 'rect');
    veil.setAttribute('x', '0');
    veil.setAttribute('y', '0');
    veil.setAttribute('mask', 'url(#cb-veil-mask)');
    veil.setAttribute('pointer-events', 'none');

    svg.appendChild(defs);
    svg.appendChild(veil);
    shadow.appendChild(style);
    shadow.appendChild(svg);
    document.documentElement.appendChild(host);

    this.host = host;
    this.shadow = shadow;
    this.svg = svg;
    this.mask = mask;
    this.veil = veil;
    this.baseMask = baseMask;
    this.mounted = true;
    this.syncViewport();
  };

  Overlay.prototype.syncViewport = function () {
    if (!this.mounted) return;
    const w = String(window.innerWidth);
    const h = String(window.innerHeight);
    this.svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    this.svg.setAttribute('width', w);
    this.svg.setAttribute('height', h);
    this.baseMask.setAttribute('width', w);
    this.baseMask.setAttribute('height', h);
    this.veil.setAttribute('width', w);
    this.veil.setAttribute('height', h);
    this.mask.setAttribute('x', '0');
    this.mask.setAttribute('y', '0');
    this.mask.setAttribute('width', w);
    this.mask.setAttribute('height', h);
  };

  Overlay.prototype.render = function (holes, options) {
    if (!this.mounted) this.mount();
    this.syncViewport();
    const opts = options || {};
    this.veil.setAttribute('fill', opts.color || '#ffffff');
    this.veil.setAttribute('fill-opacity', String(opts.opacity == null ? 0.9 : opts.opacity));

    const existing = this.mask.querySelectorAll('[data-cb-hole]');
    for (let i = 0; i < existing.length; i += 1) existing[i].remove();

    for (let i = 0; i < holes.length; i += 1) {
      const hole = holes[i];
      if (!hole) continue;
      const rect = document.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('data-cb-hole', '1');
      rect.setAttribute('fill', 'black');
      rect.setAttribute('x', String(hole.left));
      rect.setAttribute('y', String(hole.top));
      rect.setAttribute('width', String(hole.width));
      rect.setAttribute('height', String(hole.height));
      this.mask.appendChild(rect);
    }
  };

  Overlay.prototype.unmount = function () {
    const nodes = document.querySelectorAll('[' + HOST_ATTR + ']');
    for (let i = 0; i < nodes.length; i += 1) nodes[i].remove();
    this.host = null;
    this.shadow = null;
    this.svg = null;
    this.mask = null;
    this.veil = null;
    this.baseMask = null;
    this.mounted = false;
  };

  Overlay.prototype.isMounted = function () {
    return Boolean(this.mounted && this.host && this.host.isConnected);
  };

  root.CB.Overlay = Overlay;
})(typeof globalThis !== 'undefined' ? globalThis : this);
