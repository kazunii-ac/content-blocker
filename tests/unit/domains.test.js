'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const domains = require('../../src/lib/domains');

describe('domain matching', () => {
  it('matches exact host and dot-boundary subdomains', () => {
    assert.equal(domains.domainMatches('example.jp', 'example.jp'), true);
    assert.equal(domains.domainMatches('www.example.jp', 'example.jp'), true);
    assert.equal(domains.domainMatches('shop.example.jp', 'example.jp'), true);
  });

  it('does not match a host that only shares a suffix string', () => {
    assert.equal(domains.domainMatches('badexample.jp', 'example.jp'), false);
    assert.equal(domains.domainMatches('example.jp.evil.com', 'example.jp'), false);
  });

  it('normalizes hostname case', () => {
    assert.equal(domains.normalizeHostname('WWW.Example.JP'), 'www.example.jp');
    assert.equal(domains.domainMatches('WWW.Example.JP', 'example.jp'), true);
  });

  it('applies include and exclude with exclude winning', () => {
    assert.equal(domains.ruleAppliesToHost('news.example.jp', ['example.jp'], ['shop.example.jp']), true);
    assert.equal(domains.ruleAppliesToHost('shop.example.jp', ['example.jp'], ['shop.example.jp']), false);
    assert.equal(domains.ruleAppliesToHost('other.jp', ['example.jp'], []), false);
    assert.equal(domains.ruleAppliesToHost('other.jp', [], ['blocked.example']), true);
    assert.equal(domains.ruleAppliesToHost('blocked.example', [], ['blocked.example']), false);
  });
});
