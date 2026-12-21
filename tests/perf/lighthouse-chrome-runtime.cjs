"use strict";
const os = require("node:os");
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { chromium } = require("@playwright/test");

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function availablePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

async function debuggerEndpoint(port, processHandle) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (processHandle.exitCode !== null) throw new Error("Chrome exited before debugger ready");
    try {
      const response = await fetch("http://127.0.0.1:" + port + "/json/version");
      if (response.ok) {
        const data = await response.json();
        if (data.webSocketDebuggerUrl) return data.webSocketDebuggerUrl;
      }
    } catch {
      // Browser is still starting.
    }
    await delay(500);
  }
  throw new Error("Chrome debugger did not become ready");
}

const CHROME_EXIT_TIMEOUT_MS = 5000;
const PROFILE_REMOVAL = { recursive: true, force: true, maxRetries: 5, retryDelay: 200 };

/**
 * Chrome keeps writing to its profile for a moment after SIGTERM; deleting the directory
 * straight away raced it (ENOTEMPTY) and failed an audit after every page had measured.
 * Wait for exit, retry the removal, and never let temp-dir cleanup change the result.
 */
async function stopChromeAndRemoveProfile(chrome, profile) {
  if (chrome && chrome.exitCode === null && chrome.signalCode === null) {
    const exited = new Promise((resolve) => chrome.once("exit", resolve));
    chrome.kill("SIGTERM");
    const timer = setTimeout(() => chrome.kill("SIGKILL"), CHROME_EXIT_TIMEOUT_MS);
    await exited;
    clearTimeout(timer);
  }
  if (!profile) return;
  try {
    fs.rmSync(profile, PROFILE_REMOVAL);
  } catch (error) {
    console.warn("Lighthouse: could not remove Chrome profile " + profile + ": " + error.message);
  }
}

/**
 * The one place that starts, connects to and stops the Chrome a Lighthouse runner
 * audits with (authenticated, public and backoffice), so they measure with the same
 * flags and end the same way. `close()` never throws: a runner's exit code comes from
 * its measurements only. lighthouse-chrome-runtime.test.cjs keeps it the only place.
 */
async function launchLighthouseChrome() {
  const port = await availablePort();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "fitvibe-lighthouse-"));
  const chrome = spawn(
    chromium.executablePath(),
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-extensions",
      "--disable-gpu",
      "--remote-debugging-address=127.0.0.1",
      "--remote-allow-origins=*",
      "--remote-debugging-port=" + port,
      "--user-data-dir=" + profile,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let browser;
  try {
    const endpoint = await debuggerEndpoint(port, chrome);
    browser = await chromium.connectOverCDP(endpoint);
    const context = browser.contexts()[0];
    if (!context) throw new Error("Lighthouse browser has no default context");
    const cachePage = await context.newPage();
    const cacheSession = await context.newCDPSession(cachePage);
    await cacheSession.send("Network.enable");
    return {
      port,
      endpoint,
      browser,
      context,
      async clearCache() {
        await cacheSession.send("Network.clearBrowserCache");
      },
      async close() {
        await cacheSession.detach().catch(() => undefined);
        await cachePage.close().catch(() => undefined);
        await browser.close().catch(() => undefined);
        await stopChromeAndRemoveProfile(chrome, profile);
      },
    };
  } catch (error) {
    await browser?.close().catch(() => undefined);
    await stopChromeAndRemoveProfile(chrome, profile);
    throw error;
  }
}

module.exports = { launchLighthouseChrome, stopChromeAndRemoveProfile };
