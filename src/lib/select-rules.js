(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.CB = root.CB || {};
  root.CB.selectRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const domainsApi =
    (root.CB && root.CB.domains) ||
    (typeof require === 'function' ? require('./domains') : null);

  const BUILTIN_FALLBACK = [
    'ins.adsbygoogle',
    'iframe[id^="google_ads_iframe_"]',
    '[id^="div-gpt-ad-"]',
    'a[href^="https://apm.yahoo.co.jp/rd?ep="]',
    'a[href^="http://apm.yahoo.co.jp/rd?ep="]',
    'iframe[id^="yads_"]',
    'iframe[id^="yads-"]',
    'iframe#GDN_ad_frame',
  ];

  function normalizeSelector(selector) {
    return String(selector || '').trim();
  }

  function selectSelectors(hostname, data) {
    const payload = data || {};
    const rules = Array.isArray(payload.rules) ? payload.rules : [];
    const exceptions = Array.isArray(payload.exceptions) ? payload.exceptions : [];
    const fallback = BUILTIN_FALLBACK.concat(Array.isArray(payload.fallback) ? payload.fallback : []);
    const selected = [];
    const seen = new Set();
    const cancelled = new Set();

    for (let i = 0; i < exceptions.length; i += 1) {
      const rule = exceptions[i];
      if (!rule) continue;
      if (domainsApi.ruleAppliesToHost(hostname, rule.include, rule.exclude)) {
        cancelled.add(normalizeSelector(rule.selector));
      }
    }

    function consider(selector) {
      const key = normalizeSelector(selector);
      if (!key || cancelled.has(key) || seen.has(key)) return;
      seen.add(key);
      selected.push(key);
    }

    for (let i = 0; i < fallback.length; i += 1) consider(fallback[i]);
    for (let i = 0; i < rules.length; i += 1) {
      const rule = rules[i];
      if (!rule) continue;
      if (domainsApi.ruleAppliesToHost(hostname, rule.include, rule.exclude)) {
        consider(rule.selector);
      }
    }
    return selected;
  }

  return {
    BUILTIN_FALLBACK,
    normalizeSelector,
    selectSelectors,
  };
});
