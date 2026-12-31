(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.CB = root.CB || {};
  root.CB.state = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: false,
    density: 10,
  });

  const DENSITY_MIN = 0;
  const DENSITY_MAX = 50;
  const DENSITY_STEP = 5;

  function clampDensity(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return DEFAULT_SETTINGS.density;
    const stepped = Math.round(num / DENSITY_STEP) * DENSITY_STEP;
    return Math.min(DENSITY_MAX, Math.max(DENSITY_MIN, stepped));
  }

  function normalizeSettings(input) {
    const src = input || {};
    return {
      enabled: Boolean(src.enabled),
      density: clampDensity(src.density == null ? DEFAULT_SETTINGS.density : src.density),
    };
  }

  function veilOpacity(density) {
    return 1 - clampDensity(density) / 100;
  }

  function statusMessage(pageState, count) {
    switch (pageState) {
      case 'unsupported':
        return 'このページでは使えません';
      case 'disconnected':
        return 'ページを再読み込みしてください';
      case 'off':
        return '本文の表示を許可しました';
      case 'no-ads':
        return '広告がありません。本文を表示しています';
      case 'paused':
        return '全画面またはダイアログ表示中のため、一時停止しています';
      case 'active':
        return '広告らしきものを ' + String(count) + ' 件、保護しました';
      default:
        return '状態を確認できません';
    }
  }

  function nextPageState(input) {
    const src = input || {};
    if (src.unsupported) return 'unsupported';
    if (src.disconnected) return 'disconnected';
    if (!src.enabled) return 'off';
    if (src.paused) return 'paused';
    if (!src.count) return 'no-ads';
    return 'active';
  }

  function createRuntimeState() {
    return {
      generation: 0,
      enabled: false,
      density: DEFAULT_SETTINGS.density,
      observing: false,
      overlayMounted: false,
      lastCount: 0,
      pageState: 'off',
    };
  }

  function bumpGeneration(runtime) {
    runtime.generation += 1;
    return runtime.generation;
  }

  function isCurrentGeneration(runtime, generation) {
    return runtime.generation === generation;
  }

  return {
    DEFAULT_SETTINGS,
    DENSITY_MIN,
    DENSITY_MAX,
    DENSITY_STEP,
    clampDensity,
    normalizeSettings,
    veilOpacity,
    statusMessage,
    nextPageState,
    createRuntimeState,
    bumpGeneration,
    isCurrentGeneration,
  };
});
