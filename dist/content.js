(function () {
  'use strict';

  const CB = globalThis.CB;
  if (!CB || !CB.state || !CB.detect || !CB.Overlay) return;

  const MUTATION_DELAY = 150;
  const RECONCILE_MS = 2000;

  if (globalThis.__CONTENTS_BLOCKER_ACTIVE__) {
    try {
      globalThis.__CONTENTS_BLOCKER_TEARDOWN__();
    } catch (err) {
      /* ignore */
    }
  }
  globalThis.__CONTENTS_BLOCKER_ACTIVE__ = true;

  const runtime = CB.state.createRuntimeState();
  const overlay = new CB.Overlay();

  let settings = CB.state.normalizeSettings(CB.state.DEFAULT_SETTINGS);
  let selectors = [];
  let records = [];
  let mutationTimer = 0;
  let reconcileTimer = 0;
  let rafId = 0;
  let animRafId = 0;
  let lastHref = location.href;
  let lastSnapshot = [];
  let applying = false;
  let resizeObserver = null;
  let mutationObserver = null;
  let listenersBound = false;
  let settingsBound = false;

  const pending = {
    mutation: false,
    geometry: false,
    full: false,
  };

  function isTopWindow() {
    try {
      return window.top === window;
    } catch (err) {
      return false;
    }
  }

  function currentHost() {
    return CB.domains.normalizeHostname(location.hostname);
  }

  function loadRules() {
    const data = globalThis.CB_RULES || { rules: [], exceptions: [], fallback: [] };
    selectors = CB.selectRules.selectSelectors(currentHost(), data);
  }

  function isPausedContext() {
    if (document.fullscreenElement) return true;
    const dialog = document.querySelector('dialog[open]');
    if (dialog) return true;
    const modal = document.querySelector('[aria-modal="true"]');
    if (modal) {
      try {
        const style = getComputedStyle(modal);
        const rects = modal.getClientRects();
        if (
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          rects.length > 0 &&
          !CB.detect.isExtensionNode(modal)
        ) {
          let hiddenByAncestor = false;
          let current = modal.parentElement;
          while (current) {
            const parentStyle = getComputedStyle(current);
            if (parentStyle.display === 'none' || parentStyle.visibility === 'hidden') {
              hiddenByAncestor = true;
              break;
            }
            current = current.parentElement;
          }
          if (!hiddenByAncestor) return true;
        }
      } catch (err) {
        return true;
      }
    }
    return false;
  }

  function pageStatus() {
    const pageState = CB.state.nextPageState({
      enabled: settings.enabled,
      paused: settings.enabled && isPausedContext(),
      count: runtime.lastCount,
    });
    runtime.pageState = pageState;
    return {
      ok: true,
      enabled: settings.enabled,
      density: settings.density,
      count: runtime.lastCount,
      pageState: pageState,
      message: CB.state.statusMessage(pageState, runtime.lastCount),
    };
  }

  function cancelScheduled() {
    if (mutationTimer) {
      clearTimeout(mutationTimer);
      mutationTimer = 0;
    }
    if (reconcileTimer) {
      clearInterval(reconcileTimer);
      reconcileTimer = 0;
    }
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (animRafId) {
      cancelAnimationFrame(animRafId);
      animRafId = 0;
    }
    pending.mutation = false;
    pending.geometry = false;
    pending.full = false;
  }

  function disconnectObservers() {
    if (mutationObserver) {
      mutationObserver.disconnect();
      mutationObserver = null;
    }
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
  }

  function unbindPageListeners() {
    if (!listenersBound) return;
    window.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onResize, true);
    window.removeEventListener('load', onGeometry, true);
    document.removeEventListener('load', onGeometry, true);
    window.removeEventListener('popstate', onNavigate, true);
    window.removeEventListener('hashchange', onNavigate, true);
    document.removeEventListener('fullscreenchange', onGeometry, true);
    listenersBound = false;
  }

  function teardownPage() {
    CB.state.bumpGeneration(runtime);
    cancelScheduled();
    disconnectObservers();
    unbindPageListeners();
    overlay.unmount();
    records = [];
    runtime.observing = false;
    runtime.overlayMounted = false;
    runtime.lastCount = 0;
  }

  function collectProtected(list) {
    const protectedElements = [];
    for (let i = 0; i < list.length; i += 1) {
      protectedElements.push(list[i].element);
      const controls = list[i].controls || [];
      for (let c = 0; c < controls.length; c += 1) protectedElements.push(controls[c]);
    }
    return protectedElements;
  }

  function observeAdSizes(list) {
    if (!resizeObserver) return;
    resizeObserver.disconnect();
    resizeObserver.observe(document.documentElement);
    for (let i = 0; i < list.length; i += 1) {
      try {
        resizeObserver.observe(list[i].element);
        const controls = list[i].controls || [];
        for (let c = 0; c < controls.length; c += 1) resizeObserver.observe(controls[c]);
      } catch (err) {
        /* ignore detached nodes */
      }
    }
  }

  function draw() {
    if (!settings.enabled) {
      overlay.unmount();
      runtime.overlayMounted = false;
      runtime.lastCount = 0;
      return;
    }
    if (isPausedContext()) {
      overlay.unmount();
      runtime.overlayMounted = false;
      return;
    }
    const detection = CB.detect.detectAds(document, window, selectors);
    records = detection.records;
    runtime.lastCount = detection.visibleCount;
    if (detection.coversTooMuch || detection.visibleCount === 0) {
      overlay.unmount();
      runtime.overlayMounted = false;
      observeAdSizes(records);
      return;
    }
    const theme = CB.theme.readPageTheme(document, window);
    overlay.render(collectProtected(records), {
      color: theme.veilColor,
      opacity: CB.state.veilOpacity(settings.density),
    });
    runtime.overlayMounted = overlay.isMounted();
    observeAdSizes(records);
    lastSnapshot = CB.detect.snapshotRects(records);
    maybeTrackAnimation();
  }

  function refreshGeometry() {
    if (!settings.enabled) return;
    if (location.href !== lastHref) {
      lastHref = location.href;
      loadRules();
      draw();
      return;
    }
    if (isPausedContext()) {
      overlay.unmount();
      runtime.overlayMounted = false;
      return;
    }
    for (let i = 0; i < records.length; i += 1) {
      if (!records[i].element || !records[i].element.isConnected) {
        pending.full = true;
        scheduleFrame();
        return;
      }
    }
    runtime.lastCount = records.filter(function (item) {
      return Boolean(CB.detect.clipRectToVisible(item.element, window, CB.geometry));
    }).length;
    if (runtime.lastCount === 0) {
      overlay.unmount();
      runtime.overlayMounted = false;
      return;
    }
    runtime.overlayMounted = overlay.isMounted();
    lastSnapshot = CB.detect.snapshotRects(records);
    maybeTrackAnimation();
  }

  function runScheduled(generation) {
    rafId = 0;
    if (!CB.state.isCurrentGeneration(runtime, generation) || !settings.enabled) return;
    applying = true;
    try {
      if (pending.full || pending.mutation) {
        pending.full = false;
        pending.mutation = false;
        pending.geometry = false;
        draw();
      } else if (pending.geometry) {
        pending.geometry = false;
        refreshGeometry();
      }
    } catch (err) {
      overlay.unmount();
      runtime.overlayMounted = false;
      runtime.lastCount = 0;
    } finally {
      applying = false;
    }
  }

  function scheduleFrame() {
    if (!settings.enabled) return;
    const generation = runtime.generation;
    if (rafId) return;
    rafId = requestAnimationFrame(function () {
      runScheduled(generation);
    });
  }

  function maybeTrackAnimation() {
    if (!settings.enabled || records.length === 0) return;
    if (!CB.detect.adsAreAnimating(records)) return;
    if (animRafId) return;
    const generation = runtime.generation;
    const tick = function () {
      animRafId = 0;
      if (!CB.state.isCurrentGeneration(runtime, generation) || !settings.enabled) return;
      try {
        const snap = CB.detect.snapshotRects(records);
        let changed = snap.length !== lastSnapshot.length;
        if (!changed) {
          for (let i = 0; i < snap.length; i += 1) {
            if (snap[i] !== lastSnapshot[i]) {
              changed = true;
              break;
            }
          }
        }
        if (changed) {
          pending.geometry = true;
          refreshGeometry();
        }
        if (CB.detect.adsAreAnimating(records) || changed) {
          animRafId = requestAnimationFrame(tick);
        }
      } catch (err) {
        overlay.unmount();
        runtime.overlayMounted = false;
      }
    };
    animRafId = requestAnimationFrame(tick);
  }

  function onScroll() {
    pending.geometry = true;
    scheduleFrame();
  }

  function onResize() {
    pending.geometry = true;
    scheduleFrame();
  }

  function onGeometry() {
    pending.geometry = true;
    scheduleFrame();
  }

  function onNavigate() {
    pending.full = true;
    scheduleFrame();
  }

  function isOwnMutation(mutation) {
    const target = mutation.target;
    if (target && target.nodeType === 1 && CB.detect.isExtensionNode(target)) return true;
    if (target && target.nodeType === 1 && target.hasAttribute && target.hasAttribute('data-cb-pos')) return true;
    const added = mutation.addedNodes || [];
    for (let i = 0; i < added.length; i += 1) {
      const node = added[i];
      if (node.nodeType === 1 && CB.detect.isExtensionNode(node)) return true;
    }
    const removed = mutation.removedNodes || [];
    for (let i = 0; i < removed.length; i += 1) {
      const node = removed[i];
      if (node.nodeType === 1 && CB.detect.isExtensionNode(node)) return true;
    }
    return false;
  }

  function onMutations(mutations) {
    if (applying) return;
    let relevant = false;
    for (let i = 0; i < mutations.length; i += 1) {
      if (!isOwnMutation(mutations[i])) {
        relevant = true;
        break;
      }
    }
    if (!relevant) return;
    pending.mutation = true;
    if (mutationTimer) return;
    const generation = runtime.generation;
    mutationTimer = setTimeout(function () {
      mutationTimer = 0;
      if (!CB.state.isCurrentGeneration(runtime, generation) || !settings.enabled) return;
      pending.full = true;
      scheduleFrame();
    }, MUTATION_DELAY);
  }

  function bindPageListeners() {
    if (listenersBound) return;
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('resize', onResize, { capture: true, passive: true });
    window.addEventListener('load', onGeometry, { capture: true, passive: true });
    document.addEventListener('load', onGeometry, { capture: true, passive: true });
    window.addEventListener('popstate', onNavigate, { capture: true, passive: true });
    window.addEventListener('hashchange', onNavigate, { capture: true, passive: true });
    document.addEventListener('fullscreenchange', onGeometry, { capture: true, passive: true });
    listenersBound = true;
  }

  function startObservers() {
    if (!mutationObserver) {
      mutationObserver = new MutationObserver(onMutations);
    }
    mutationObserver.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
      attributeFilter: ['class', 'id', 'src', 'href', 'style', 'hidden', 'open', 'aria-modal'],
    });
    if (!resizeObserver) {
      resizeObserver = new ResizeObserver(function () {
        pending.geometry = true;
        scheduleFrame();
      });
    }
    if (!reconcileTimer) {
      const generation = runtime.generation;
      reconcileTimer = setInterval(function () {
        if (!CB.state.isCurrentGeneration(runtime, generation) || !settings.enabled) return;
        if (location.href !== lastHref) {
          lastHref = location.href;
          loadRules();
        }
        pending.full = true;
        scheduleFrame();
      }, RECONCILE_MS);
    }
    runtime.observing = true;
  }

  function enable() {
    if (!isTopWindow()) return;
    CB.state.bumpGeneration(runtime);
    loadRules();
    lastHref = location.href;
    bindPageListeners();
    startObservers();
    pending.full = true;
    draw();
  }

  function disable() {
    teardownPage();
    runtime.pageState = 'off';
  }

  function applyDensity(density) {
    settings = CB.state.normalizeSettings({
      enabled: settings.enabled,
      density: density,
    });
    runtime.density = settings.density;
    if (!settings.enabled) return;
    pending.full = true;
    draw();
  }

  function setEnabled(enabled, done) {
    const finish = typeof done === 'function' ? done : function () {};
    if (!enabled) {
      settings = CB.state.normalizeSettings({
        enabled: false,
        density: settings.density,
      });
      runtime.enabled = false;
      disable();
      finish();
      return;
    }
    try {
      chrome.storage.local.get(['density'], function (stored) {
        settings = CB.state.normalizeSettings({
          enabled: true,
          density: stored && stored.density != null ? stored.density : settings.density,
        });
        runtime.enabled = true;
        runtime.density = settings.density;
        enable();
        finish();
      });
    } catch (err) {
      settings = CB.state.normalizeSettings({
        enabled: true,
        density: settings.density,
      });
      runtime.enabled = true;
      enable();
      finish();
    }
  }

  function readDensity() {
    try {
      chrome.storage.local.get(['density'], function (stored) {
        settings = CB.state.normalizeSettings({
          enabled: settings.enabled,
          density: stored && stored.density,
        });
        runtime.density = settings.density;
      });
    } catch (err) {
      settings = CB.state.normalizeSettings({
        enabled: settings.enabled,
        density: CB.state.DEFAULT_SETTINGS.density,
      });
    }
  }

  function bindSettings() {
    if (settingsBound) return;
    settingsBound = true;
    try {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'local' || !changes.density) return;
        applyDensity(changes.density.newValue);
      });
    } catch (err) {
      /* storage unavailable */
    }
    try {
      chrome.runtime.onMessage.addListener(function (message, _sender, sendResponse) {
        if (!message || !message.type) return undefined;
        if (message.type === 'cb:getStatus') {
          sendResponse(pageStatus());
          return false;
        }
        if (message.type === 'cb:setEnabled') {
          setEnabled(Boolean(message.enabled), function () {
            sendResponse(pageStatus());
          });
          return true;
        }
        if (message.type === 'cb:setDensity') {
          applyDensity(message.density);
          sendResponse(pageStatus());
          return false;
        }
        return undefined;
      });
    } catch (err) {
      /* messaging unavailable */
    }
    window.addEventListener('pagehide', function () {
      disable();
    });
  }

  globalThis.__CONTENTS_BLOCKER_TEARDOWN__ = function () {
    disable();
    globalThis.__CONTENTS_BLOCKER_ACTIVE__ = false;
  };

  if (!isTopWindow()) {
    bindSettings();
    return;
  }

  bindSettings();
  readDensity();
  runtime.pageState = 'off';
})();
