'use strict';

const fs = require('node:fs');
const path = require('node:path');

let chromium;
let usingPatchright = false;
try {
  ({ chromium } = require('patchright'));
  usingPatchright = true;
  console.log('[stealth] Loaded Patchright driver (Runtime.enable leak patched).');
} catch {
  ({ chromium } = require('playwright'));
  console.warn('[stealth] WARNING: patchright NOT found — fell back to stock playwright (Runtime.enable leak active)!');
}

const CLEAN_ARGS = [
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-search-engine-choice-screen',
  '--hide-crash-restore-bubble',
  '--start-maximized',
  '--disable-features=CalculateNativeWinOcclusion',
];

const IGNORED_PLAYWRIGHT_ARGS = [
  '--enable-automation',
  '--disable-extensions',
  '--disable-component-extensions-with-background-pages',
  '--use-angle=swiftshader',
  '--use-gl=angle',
  '--disable-popup-blocking',
  '--disable-default-apps',
  '--disable-component-update',
  '--metrics-recording-only',
  '--no-service-autorun',
  '--no-startup-window',
  '--no-sandbox',
];

const BROWSER_CANDIDATES = [
  {
    channel: 'chrome',
    paths: [
      path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ],
  },
  {
    channel: 'msedge',
    paths: [
      path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ],
  },
];

function resolveChannel() {
  const forced = process.env.BROWSER_CHANNEL;
  if (forced) return forced === 'chromium' ? null : forced;
  for (const candidate of BROWSER_CANDIDATES) {
    if (candidate.paths.some((p) => p && fs.existsSync(p))) return candidate.channel;
  }
  return null;
}

function installStealth() {
  try {
    if (navigator.webdriver === true) {
      const proto = Object.getPrototypeOf(navigator);
      if (proto) {
        Object.defineProperty(proto, 'webdriver', {
          get: () => false,
          enumerable: true,
          configurable: true,
        });
      }
    }
  } catch {}
}

const cdpSessions = new WeakMap();

async function ensureNativeWindowAwake(page) {
  if (!page || page.isClosed()) return;
  const apply = async () => {
    if (!page || page.isClosed()) return;
    try {
      let cdp = cdpSessions.get(page);
      if (!cdp) {
        cdp = await page.context().newCDPSession(page);
        cdpSessions.set(page, cdp);
      }
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
      await cdp.send('Page.setWebLifecycleState', { state: 'active' }).catch(() => {});
    } catch {}
  };

  await apply();
  if (!page.__magnumAwakeHooked) {
    page.__magnumAwakeHooked = true;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) {
        apply().catch(() => {});
      }
    });
    page.on('domcontentloaded', () => {
      apply().catch(() => {});
    });
  }
}

async function focusPageContent(page) {
  if (!page || page.isClosed()) return;
  await ensureNativeWindowAwake(page).catch(() => {});
  await page.evaluate(() => {
    try { window.focus(); } catch {}
    const sel = '#chat-input, div.ProseMirror[data-composer-markdown], #prompt-textarea, textarea[placeholder*="Start typing"], textarea, [contenteditable="true"]';
    const el = Array.from(document.querySelectorAll(sel)).reverse().find((e) => {
      const r = e.getBoundingClientRect();
      return r && r.width > 10 && r.height > 10;
    });
    if (el && typeof el.focus === 'function') {
      try { el.focus(); } catch {}
    }
  }).catch(() => {});
}

function sanitizeRestoredSession(userDataDir) {
  try {
    const prefPath = path.join(userDataDir, 'Default', 'Preferences');
    if (fs.existsSync(prefPath)) {
      const prefs = JSON.parse(fs.readFileSync(prefPath, 'utf8'));
      prefs.profile = prefs.profile || {};
      if (prefs.profile.exit_type !== 'Normal') {
        prefs.profile.exit_type = 'Normal';
        fs.writeFileSync(prefPath, JSON.stringify(prefs));
      }
    }
  } catch {}
}

async function launchStealthContext(userDataDir, options = {}) {
  sanitizeRestoredSession(userDataDir);
  const channel = options.channel !== undefined ? options.channel : resolveChannel();
  const locale = options.locale || process.env.STEALTH_LOCALE || 'en-US';
  const headless = false;
  const proxyServer = options.proxyUrl || process.env.MAGNUM_PROXY_URL || '';

  const launchOpts = {
    headless,
    channel: channel || undefined,
    viewport: options.viewport || null,
    locale,
    acceptDownloads: true,
    chromiumSandbox: true,
    args: usingPatchright
      ? CLEAN_ARGS
      : ['--disable-blink-features=AutomationControlled', ...CLEAN_ARGS],
    ignoreDefaultArgs: usingPatchright
      ? ['--no-sandbox']
      : IGNORED_PLAYWRIGHT_ARGS,
  };

  if (process.env.MAGNUM_HTTP_MODE === 'HTTP/1.1') {
    launchOpts.args = [...launchOpts.args, '--disable-http2'];
  }
  if (proxyServer && String(proxyServer).trim()) {
    launchOpts.proxy = { server: String(proxyServer).trim() };
  }

  const context = await chromium.launchPersistentContext(userDataDir, launchOpts);

  if (!usingPatchright) {
    await context.addInitScript(installStealth);
  }

  if (process.env.STEALTH_DEBUG === '1') {
    console.log(`[stealth] engine=${usingPatchright ? 'patchright' : 'playwright'} channel=${channel || 'chromium'} locale=${locale}`);
  }

  return context;
}

module.exports = {
  launchStealthContext,
  installStealth,
  resolveChannel,
  ensureNativeWindowAwake,
  focusPageContent,
  usingPatchright,
};
