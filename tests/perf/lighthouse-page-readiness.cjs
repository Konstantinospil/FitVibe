"use strict";

// Reuse production component landmarks. Calendar is marked by its surface class
// and labelled region (ADR-058: the app shell owns the only <main>) rather than
// the data-app-surface marker of other pages.
const surfaceSelectors = Object.freeze({
  "/": '[data-app-surface="home"]',
  "/calendar": ".calendar-surface[aria-labelledby='calendar-title']",
  "/journal": '[data-app-surface="journal"]',
  "/log": '[data-app-surface="log"]',
  "/start": '[data-app-surface="start"]',
  "/insights": '[data-app-surface="insights"]',
  "/library": '[data-app-surface="library"]',
  "/dashboard": '[data-app-surface="dashboard"]',
  "/badges": '[data-app-surface="badges"]',
  "/points": '[data-app-surface="points"]',
  "/social": '[data-app-surface="social"]',
  "/settings": '[data-app-surface="settings"]',
});
function getPageReadySelector(pathname) {
  return surfaceSelectors[pathname] ?? '[data-component="legal-document-shell"]';
}
module.exports = { getPageReadySelector };
