chrome.runtime.onInstalled.addListener(function () {
  chrome.storage.local.get(['enabled', 'density'], function (stored) {
    const next = {};
    if (!Object.prototype.hasOwnProperty.call(stored, 'enabled')) next.enabled = false;
    if (!Object.prototype.hasOwnProperty.call(stored, 'density')) next.density = 10;
    if (Object.keys(next).length) chrome.storage.local.set(next);
  });
});
