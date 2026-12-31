(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.CB = root.CB || {};
  root.CB.parseFilter = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const domainsApi =
    (root.CB && root.CB.domains) ||
    (typeof require === 'function' ? require('./domains') : null);

  const SEPARATORS = [
    { token: '#@$?#', kind: 'unsupported', reason: 'css-injection' },
    { token: '#@?#', kind: 'unsupported', reason: 'extended-css' },
    { token: '#@$#', kind: 'unsupported', reason: 'css-injection' },
    { token: '#@%#', kind: 'unsupported', reason: 'scriptlet' },
    { token: '#@#^', kind: 'unsupported', reason: 'html-filter' },
    { token: '#$?#', kind: 'unsupported', reason: 'css-injection' },
    { token: '#?#', kind: 'unsupported', reason: 'extended-css' },
    { token: '#$#', kind: 'unsupported', reason: 'css-injection' },
    { token: '#%#', kind: 'unsupported', reason: 'scriptlet' },
    { token: '##^', kind: 'unsupported', reason: 'html-filter' },
    { token: '#@#', kind: 'exception', reason: null },
    { token: '##', kind: 'cosmetic', reason: null },
  ];

  const EXTENDED_SELECTOR =
    /:(?:-abp-|contains|has-text|xpath|upward|nth-ancestor|matches-css|matches-attr|matches-property|watch-attr|if-not|if|remove)\b|\[-ext-/i;

  const CHROMIUM_CONSTANTS = {
    adguard: true,
    adguard_ext_chromium: true,
    adguard_ext_chromium_mv3: true,
    adguard_ext_edge_mv3: false,
    adguard_ext_opera_mv3: false,
    adguard_ext_firefox: false,
    adguard_ext_safari: false,
    adguard_ext_android_cb: false,
    adguard_ext_edge: false,
    adguard_ext_opera: false,
    adguard_app_windows: false,
    adguard_app_mac: false,
    adguard_app_cli: false,
    adguard_app_android: false,
    adguard_app_ios: false,
    ext_ublock: false,
    cap_html_filtering: false,
  };

  function emptyStats() {
    return {
      totalLines: 0,
      comments: 0,
      empty: 0,
      adopted: 0,
      adoptedCosmetic: 0,
      adoptedException: 0,
      excluded: {
        network: 0,
        comment: 0,
        empty: 0,
        header: 0,
        scriptlet: 0,
        'css-injection': 0,
        'extended-css': 0,
        'html-filter': 0,
        'unsupported-domain': 0,
        'invalid-selector': 0,
        preprocessor: 0,
        modifier: 0,
        other: 0,
      },
    };
  }

  function findSeparator(line) {
    for (let i = 0; i < line.length; i += 1) {
      if (line.charCodeAt(i) !== 35) continue;
      for (let s = 0; s < SEPARATORS.length; s += 1) {
        const sep = SEPARATORS[s];
        if (line.startsWith(sep.token, i)) {
          return { index: i, token: sep.token, kind: sep.kind, reason: sep.reason };
        }
      }
    }
    return null;
  }

  function tokenizeCondition(input) {
    const src = String(input || '').trim();
    const tokens = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === ' ' || ch === '\t') {
        i += 1;
        continue;
      }
      if (src.startsWith('&&', i)) {
        tokens.push({ type: 'and' });
        i += 2;
        continue;
      }
      if (src.startsWith('||', i)) {
        tokens.push({ type: 'or' });
        i += 2;
        continue;
      }
      if (ch === '!') {
        tokens.push({ type: 'not' });
        i += 1;
        continue;
      }
      if (ch === '(') {
        tokens.push({ type: 'lp' });
        i += 1;
        continue;
      }
      if (ch === ')') {
        tokens.push({ type: 'rp' });
        i += 1;
        continue;
      }
      const match = src.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/);
      if (!match) {
        throw new Error('invalid-condition');
      }
      tokens.push({ type: 'id', value: match[0] });
      i += match[0].length;
    }
    return tokens;
  }

  function evalCondition(expression, constants) {
    const tokens = tokenizeCondition(expression);
    let pos = 0;

    function peek() {
      return tokens[pos] || null;
    }
    function consume(type) {
      const tok = peek();
      if (!tok || tok.type !== type) throw new Error('invalid-condition');
      pos += 1;
      return tok;
    }

    function parsePrimary() {
      const tok = peek();
      if (!tok) throw new Error('invalid-condition');
      if (tok.type === 'not') {
        consume('not');
        return !parsePrimary();
      }
      if (tok.type === 'lp') {
        consume('lp');
        const value = parseOr();
        consume('rp');
        return value;
      }
      if (tok.type === 'id') {
        consume('id');
        return Boolean(constants[tok.value]);
      }
      throw new Error('invalid-condition');
    }

    function parseAnd() {
      let value = parsePrimary();
      while (peek() && peek().type === 'and') {
        consume('and');
        const rhs = parsePrimary();
        value = value && rhs;
      }
      return value;
    }

    function parseOr() {
      let value = parseAnd();
      while (peek() && peek().type === 'or') {
        consume('or');
        const rhs = parseAnd();
        value = value || rhs;
      }
      return value;
    }

    const result = parseOr();
    if (pos !== tokens.length) throw new Error('invalid-condition');
    return result;
  }

  function applyPreprocessor(text, constants) {
    const lines = String(text || '').split(/\r?\n/);
    const output = [];
    const stack = [];
    const stats = { skipped: 0, invalid: 0 };

    function currentlyActive() {
      return stack.every((frame) => frame.active);
    }

    for (let i = 0; i < lines.length; i += 1) {
      const raw = lines[i];
      const trimmed = raw.trim();
      if (trimmed.startsWith('!#')) {
        if (trimmed.startsWith('!#if')) {
          const expr = trimmed.slice(4).trim();
          let value = false;
          try {
            value = evalCondition(expr, constants);
          } catch (err) {
            stats.invalid += 1;
            value = false;
          }
          const parentActive = currentlyActive();
          stack.push({
            parentActive,
            condition: value,
            inElse: false,
            active: parentActive && value,
          });
          stats.skipped += 1;
          continue;
        }
        if (trimmed === '!#else') {
          const frame = stack[stack.length - 1];
          if (frame) {
            frame.inElse = true;
            frame.active = frame.parentActive && !frame.condition;
          }
          stats.skipped += 1;
          continue;
        }
        if (trimmed === '!#endif') {
          stack.pop();
          stats.skipped += 1;
          continue;
        }
        stats.skipped += 1;
        continue;
      }
      if (currentlyActive()) output.push(raw);
      else stats.skipped += 1;
    }
    return { text: output.join('\n'), stats };
  }

  function parseDomainList(prefix) {
    const include = [];
    const exclude = [];
    if (!prefix) return { include, exclude, unsupported: false };
    const parts = prefix.split(',');
    for (let i = 0; i < parts.length; i += 1) {
      const token = parts[i].trim().toLowerCase();
      if (!token) continue;
      if (token === '*') continue;
      if (!domainsApi.isSupportedDomainToken(token)) {
        return { include: [], exclude: [], unsupported: true };
      }
      if (token.startsWith('~')) exclude.push(token.slice(1));
      else include.push(token);
    }
    return { include, exclude, unsupported: false };
  }

  function isSupportedSelector(selector) {
    const value = String(selector || '').trim();
    if (!value) return false;
    if (value.includes('{') || value.includes('}')) return false;
    if (EXTENDED_SELECTOR.test(value)) return false;
    if (value.includes('##') || value.includes('#@#')) return false;
    return true;
  }

  function classifyNetworkOrOther(line) {
    if (
      line.startsWith('||') ||
      line.startsWith('|') ||
      line.startsWith('@@') ||
      line.startsWith('/') ||
      line.includes('$')
    ) {
      return 'network';
    }
    return 'other';
  }

  function parseFilterText(text, options) {
    const opts = options || {};
    const constants = Object.assign({}, CHROMIUM_CONSTANTS, opts.constants || {});
    const pre = applyPreprocessor(text, constants);
    const lines = pre.text.split(/\r?\n/);
    const stats = emptyStats();
    stats.totalLines = String(text || '').split(/\r?\n/).length;
    stats.excluded.preprocessor = pre.stats.skipped;

    const rules = [];
    const exceptions = [];

    for (let i = 0; i < lines.length; i += 1) {
      const raw = lines[i];
      const line = raw.trim();
      if (!line) {
        stats.empty += 1;
        stats.excluded.empty += 1;
        continue;
      }
      if (line.startsWith('!') || line.startsWith('[Adblock')) {
        stats.comments += 1;
        stats.excluded.comment += 1;
        if (line.startsWith('[Adblock')) stats.excluded.header += 1;
        continue;
      }
      if (line.startsWith('[$')) {
        stats.excluded.modifier += 1;
        continue;
      }

      const sep = findSeparator(line);
      if (!sep) {
        const reason = classifyNetworkOrOther(line);
        stats.excluded[reason] += 1;
        continue;
      }
      if (sep.kind === 'unsupported') {
        stats.excluded[sep.reason] += 1;
        continue;
      }

      const prefix = line.slice(0, sep.index).trim();
      const selector = line.slice(sep.index + sep.token.length).trim();
      if (prefix.startsWith('[$') || prefix.includes('[$')) {
        stats.excluded.modifier += 1;
        continue;
      }
      const domains = parseDomainList(prefix);
      if (domains.unsupported) {
        stats.excluded['unsupported-domain'] += 1;
        continue;
      }
      if (!isSupportedSelector(selector)) {
        stats.excluded['invalid-selector'] += 1;
        continue;
      }

      const entry = {
        selector,
        include: domains.include,
        exclude: domains.exclude,
      };
      if (sep.kind === 'exception') {
        exceptions.push(entry);
        stats.adoptedException += 1;
      } else {
        rules.push(entry);
        stats.adoptedCosmetic += 1;
      }
      stats.adopted += 1;
    }

    return { rules, exceptions, stats };
  }

  function compileRules(parsed, extras) {
    const extra = extras || {};
    return {
      version: 1,
      fallback: extra.fallback || [
        'ins.adsbygoogle',
        'iframe[id^="google_ads_iframe_"]',
        '[id^="div-gpt-ad-"]',
        'a[href^="https://apm.yahoo.co.jp/rd?ep="]',
        'a[href^="http://apm.yahoo.co.jp/rd?ep="]',
        'iframe[id^="yads_"]',
        'iframe[id^="yads-"]',
        'iframe#GDN_ad_frame',
      ],
      rules: parsed.rules,
      exceptions: parsed.exceptions,
      meta: extra.meta || {},
    };
  }

  return {
    findSeparator,
    parseFilterText,
    compileRules,
    applyPreprocessor,
    evalCondition,
    isSupportedSelector,
    CHROMIUM_CONSTANTS,
    emptyStats,
  };
});
