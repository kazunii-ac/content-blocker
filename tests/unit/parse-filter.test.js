'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const parser = require('../../src/lib/parse-filter');
const { selectSelectors } = require('../../src/lib/select-rules');

const fixture = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'sample-filter.txt'), 'utf8');

describe('filter parsing', () => {
  it('splits only once on the separator and keeps # and commas in selectors', () => {
    const parsed = parser.parseFilterText('example.com##div[data-label="a#b,c"]');
    assert.equal(parsed.rules.length, 1);
    assert.equal(parsed.rules[0].selector, 'div[data-label="a#b,c"]');
    assert.deepEqual(parsed.rules[0].include, ['example.com']);
  });

  it('adopts cosmetic rules and exceptions from the spec examples', () => {
    const parsed = parser.parseFilterText(fixture);
    const selectors = parsed.rules.map((rule) => rule.selector);
    assert.ok(selectors.includes('.sponsor-box'));
    assert.ok(selectors.includes('#ad-top'));
    assert.ok(selectors.includes('.promo'));
    assert.equal(parsed.exceptions.some((rule) => rule.selector === '.sponsor-box'), true);
    assert.equal(parsed.rules.some((rule) => rule.selector.includes('third-party')), false);
  });

  it('skips network, scriptlets, css injection, extended css, html filters, and unsupported domains', () => {
    const parsed = parser.parseFilterText(fixture);
    assert.ok(parsed.stats.excluded.network >= 1);
    assert.ok(parsed.stats.excluded.scriptlet >= 1);
    assert.ok(parsed.stats.excluded['css-injection'] >= 1);
    assert.ok(parsed.stats.excluded['extended-css'] >= 1);
    assert.ok(parsed.stats.excluded['html-filter'] >= 1);
    assert.ok(parsed.stats.excluded['unsupported-domain'] >= 1);
    assert.ok(parsed.stats.excluded.modifier >= 1);
  });

  it('does not apply example.jp rules to badexample.jp', () => {
    const parsed = parser.parseFilterText(fixture);
    const compiled = parser.compileRules(parsed);
    const onExample = selectSelectors('www.example.jp', compiled);
    const onBad = selectSelectors('badexample.jp', compiled);
    assert.equal(onExample.includes('#ad-top'), false);
    assert.equal(onBad.includes('#ad-top'), false);
    const withoutException = parser.compileRules({
      rules: parsed.rules,
      exceptions: [],
    });
    assert.equal(selectSelectors('www.example.jp', withoutException).includes('#ad-top'), true);
    assert.equal(selectSelectors('badexample.jp', withoutException).includes('#ad-top'), false);
  });

  it('honors exclusions and exceptions independently of order', () => {
    const parsed = parser.parseFilterText(
      [
        'shop.example.jp#@#.sponsor-box',
        '##.sponsor-box',
        'example.jp,~shop.example.jp##.promo',
      ].join('\n')
    );
    const compiled = parser.compileRules(parsed);
    assert.equal(selectSelectors('shop.example.jp', compiled).includes('.sponsor-box'), false);
    assert.equal(selectSelectors('news.example.jp', compiled).includes('.sponsor-box'), true);
    assert.equal(selectSelectors('news.example.jp', compiled).includes('.promo'), true);
    assert.equal(selectSelectors('shop.example.jp', compiled).includes('.promo'), false);
  });

  it('keeps fallback selectors unless the same selector is excepted', () => {
    const compiled = parser.compileRules(parser.parseFilterText('example.jp#@#ins.adsbygoogle'));
    assert.equal(selectSelectors('example.jp', compiled).includes('ins.adsbygoogle'), false);
    assert.equal(selectSelectors('other.jp', compiled).includes('ins.adsbygoogle'), true);
    assert.equal(selectSelectors('www.yahoo.co.jp', compiled).includes('a[href^="https://apm.yahoo.co.jp/rd?ep="]'), true);
    assert.equal(selectSelectors('news.yahoo.co.jp', compiled).includes('iframe[id^="yads_"]'), true);
  });

  it('evaluates chromium MV3 preprocessor blocks', () => {
    const text = [
      '!#if (adguard_ext_chromium_mv3)',
      '##.mv3-only',
      '!#else',
      '##.other-only',
      '!#endif',
      '!#if (adguard_app_ios)',
      '##.ios-only',
      '!#endif',
    ].join('\n');
    const parsed = parser.parseFilterText(text);
    const selectors = parsed.rules.map((rule) => rule.selector);
    assert.deepEqual(selectors, ['.mv3-only']);
  });
});
