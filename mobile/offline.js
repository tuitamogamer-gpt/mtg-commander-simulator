// Included only in the generated iOS bundle, before the game's entry module.
(() => {
  'use strict';
  document.documentElement.dataset.iosOffline = 'true';
  const onlineSelector = '[data-menu-action="live"], [data-mode="online"], .mainmenu-account';
  document.addEventListener('click', event => {
    // Lists, comparisons and tools can insert new links after page load.
    // Capacitor maps a directory URL to the game, even for a nested guide.
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (link && !link.hasAttribute('download')) {
      const target = new URL(link.href, location.href);
      if (target.protocol === location.protocol && target.host === location.host &&
          /^\/(guides|decks|compare|videos|tools|learn|challenges|news|roadmap|press|privacy)\/(?:[a-z0-9-]+\/)?$/.test(target.pathname)) {
        target.pathname += 'index.html';
        link.href = target.href;
      }
    }
    const control = event.target instanceof Element ? event.target.closest(onlineSelector) : null;
    if (!control) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    alert('For accounts and private Live rooms, return to the app home screen and choose Play online.');
  }, true);
})();
