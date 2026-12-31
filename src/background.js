'use strict';

function clearLegacyEnabledFlag() {
  chrome.storage.local.remove('enabled');
}

function ensureDensityDefault() {
  chrome.storage.local.get(['density'], function (stored) {
    if (!stored || stored.density == null) {
      chrome.storage.local.set({ density: 10 });
    }
  });
}

chrome.runtime.onInstalled.addListener(function () {
  clearLegacyEnabledFlag();
  ensureDensityDefault();
});

chrome.runtime.onStartup.addListener(function () {
  clearLegacyEnabledFlag();
});
