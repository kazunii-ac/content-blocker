(function () {
  'use strict';

  const enabledInput = document.getElementById('enabled');
  const densityInput = document.getElementById('density');
  const densityValue = document.getElementById('density-value');
  const statusEl = document.getElementById('status');

  let pollTimer = 0;

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function renderDensity(value) {
    densityInput.value = String(value);
    densityValue.textContent = String(value) + '%';
  }

  function classifyTab(tab) {
    if (!tab) return 'disconnected';
    const url = tab.url || '';
    if (!url) return 'unknown';
    if (
      url.startsWith('chrome://') ||
      url.startsWith('chrome-extension://') ||
      url.startsWith('edge://') ||
      url.startsWith('about:') ||
      url.startsWith('devtools://') ||
      url.startsWith('https://chrome.google.com/webstore') ||
      url.startsWith('https://chromewebstore.google.com') ||
      url.endsWith('.pdf') ||
      url.includes('/pdf')
    ) {
      return 'unsupported';
    }
    if (url.startsWith('http://') || url.startsWith('https://')) return 'ok';
    return 'unsupported';
  }

  function queryTabs(query) {
    return new Promise(function (resolve) {
      chrome.tabs.query(query, function (tabs) {
        resolve(tabs || []);
      });
    });
  }

  function queryActiveTab() {
    return queryTabs({ active: true, currentWindow: true }).then(function (tabs) {
      return tabs[0] || null;
    });
  }

  function sendStatus(tabId) {
    return new Promise(function (resolve) {
      try {
        chrome.tabs.sendMessage(tabId, { type: 'cb:getStatus' }, function (response) {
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

  async function refreshStatus() {
    const tab = await queryActiveTab();
    if (tab && tab.id != null) {
      const response = await sendStatus(tab.id);
      if (response) {
        setStatus(response.message || '状態を確認できません');
        return;
      }
    }
    const others = await queryTabs({ currentWindow: true });
    for (let i = 0; i < others.length; i += 1) {
      const candidate = others[i];
      if (!candidate || candidate.id == null || (tab && candidate.id === tab.id)) continue;
      const response = await sendStatus(candidate.id);
      if (response) {
        setStatus(response.message || '状態を確認できません');
        return;
      }
    }
    if (!tab || tab.id == null) {
      setStatus('ページを再読み込みしてください');
      return;
    }
    const kind = classifyTab(tab);
    if (kind === 'unsupported') {
      setStatus('このページでは使えません');
      return;
    }
    setStatus('ページを再読み込みしてください');
  }

  function saveSettings(partial) {
    chrome.storage.local.set(partial, function () {
      refreshStatus();
    });
  }

  enabledInput.addEventListener('change', function () {
    saveSettings({ enabled: enabledInput.checked });
  });

  densityInput.addEventListener('input', function () {
    const value = Number(densityInput.value);
    renderDensity(value);
    saveSettings({ density: value });
  });

  chrome.storage.local.get(['enabled', 'density'], function (stored) {
    enabledInput.checked = Boolean(stored && stored.enabled);
    const density = stored && stored.density != null ? Number(stored.density) : 10;
    renderDensity(density);
    refreshStatus();
  });

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== 'local') return;
    if (changes.enabled) enabledInput.checked = Boolean(changes.enabled.newValue);
    if (changes.density) renderDensity(Number(changes.density.newValue));
    refreshStatus();
  });

  pollTimer = window.setInterval(refreshStatus, 500);
  window.addEventListener('unload', function () {
    window.clearInterval(pollTimer);
  });
})();
