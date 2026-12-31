(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.CB = root.CB || {};
  root.CB.theme = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function parseCssColor(input) {
    const value = String(input || '').trim().toLowerCase();
    if (!value || value === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    const rgb = value.match(
      /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/
    );
    if (rgb) {
      return {
        r: Number(rgb[1]),
        g: Number(rgb[2]),
        b: Number(rgb[3]),
        a: rgb[4] == null ? 1 : Number(rgb[4]),
      };
    }
    const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: 1,
      };
    }
    return null;
  }

  function channelLuminance(channel) {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function relativeLuminance(color) {
    if (!color) return 1;
    return (
      0.2126 * channelLuminance(color.r) +
      0.7152 * channelLuminance(color.g) +
      0.0722 * channelLuminance(color.b)
    );
  }

  function isOpaque(color) {
    return Boolean(color && color.a >= 0.5);
  }

  function decideDarkTheme(bodyColor, htmlColor, prefersDark) {
    const body = typeof bodyColor === 'string' ? parseCssColor(bodyColor) : bodyColor;
    const html = typeof htmlColor === 'string' ? parseCssColor(htmlColor) : htmlColor;
    if (isOpaque(body)) return relativeLuminance(body) < 0.5;
    if (isOpaque(html)) return relativeLuminance(html) < 0.5;
    return Boolean(prefersDark);
  }

  function readPageTheme(doc, win) {
    const documentRef = doc || document;
    const windowRef = win || window;
    let bodyColor = null;
    let htmlColor = null;
    try {
      if (documentRef.body) bodyColor = windowRef.getComputedStyle(documentRef.body).backgroundColor;
      if (documentRef.documentElement) {
        htmlColor = windowRef.getComputedStyle(documentRef.documentElement).backgroundColor;
      }
    } catch (err) {
      bodyColor = null;
      htmlColor = null;
    }
    let prefersDark = false;
    try {
      prefersDark = windowRef.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch (err) {
      prefersDark = false;
    }
    const dark = decideDarkTheme(bodyColor, htmlColor, prefersDark);
    return {
      dark,
      veilColor: dark ? '#000000' : '#ffffff',
    };
  }

  return {
    parseCssColor,
    relativeLuminance,
    decideDarkTheme,
    readPageTheme,
  };
});
