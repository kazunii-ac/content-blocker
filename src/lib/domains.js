(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.CB = root.CB || {};
  root.CB.domains = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function normalizeHostname(hostname) {
    return String(hostname || '')
      .trim()
      .toLowerCase()
      .replace(/\.$/, '');
  }

  function domainMatches(hostname, pattern) {
    const host = normalizeHostname(hostname);
    const domain = normalizeHostname(pattern);
    if (!host || !domain) return false;
    return host === domain || host.endsWith('.' + domain);
  }

  function hostnameSuffixes(hostname) {
    const host = normalizeHostname(hostname);
    if (!host) return [];
    const parts = host.split('.').filter(Boolean);
    const suffixes = [];
    for (let i = 0; i < parts.length; i += 1) {
      suffixes.push(parts.slice(i).join('.'));
    }
    return suffixes;
  }

  function isSupportedDomainToken(token) {
    const raw = String(token || '').trim().toLowerCase();
    if (!raw) return false;
    const value = raw.startsWith('~') ? raw.slice(1) : raw;
    if (!value || value === '*') return value === '*';
    if (value.includes('*') || value.includes('/') || value.includes('[') || value.includes(']')) {
      return false;
    }
    if (value.startsWith('|') || value.includes('^') || value.includes('$')) return false;
    if (!/^[a-z0-9._-]+$/.test(value) && !/^xn--[a-z0-9.-]+$/.test(value)) {
      return /^[a-z0-9\u0080-\uffff._-]+$/i.test(value);
    }
    return value.split('.').every((part) => part.length > 0);
  }

  function ruleAppliesToHost(hostname, include, exclude) {
    const host = normalizeHostname(hostname);
    const excluded = Array.isArray(exclude) ? exclude : [];
    const included = Array.isArray(include) ? include : [];
    for (let i = 0; i < excluded.length; i += 1) {
      if (domainMatches(host, excluded[i])) return false;
    }
    if (included.length === 0) return true;
    for (let i = 0; i < included.length; i += 1) {
      if (domainMatches(host, included[i])) return true;
    }
    return false;
  }

  return {
    normalizeHostname,
    domainMatches,
    hostnameSuffixes,
    isSupportedDomainToken,
    ruleAppliesToHost,
  };
});
