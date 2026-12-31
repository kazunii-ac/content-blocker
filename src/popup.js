(function () {
  'use strict';

  const enabledInput = document.getElementById('enabled');
  const densityInput = document.getElementById('density');
  const densityValue = document.getElementById('density-value');
  const statusEl = document.getElementById('status');

  const SCRIPT_FILES = [
    'lib/ns.js',
    'lib/domains.js',
    'lib/geometry.js',
    'lib/select-rules.js',
    'lib/state.js',
    'lib/theme.js',
    'lib/detect.js',
    'lib/overlay.js',
    'data/rules-data.js',
    'content.js',
  ];

  let pollTimer = 0;
  let currentTabId = null;
  let applyingToggle = false;

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function renderDensity(value) {
    densityInput.value = String(value);
    densityValue.textContent = String(value) + '%';
  }

  function classifyUrl(url) {
    const value = String(url || '');
    if (!value) return 'unknown';
    if (
      value.startsWith('chrome://') ||
      value.startsWith('chrome-extension://') ||
      value.startsWith('edge://') ||
      value.startsWith('about:') ||
      value.startsWith('devtools://') ||
      value.startsWith('https://chrome.google.com/webstore') ||
      value.startsWith('https://chromewebstore.google.com') ||
      value.endsWith('.pdf') ||
      value.includes('/pdf')
    ) {
      return 'unsupported';
    }
    if (value.startsWith('http://') || value.startsWith('https://')) return 'ok';
    return 'unsupported';
  }

  function queryActiveTab() {
    return new Promise(function (resolve) {
      chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
        resolve((tabs && tabs[0]) || null);
      });
    });
  }

  function sendToTab(tabId, message) {
    return new Promise(function (resolve) {
      try {
        chrome.tabs.sendMessage(tabId, message, function (response) {
          if (chrome.runtime.lastError || !response) {
            resolve(null);
            return;
          }
          resolve(response);
        });
      } catch (err) {
        resolve(null);
      }
    });
  }

  function injectScripts(tabId) {
    return new Promise(function (resolve, reject) {
      chrome.scripting.executeScript(
        {
          target: { tabId: tabId, allFrames: false },
          files: SCRIPT_FILES,
        },
        function () {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve();
        }
      );
    });
  }

  async function ensureInjected(tabId) {
    const existing = await sendToTab(tabId, { type: 'cb:getStatus' });
    if (existing) return existing;
    await injectScripts(tabId);
    return sendToTab(tabId, { type: 'cb:getStatus' });
  }

  async function refreshStatus() {
    const tab = await queryActiveTab();
    currentTabId = tab && tab.id != null ? tab.id : null;
    if (!tab || tab.id == null) {
      enabledInput.checked = false;
      enabledInput.disabled = true;
      setStatus('このページでは使えません');
      return;
    }
    const kind = classifyUrl(tab.url);
    if (kind === 'unsupported') {
      enabledInput.checked = false;
      enabledInput.disabled = true;
      setStatus('このページでは使えません');
      return;
    }
    enabledInput.disabled = false;
    const response = await sendToTab(tab.id, { type: 'cb:getStatus' });
    if (response) {
      if (!applyingToggle) enabledInput.checked = Boolean(response.enabled);
      setStatus(response.message || '状態を確認できません');
      return;
    }
    if (!applyingToggle) enabledInput.checked = false;
    setStatus('このページは通常表示です');
  }

  async function setPageEnabled(enabled) {
    const tab = await queryActiveTab();
    currentTabId = tab && tab.id != null ? tab.id : null;
    if (!tab || tab.id == null) {
      enabledInput.checked = false;
      setStatus('このページでは使えません');
      return;
    }
    const kind = classifyUrl(tab.url);
    if (kind !== 'ok' && kind !== 'unknown') {
      enabledInput.checked = false;
      setStatus('このページでは使えません');
      return;
    }
    applyingToggle = true;
    try {
      if (enabled) {
        const ready = await ensureInjected(tab.id);
        if (!ready) {
          enabledInput.checked = false;
          setStatus('このページでは使えません');
          return;
        }
        const response = await sendToTab(tab.id, { type: 'cb:setEnabled', enabled: true });
        if (!response) {
          enabledInput.checked = false;
          setStatus('このページでは使えません');
          return;
        }
        enabledInput.checked = true;
        setStatus(response.message || '状態を確認できません');
        return;
      }
      const response = await sendToTab(tab.id, { type: 'cb:setEnabled', enabled: false });
      enabledInput.checked = false;
      setStatus((response && response.message) || 'このページは通常表示です');
    } catch (err) {
      enabledInput.checked = false;
      setStatus('このページでは使えません');
    } finally {
      applyingToggle = false;
    }
  }

  enabledInput.addEventListener('change', function () {
    setPageEnabled(enabledInput.checked);
  });

  densityInput.addEventListener('input', function () {
    const value = Number(densityInput.value);
    renderDensity(value);
    chrome.storage.local.set({ density: value }, function () {
      if (currentTabId == null) return;
      sendToTab(currentTabId, { type: 'cb:setDensity', density: value });
    });
  });

  chrome.storage.local.get(['density'], function (stored) {
    const density = stored && stored.density != null ? Number(stored.density) : 10;
    renderDensity(density);
    refreshStatus();
  });

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== 'local') return;
    if (changes.density) renderDensity(Number(changes.density.newValue));
  });

  pollTimer = window.setInterval(refreshStatus, 500);
  window.addEventListener('unload', function () {
    window.clearInterval(pollTimer);
  });
})();
