'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const state = require('../../src/lib/state');
const theme = require('../../src/lib/theme');

describe('settings and status', () => {
  it('defaults to off and 10 percent density', () => {
    assert.deepEqual(state.normalizeSettings({}), { enabled: false, density: 10 });
  });

  it('clamps density to 0-50 in steps of 5', () => {
    assert.equal(state.clampDensity(-10), 0);
    assert.equal(state.clampDensity(12), 10);
    assert.equal(state.clampDensity(13), 15);
    assert.equal(state.clampDensity(80), 50);
  });

  it('maps density to veil opacity', () => {
    assert.equal(state.veilOpacity(10), 0.9);
    assert.equal(state.veilOpacity(0), 1);
    assert.equal(state.veilOpacity(50), 0.5);
  });

  it('distinguishes off, empty, unsupported, and active messages', () => {
    assert.equal(state.statusMessage('off', 0), 'このページは通常表示です');
    assert.equal(state.statusMessage('no-ads', 0), '広告候補が見つからないため、通常表示のままです');
    assert.equal(state.statusMessage('unsupported', 0), 'このページでは使えません');
    assert.equal(state.statusMessage('disconnected', 0), 'ページを再読み込みしてください');
    assert.equal(state.statusMessage('active', 2), 'このページで広告確認用表示をしています');
  });

  it('advances generation so stale work cannot remount the veil', () => {
    const runtime = state.createRuntimeState();
    const first = state.bumpGeneration(runtime);
    const second = state.bumpGeneration(runtime);
    assert.equal(state.isCurrentGeneration(runtime, first), false);
    assert.equal(state.isCurrentGeneration(runtime, second), true);
  });
});

describe('theme', () => {
  it('treats dark opaque backgrounds as dark', () => {
    assert.equal(theme.decideDarkTheme('rgb(17, 17, 17)', 'rgb(255, 255, 255)', false), true);
    assert.equal(theme.decideDarkTheme('rgb(255, 255, 255)', 'rgb(0, 0, 0)', true), false);
  });

  it('falls back to prefers-color-scheme when backgrounds are transparent', () => {
    assert.equal(theme.decideDarkTheme('rgba(0, 0, 0, 0)', 'transparent', true), true);
    assert.equal(theme.decideDarkTheme('rgba(0, 0, 0, 0)', 'transparent', false), false);
  });
});
