(function () {
  'use strict';

  function qs(sel, root) {
    return (root || document).querySelector(sel);
  }

  const sticky = qs('[data-sticky-ad]');
  if (sticky) {
    const start = sticky.getBoundingClientRect().top + window.scrollY;
    window.addEventListener('scroll', function () {
      if (window.scrollY > start) sticky.classList.add('is-stuck');
      else sticky.classList.remove('is-stuck');
    }, { passive: true });
  }

  const hideAd = qs('[data-hide-on-down]');
  if (hideAd) {
    let last = window.scrollY;
    window.addEventListener('scroll', function () {
      const now = window.scrollY;
      if (now > last + 4) hideAd.classList.add('is-hidden');
      if (now < last - 4) hideAd.classList.remove('is-hidden');
      last = now;
    }, { passive: true });
  }

  document.querySelectorAll('[data-close-ad]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const target = document.querySelector(btn.getAttribute('data-close-ad'));
      if (target) target.remove();
    });
  });

  const delayedClose = qs('[data-delayed-close]');
  if (delayedClose) {
    delayedClose.hidden = true;
    setTimeout(function () {
      delayedClose.hidden = false;
    }, 2000);
  }

  const delayedAdHost = qs('[data-delayed-ad-host]');
  if (delayedAdHost) {
    setTimeout(function () {
      const ad = document.createElement('ins');
      ad.className = 'adsbygoogle ad ad-inline';
      ad.id = 'delayed-ad';
      ad.textContent = '遅延広告';
      delayedAdHost.appendChild(ad);
    }, 2000);
  }

  const removeLast = qs('[data-remove-last-ad]');
  if (removeLast) {
    removeLast.addEventListener('click', function () {
      const ads = document.querySelectorAll('ins.adsbygoogle, [id^="div-gpt-ad-"], iframe[id^="google_ads_iframe_"]');
      if (ads.length) ads[ads.length - 1].remove();
    });
  }

  const openModal = qs('[data-open-modal]');
  const closeModal = qs('[data-close-modal]');
  const backdrop = qs('[data-modal]');
  if (openModal && backdrop) {
    openModal.addEventListener('click', function () {
      backdrop.classList.add('open');
      backdrop.setAttribute('aria-modal', 'true');
    });
  }
  if (closeModal && backdrop) {
    closeModal.addEventListener('click', function () {
      backdrop.classList.remove('open');
      backdrop.removeAttribute('aria-modal');
    });
  }

  const fsBtn = qs('[data-fullscreen]');
  if (fsBtn) {
    fsBtn.addEventListener('click', function () {
      const target = qs('[data-fs-target]') || document.documentElement;
      if (!document.fullscreenElement) target.requestFullscreen();
      else document.exitFullscreen();
    });
  }

  const spaRoot = qs('[data-spa-root]');
  if (spaRoot) {
    function render(route) {
      if (route === 'b') {
        spaRoot.innerHTML = '<h1>SPA ページ B</h1><p>広告のない画面です。</p>';
      } else {
        spaRoot.innerHTML =
          '<h1>SPA ページ A</h1><p>記事本文です。</p>' +
          '<ins class="adsbygoogle ad ad-inline" id="spa-ad">SPA広告</ins>';
      }
    }
    document.querySelectorAll('[data-spa-link]').forEach(function (link) {
      link.addEventListener('click', function (ev) {
        ev.preventDefault();
        const route = link.getAttribute('data-spa-link');
        history.pushState({ route: route }, '', '#' + route);
        render(route);
      });
    });
    window.addEventListener('popstate', function () {
      render((location.hash || '#a').slice(1));
    });
    render((location.hash || '#a').slice(1) || 'a');
  }
})();
