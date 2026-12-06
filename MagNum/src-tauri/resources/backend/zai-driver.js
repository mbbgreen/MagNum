'use strict';

const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { ensureNativeWindowAwake } = require('./stealth');

const ZAI_URL = 'https://chat.z.ai/';
const ZAI_NEW_CHAT = 'https://chat.z.ai/';
const ZAI_LOGIN_URL = 'https://chat.z.ai/auth';
const ZAI_MODEL = process.env.MAGNUM_ZAI_MODEL || 'GLM-5.3-Flash';
const ZAI_EFFORT_LEVELS = ['low', 'high', 'max'];

const COMPOSER_SEL = [
  'textarea#chat-input',
  '#chat-input',
  'textarea[placeholder*="Send a Message" i]',
  '.messageInputContainer textarea'
].join(', ');

const SEND_SEL = [
  '#send-message-button',
  'button.sendMessageButton',
  'button[aria-label="Send Message"]',
  '.messageInputContainer form button[type="submit"]'
].join(', ');

const MODEL_BTN_SEL = [
  'button.modelSelectorButton',
  'button[aria-label="Select a model"]',
  '#model-selector-input-x-preview-l-button'
].join(', ');

const ZAI_MSG = {
  en: {
    closed: 'Z.ai session was closed. Please reconnect.',
    notReady: 'Z.ai is not ready to receive messages yet. If a sign-in window is open, please sign in first.',
    sendFailed: 'Could not send message to Z.ai. Please start a new chat and try again.',
    cancelled: 'Task was cancelled by user.',
    thinking: 'Z.ai (GLM-5.3-Flash) is thinking and writing...',
    preparing: 'Z.ai (GLM-5.3-Flash) is preparing response...',
    errorPrefix: (e) => `Z.ai error: ${e}`,
    timeout: 'Z.ai response timed out before completion. Please re-send your prompt.',
    mediaRejected: 'Z.ai rejected the attached file.',
    captchaWaiting: 'Waiting for CAPTCHA verification in the Z.ai window...',
    captchaResolved: 'CAPTCHA verified — waiting for Z.ai response...'
  },
  fa: {
    closed: 'اتصال با \u200FZ.ai\u200F قطع شده است. لطفاً دوباره متصل شوید.',
    notReady: '\u200FZ.ai\u200F هنوز آماده دریافت پیام نیست. اگر پنجره ورود باز است، ابتدا وارد حساب خود شوید.',
    sendFailed: 'ارسال پیام به \u200FZ.ai\u200F انجام نشد. لطفاً یک گفتگوی جدید باز کنید و دوباره تلاش کنید.',
    cancelled: 'عملیات توسط کاربر متوقف شد.',
    thinking: '\u200FZ.ai (GLM-5.3-Flash)\u200F در حال فکر کردن و نوشتن است...',
    preparing: '\u200FZ.ai (GLM-5.3-Flash)\u200F در حال آماده‌سازی پاسخ است...',
    errorPrefix: (e) => `خطای \u200FZ.ai\u200F: \u200F${e}\u200F`,
    timeout: 'زمان انتظار برای دریافت پاسخ \u200FZ.ai\u200F به پایان رسید. لطفاً پیام خود را دوباره بفرستید.',
    mediaRejected: 'فایل پیوست‌شده توسط \u200FZ.ai\u200F پذیرفته نشد.',
    captchaWaiting: 'در انتظار حل کپچا در پنجره \u200FZ.ai\u200F...',
    captchaResolved: 'کپچا تأیید شد — در انتظار پاسخ \u200FZ.ai\u200F...'
  }
};

function normalizeEffort(lv) {
  const s = String(lv || '').trim().toLowerCase();
  if (s === 'low' || s === 'max') return s;
  return 'high';
}

function runPsEncoded(script, extraEnv = {}) {
  return new Promise((resolve) => {
    const b64 = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-WindowStyle', 'Hidden', '-EncodedCommand', b64],
      { windowsHide: true, timeout: 10000, env: { ...process.env, ...extraEnv } },
      (err, stdout) => resolve(err ? '' : String(stdout || '').trim())
    );
  });
}

function injectPromptZaiFallback({ selector, content }) {
  const norm = (s) => (s || '').replace(/\r/g, '').replace(/\u00a0/g, ' ').trim();
  const el = document.querySelector(selector);
  if (!el) return { ok: false, via: 'no-input' };
  el.focus();

  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set
    || Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (setter) setter.call(el, ''); else el.value = '';
  el.dispatchEvent(new Event('input', { bubbles: true }));

  if (setter) setter.call(el, content); else el.value = content;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));

  const got = norm(el.value || '');
  const want = norm(content);
  return { ok: got === want, via: 'textarea-native-fallback' };
}

class ZaiDriver {
  constructor(page) {
    this.page = page;
    this.isAborted = false;
    this.thinkingLevel = 'high';
    this._baseline = null;
    this.lang = 'en';
    this._onCaptcha = null;
    this._cursor = null;
  }

  t(key, ...args) {
    const table = ZAI_MSG[this.lang === 'fa' ? 'fa' : 'en'] || ZAI_MSG.en;
    const v = table[key];
    return typeof v === 'function' ? v(...args) : v;
  }

  abort() {
    this.isAborted = true;
    this.clickStopButton().catch(() => {});
  }

  async _getViewport() {
    const vp = this.page.viewportSize();
    if (vp && vp.width > 100 && vp.height > 100) return vp;
    return await this.page.evaluate(() => ({
      width: window.innerWidth || 1280,
      height: window.innerHeight || 800
    })).catch(() => ({ width: 1280, height: 800 }));
  }

  async humanMoveTo(targetX, targetY) {
    if (!this.page || this.page.isClosed()) return;
    const vp = await this._getViewport();
    if (!this._cursor) {
      this._cursor = {
        x: Math.round(vp.width * (0.28 + Math.random() * 0.44)),
        y: Math.round(vp.height * (0.42 + Math.random() * 0.36))
      };
      await this.page.mouse.move(this._cursor.x, this._cursor.y).catch(() => {});
    }

    const start = this._cursor;
    const dx = targetX - start.x;
    const dy = targetY - start.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 3) {
      await this.page.mouse.move(targetX, targetY);
      this._cursor = { x: targetX, y: targetY };
      return;
    }

    const spread = Math.min(95, Math.max(14, dist * (0.14 + Math.random() * 0.18)));
    const sign = Math.random() < 0.5 ? 1 : -1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const tCtrl = 0.32 + Math.random() * 0.36;
    const cx = start.x + dx * tCtrl + nx * spread * sign;
    const cy = start.y + dy * tCtrl + ny * spread * sign;

    const steps = Math.min(26, Math.max(10, Math.round(dist / 30) + Math.floor(Math.random() * 6)));
    for (let i = 1; i <= steps; i++) {
      if (this.isAborted || !this.page || this.page.isClosed()) break;
      const rawT = i / steps;
      const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
      const inv = 1 - t;
      const jitter = i < steps ? (Math.random() - 0.5) * 2.4 : 0;
      const x = inv * inv * start.x + 2 * inv * t * cx + t * t * targetX + jitter;
      const y = inv * inv * start.y + 2 * inv * t * cy + t * t * targetY + jitter;
      await this.page.mouse.move(x, y);
      await this.page.waitForTimeout(Math.floor(Math.random() * 11) + 6);
    }

    if (dist > 140 && Math.random() < 0.45) {
      const overX = targetX + (Math.random() - 0.5) * 6;
      const overY = targetY + (Math.random() - 0.5) * 4;
      await this.page.mouse.move(overX, overY, { steps: 2 }).catch(() => {});
      await this.page.waitForTimeout(Math.floor(Math.random() * 35) + 25);
      await this.page.mouse.move(targetX, targetY, { steps: 2 }).catch(() => {});
    }
    this._cursor = { x: targetX, y: targetY };
  }

  async humanClick(target) {
    if (!this.page || this.page.isClosed()) return false;
    try {
      let locator = null;
      if (typeof target === 'string') locator = this.page.locator(target).last();
      else if (target && typeof target.boundingBox === 'function') locator = target;
      if (!locator) return false;

      await locator.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
      const box = await locator.boundingBox({ timeout: 2000 }).catch(() => null);
      if (!box || box.width <= 0 || box.height <= 0) return false;

      const x = box.x + box.width * (0.28 + Math.random() * 0.44);
      const y = box.y + box.height * (0.28 + Math.random() * 0.44);
      await this.humanMoveTo(x, y);
      await this.page.waitForTimeout(Math.floor(Math.random() * 65) + 40);
      await this.page.mouse.down();
      await this.page.waitForTimeout(Math.floor(Math.random() * 55) + 38);
      await this.page.mouse.up();
      return true;
    } catch {
      return false;
    }
  }

  async _warmUpIfNeeded() {
    if (!this.page || this.page.isClosed()) return;
    await ensureNativeWindowAwake(this.page).catch(() => {});
    if (this.page.__zaiWarmedUp) return;
    this.page.__zaiWarmedUp = true;

    try {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const ready = await this.page.evaluate(() => {
          const trigger = document.querySelector('#chat-captcha-trigger');
          const composer = document.querySelector('#chat-input, textarea');
          return document.readyState === 'complete' && Boolean(trigger && composer);
        }).catch(() => false);
        if (ready) break;
        await this.page.waitForTimeout(250);
      }

      const vp = await this._getViewport();
      await this.humanMoveTo(
        Math.round(vp.width * (0.34 + Math.random() * 0.30)),
        Math.round(vp.height * (0.34 + Math.random() * 0.25))
      );
      await this.page.waitForTimeout(Math.floor(Math.random() * 260) + 220);
      await this.page.mouse.wheel(0, Math.floor(Math.random() * 60) - 30).catch(() => {});
      await this.page.waitForTimeout(Math.floor(Math.random() * 200) + 180);
      await this.humanMoveTo(
        Math.round(vp.width * (0.40 + Math.random() * 0.22)),
        Math.round(vp.height * (0.55 + Math.random() * 0.20))
      );
      await this.page.waitForTimeout(Math.floor(Math.random() * 350) + 350);
    } catch {}
  }

  async _readSelectorButtonState() {
    return this.page.evaluate((sel) => {
      const btn = document.querySelector(sel);
      if (!btn) return null;
      const txt = (btn.innerText || btn.textContent || '').replace(/\s+/g, ' ').trim();
      const spans = Array.from(btn.querySelectorAll('span')).map(s => (s.innerText || '').trim()).filter(Boolean);
      return { txt, spans };
    }, MODEL_BTN_SEL).catch(() => null);
  }

  async _readMenuEffort() {
    return this.page.evaluate(() => {
      const menu = Array.from(document.querySelectorAll('[role="menu"][data-state="open"], [data-radix-popper-content-wrapper]'))
        .find(el => {
          const r = el.getBoundingClientRect();
          return r && r.width > 50 && r.height > 50;
        });
      if (!menu) return null;
      const txt = (menu.innerText || menu.textContent || '').replace(/\s+/g, ' ');
      const m = txt.match(/\bEffort\s+(Low|High|Max)\b/i);
      if (m) return m[1].toLowerCase();
      const slider = menu.querySelector('[role="slider"], input[type="range"]');
      if (slider) {
        const vt = (slider.getAttribute('aria-valuetext') || '').toLowerCase();
        if (vt === 'low' || vt === 'high' || vt === 'max') return vt;
      }
      return null;
    }).catch(() => null);
  }

  async _ensureMenuOpen() {
    const isOpen = await this.page.evaluate(() => {
      return Array.from(document.querySelectorAll('[role="menu"][data-state="open"], [data-radix-popper-content-wrapper]'))
        .some(el => {
          const r = el.getBoundingClientRect();
          return r && r.width > 50 && r.height > 50;
        });
    }).catch(() => false);
    if (isOpen) return true;

    const btn = this.page.locator(MODEL_BTN_SEL).first();
    if (!(await btn.isVisible({ timeout: 1500 }).catch(() => false))) return false;
    const clicked = await this.humanClick(btn);
    if (!clicked) return false;
    await this.page.waitForTimeout(480);
    return true;
  }

  async ensureModelAndEffort(wantedModel = ZAI_MODEL, wantedEffort = this.thinkingLevel) {
    if (!this.page || this.page.isClosed()) return false;
    const targetEffort = normalizeEffort(wantedEffort);
    const targetModelRe = new RegExp(wantedModel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

    try {
      const pre = await this._readSelectorButtonState();
      if (pre) {
        const hasModel = targetModelRe.test(pre.txt);
        const hasEffort = new RegExp(`\\b${targetEffort}\\b`, 'i').test(pre.txt);
        if (hasModel && hasEffort) {
          this.thinkingLevel = targetEffort;
          return true;
        }
      }

      if (!(await this._ensureMenuOpen())) return false;

      const currentAfterOpen = await this._readSelectorButtonState();
      if (!currentAfterOpen || !targetModelRe.test(currentAfterOpen.txt)) {
        const tagged = await this.page.evaluate((modelName) => {
          document.querySelectorAll('[data-magnum-zai-model]').forEach(el => el.removeAttribute('data-magnum-zai-model'));
          const menus = Array.from(document.querySelectorAll('[role="menu"][data-state="open"], [data-radix-popper-content-wrapper]'));
          const menu = menus.find(m => { const r = m.getBoundingClientRect(); return r.width > 50 && r.height > 50; });
          if (!menu) return false;
          const lower = modelName.toLowerCase();
          const items = Array.from(menu.querySelectorAll('[role="menuitem"], [role="menuitemradio"], [role="option"], button, div'));
          let match = items.find(el => {
            const firstLine = (el.innerText || '').trim().split('\n')[0].trim().toLowerCase();
            return firstLine === lower;
          });
          if (!match) {
            match = items.find(el => {
              const t = (el.innerText || '').trim().toLowerCase();
              return t.includes(lower) && el.children.length <= 4;
            });
          }
          if (!match) return false;
          match.setAttribute('data-magnum-zai-model', '1');
          return true;
        }, wantedModel).catch(() => false);

        if (tagged) {
          const itemLoc = this.page.locator('[data-magnum-zai-model="1"]').first();
          await this.humanClick(itemLoc);
          await this.page.evaluate(() => {
            document.querySelectorAll('[data-magnum-zai-model]').forEach(el => el.removeAttribute('data-magnum-zai-model'));
          }).catch(() => {});
          await this.page.waitForTimeout(480);
        }
      }

      if ((await this._readMenuEffort()) !== targetEffort) {
        await this._ensureMenuOpen();

        for (let attempt = 1; attempt <= 2; attempt++) {
          if ((await this._readMenuEffort()) === targetEffort) break;

          const trackInfo = await this.page.evaluate(() => {
            const menus = Array.from(document.querySelectorAll('[role="menu"][data-state="open"], [data-radix-popper-content-wrapper]'));
            const menu = menus.find(m => { const r = m.getBoundingClientRect(); return r.width > 50 && r.height > 50; });
            if (!menu) return null;

            const slider = menu.querySelector('[role="slider"], input[type="range"]');
            if (slider) {
              let track = slider;
              for (let i = 0; i < 4 && track; i++) {
                const r = track.getBoundingClientRect();
                if (r.width >= 100 && r.height >= 14 && r.height <= 64) break;
                track = track.parentElement;
              }
              const r = (track || slider).getBoundingClientRect();
              const sr = slider.getBoundingClientRect();
              return {
                x: r.left, y: r.top, width: r.width, height: r.height,
                thumbX: sr.left + sr.width / 2, thumbY: sr.top + sr.height / 2,
                hasRoleSlider: true
              };
            }

            const effortLeaf = Array.from(menu.querySelectorAll('span, div, p, label'))
              .find(el => el.children.length === 0 && /^Effort$/i.test((el.textContent || '').trim()));
            if (effortLeaf) {
              let boxParent = effortLeaf.parentElement;
              for (let up = 0; up < 3 && boxParent && boxParent !== menu; up++) {
                const candidate = Array.from(boxParent.querySelectorAll('div, span')).find(el => {
                  if (el.contains(effortLeaf)) return false;
                  const r = el.getBoundingClientRect();
                  return r.width >= 100 && r.height >= 16 && r.height <= 56;
                });
                if (candidate) {
                  const r = candidate.getBoundingClientRect();
                  return { x: r.left, y: r.top, width: r.width, height: r.height, hasRoleSlider: false };
                }
                boxParent = boxParent.parentElement;
              }
            }
            return null;
          }).catch(() => null);

          if (trackInfo && trackInfo.width > 40) {
            const frac = targetEffort === 'low' ? 0.12 : targetEffort === 'max' ? 0.88 : 0.50;
            const clickX = trackInfo.x + trackInfo.width * frac;
            const clickY = trackInfo.y + trackInfo.height * 0.50;

            await this.humanMoveTo(clickX, clickY);
            await this.page.waitForTimeout(45);
            await this.page.mouse.down();
            await this.page.waitForTimeout(45);
            await this.page.mouse.up();
            await this.page.waitForTimeout(320);

            if ((await this._readMenuEffort()) === targetEffort) break;

            if (trackInfo.thumbX != null) {
              await this.humanMoveTo(trackInfo.thumbX, trackInfo.thumbY);
              await this.page.mouse.down();
              await this.humanMoveTo(clickX, clickY);
              await this.page.waitForTimeout(45);
              await this.page.mouse.up();
              await this.page.waitForTimeout(320);
              if ((await this._readMenuEffort()) === targetEffort) break;
            }

            if (trackInfo.hasRoleSlider) {
              const sliderLoc = this.page.locator('[role="menu"][data-state="open"] [role="slider"], [data-radix-popper-content-wrapper] [role="slider"], [role="menu"][data-state="open"] input[type="range"]').first();
              await sliderLoc.focus().catch(() => {});
              await this.page.keyboard.press('Home').catch(() => {});
              await this.page.waitForTimeout(150);
              const steps = targetEffort === 'low' ? 0 : targetEffort === 'high' ? 1 : 2;
              for (let s = 0; s < steps; s++) {
                if ((await this._readMenuEffort()) === targetEffort) break;
                await this.page.keyboard.press('ArrowRight').catch(() => {});
                await this.page.waitForTimeout(150);
              }
            }
          }
        }
      }

      await this.page.keyboard.press('Escape').catch(() => {});
      await this.page.waitForTimeout(220);

      const finalBtn = await this._readSelectorButtonState();
      if (finalBtn) {
        const efMatch = finalBtn.txt.match(/\b(Low|High|Max)\b/i);
        if (efMatch) this.thinkingLevel = efMatch[1].toLowerCase();
      } else {
        this.thinkingLevel = targetEffort;
      }
      console.log(`✅ Z.ai model/effort: ${finalBtn ? finalBtn.txt : `${wantedModel} ${targetEffort}`}`);
      return true;
    } catch (e) {
      console.warn('⚠️ Z.ai ensureModelAndEffort warning:', e.message);
      await this.page.keyboard.press('Escape').catch(() => {});
      return false;
    }
  }

  async ensureModel(wantedModel = ZAI_MODEL) {
    return this.ensureModelAndEffort(wantedModel, this.thinkingLevel);
  }

  async setThinkingLevel(level = 'high') {
    const target = normalizeEffort(level);
    this.thinkingLevel = target;
    return this.ensureModelAndEffort(ZAI_MODEL, target);
  }

  async setDeepThink(enable = true) {
    return this.setThinkingLevel(enable ? 'high' : 'low');
  }

  async findInputElement() {
    for (const sel of COMPOSER_SEL.split(', ')) {
      const loc = this.page.locator(sel).last();
      if (await loc.isVisible({ timeout: 800 }).catch(() => false)) return loc;
    }
    return null;
  }

  async clickStopButton() {
    if (!this.page || this.page.isClosed()) return false;
    try {
      const tagged = await this.page.evaluate(() => {
        document.querySelectorAll('[data-magnum-zai-stop]').forEach(el => el.removeAttribute('data-magnum-zai-stop'));
        const visible = (el) => {
          if (!el) return false;
          const r = el.getBoundingClientRect();
          if (!r || r.width < 4 || r.height < 4) return false;
          const st = window.getComputedStyle(el);
          return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
        };
        const hasStopRect = (svg) => {
          if (!svg) return false;
          return Array.from(svg.querySelectorAll('rect')).some(r => !r.closest('clipPath, defs'));
        };
        const form = document.querySelector('.messageInputContainer form') || document;
        const btns = Array.from(form.querySelectorAll('button')).filter(visible);
        const stop = btns.find(b => {
          if (b.id === 'upload-file-button' || b.id === 'model-selector-input-x-preview-l-button') return false;
          const aria = (b.getAttribute('aria-label') || b.getAttribute('title') || '').toLowerCase();
          const id = (b.id || '').toLowerCase();
          if (/stop/i.test(aria) || /stop/i.test(id)) return true;
          if (b.id !== 'send-message-button' && hasStopRect(b.querySelector('svg'))) return true;
          return false;
        });
        if (!stop) return false;
        stop.setAttribute('data-magnum-zai-stop', '1');
        return true;
      }).catch(() => false);
      if (!tagged) return false;
      const clicked = await this.humanClick(this.page.locator('[data-magnum-zai-stop="1"]').first());
      await this.page.evaluate(() => {
        document.querySelectorAll('[data-magnum-zai-stop]').forEach(el => el.removeAttribute('data-magnum-zai-stop'));
      }).catch(() => {});
      return clicked;
    } catch {
      return false;
    }
  }

  async clickContinueButton() {
    if (!this.page || this.page.isClosed()) return false;
    try {
      const loc = this.page.locator('#messages-container button:has-text("Continue generating"), #messages-container button:has-text("Continue")').last();
      if (await loc.isVisible({ timeout: 400 }).catch(() => false)) {
        return await this.humanClick(loc);
      }
    } catch {}
    return false;
  }

  async clickSendButton() {
    if (!this.page || this.page.isClosed()) return false;
    for (const sel of SEND_SEL.split(', ')) {
      const loc = this.page.locator(sel).last();
      if (await loc.isVisible({ timeout: 500 }).catch(() => false)) {
        const disabled = await loc.isDisabled().catch(() => false);
        if (!disabled) {
          const clicked = await this.humanClick(loc);
          if (clicked) return true;
        }
      }
    }
    return false;
  }

  async _pasteViaOsClipboard(text) {
    if (process.platform !== 'win32') return false;
    const stamp = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const setPath = path.join(os.tmpdir(), `magnum-clip-set-${stamp}.txt`);
    const prevPath = path.join(os.tmpdir(), `magnum-clip-prev-${stamp}.txt`);
    let mode = '';

    try {
      fs.writeFileSync(setPath, text, 'utf8');
      const setScript = `
Add-Type -AssemblyName System.Windows.Forms
$setPath = $env:MAGNUM_CLIP_SET_PATH
$prevPath = $env:MAGNUM_CLIP_PREV_PATH
try {
  if (-not [System.Windows.Forms.Clipboard]::ContainsText() -and ([System.Windows.Forms.Clipboard]::ContainsImage() -or [System.Windows.Forms.Clipboard]::ContainsFileDropList())) {
    [Console]::Out.WriteLine('__NONTEXT__')
    exit 0
  }
  $hadPrev = $false
  if ([System.Windows.Forms.Clipboard]::ContainsText()) {
    $old = [System.Windows.Forms.Clipboard]::GetText()
    if ($old) {
      [System.IO.File]::WriteAllText($prevPath, $old, [System.Text.Encoding]::UTF8)
      $hadPrev = $true
    }
  }
  $txt = [System.IO.File]::ReadAllText($setPath, [System.Text.Encoding]::UTF8)
  [System.Windows.Forms.Clipboard]::SetDataObject($txt, $true, 10, 100)
  if ($hadPrev) { [Console]::Out.WriteLine('__OK_PREV__') } else { [Console]::Out.WriteLine('__OK_EMPTY__') }
} catch {
  [Console]::Out.WriteLine('__ERR__' + $_.Exception.Message)
}
`;
      mode = await runPsEncoded(setScript, {
        MAGNUM_CLIP_SET_PATH: setPath,
        MAGNUM_CLIP_PREV_PATH: prevPath,
      });

      if (mode !== '__OK_PREV__' && mode !== '__OK_EMPTY__') {
        return false;
      }

      await this.page.keyboard.down('Control');
      await this.page.waitForTimeout(35 + Math.floor(Math.random() * 35));
      await this.page.keyboard.press('v');
      await this.page.waitForTimeout(35 + Math.floor(Math.random() * 35));
      await this.page.keyboard.up('Control');
      await this.page.waitForTimeout(320 + Math.floor(Math.random() * 180));
      return true;
    } catch {
      return false;
    } finally {
      if (mode === '__OK_PREV__' || mode === '__OK_EMPTY__') {
        const restoreScript = `
Add-Type -AssemblyName System.Windows.Forms
$prevPath = $env:MAGNUM_CLIP_PREV_PATH
try {
  if ($prevPath -and (Test-Path -LiteralPath $prevPath)) {
    $old = [System.IO.File]::ReadAllText($prevPath, [System.Text.Encoding]::UTF8)
    if ($old) { [System.Windows.Forms.Clipboard]::SetDataObject($old, $true, 10, 100) }
  } else {
    [System.Windows.Forms.Clipboard]::Clear()
  }
} catch {}
`;
        await runPsEncoded(restoreScript, { MAGNUM_CLIP_PREV_PATH: prevPath }).catch(() => {});
      }
      try { fs.unlinkSync(setPath); } catch {}
      try { fs.unlinkSync(prevPath); } catch {}
    }
  }

  async _fillComposerHuman(input, text) {
    const full = String(text || '');
    const clicked = await this.humanClick(input);
    if (!clicked) await input.focus().catch(() => {});
    await this.page.waitForTimeout(Math.floor(Math.random() * 160) + 150);

    const existingLen = await this.page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return el ? (el.value || '').length : 0;
    }, COMPOSER_SEL).catch(() => 0);

    if (existingLen > 0) {
      await this.page.keyboard.press('Control+a').catch(() => {});
      await this.page.waitForTimeout(80);
      await this.page.keyboard.press('Backspace').catch(() => {});
      await this.page.waitForTimeout(120);
    }

    const isComposedReady = () => this.page.evaluate(({ sel, sendSel, expectedLen }) => {
      const el = document.querySelector(sel);
      const val = el ? (el.value || '').trim() : '';
      if (val.length >= Math.min(expectedLen * 0.7, 10)) return true;
      const sb = document.querySelector(sendSel);
      return Boolean(sb && !sb.disabled);
    }, { sel: COMPOSER_SEL, sendSel: SEND_SEL, expectedLen: full.trim().length }).catch(() => false);

    if (full.length <= 160) {
      const lines = full.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (i > 0) {
          await this.page.keyboard.press('Shift+Enter');
          await this.page.waitForTimeout(Math.floor(Math.random() * 60) + 40);
        }
        if (lines[i].length > 0) {
          await this.page.keyboard.type(lines[i], { delay: Math.floor(Math.random() * 32) + 26 });
        }
      }
      if (await isComposedReady()) return true;
    } else {
      // 1) Preferred: genuine OS clipboard + Ctrl+V paste (fires native trusted paste + insertFromPaste)
      await input.focus().catch(() => {});
      const pasted = await this._pasteViaOsClipboard(full);
      if (pasted && await isComposedReady()) return true;

      // 2) Fallback: chunked insertText + real keystroke touch
      const CHUNK = 3500;
      for (let i = 0; i < full.length; i += CHUNK) {
        await this.page.keyboard.insertText(full.slice(i, i + CHUNK));
        if (i + CHUNK < full.length) {
          await this.page.waitForTimeout(Math.floor(Math.random() * 65) + 45);
        }
      }
      await this.page.waitForTimeout(Math.floor(Math.random() * 120) + 90);
      await this.page.keyboard.type(' ', { delay: 45 });
      await this.page.waitForTimeout(Math.floor(Math.random() * 90) + 70);
      await this.page.keyboard.press('Backspace');
      if (await isComposedReady()) return true;
    }

    const fb = await this.page.evaluate(injectPromptZaiFallback, { selector: COMPOSER_SEL, content: full }).catch(() => ({ ok: false }));
    if (fb && fb.ok) {
      await input.focus().catch(() => {});
      await this.page.keyboard.type(' ', { delay: 40 });
      await this.page.keyboard.press('Backspace');
      return true;
    }
    return false;
  }

  async uploadFiles(filePaths = []) {
    if (!this.page || this.page.isClosed() || !filePaths.length) return;
    try {
      const input = this.page.locator('.messageInputContainer input[type="file"], input[type="file"][multiple]').first();
      if (!(await input.count().catch(() => 0))) {
        console.warn('⚠️ Z.ai: file input not found — upload skipped.');
        return;
      }
      console.log(`📤 Uploading ${filePaths.length} file(s) to Z.ai...`);
      await input.setInputFiles(filePaths);
      const names = filePaths.map(p => require('node:path').basename(p));
      const deadline = Date.now() + Math.min(120000, 15000 + filePaths.length * 30000);
      let stable = 0;
      while (Date.now() < deadline) {
        if (!this.page || this.page.isClosed()) return;
        const st = await this.page.evaluate((ns) => {
          const box = document.querySelector('.messageInputContainer');
          if (!box) return null;
          const text = box.innerText || '';
          const imgs = box.querySelectorAll('img').length;
          const spinners = box.querySelectorAll('[class*="animate-spin"], [role="progressbar"]').length;
          const hasAllNames = ns.every(n => text.includes(n));
          return { spinners, ok: (hasAllNames || imgs > 0) && spinners === 0 };
        }, names).catch(() => null);
        if (st && st.ok) {
          stable++;
          if (stable >= 2) break;
        } else {
          stable = 0;
        }
        await this.page.waitForTimeout(600);
      }
      await this.page.waitForTimeout(500);
    } catch (err) {
      console.warn('⚠️ Z.ai upload warning:', err.message);
    }
  }

  async clearStagedMedia(names = null) {
    if (!this.page || this.page.isClosed()) return;
    try {
      for (let i = 0; i < 20; i++) {
        const tagged = await this.page.evaluate((wantNames) => {
          document.querySelectorAll('[data-magnum-zai-rm]').forEach(el => el.removeAttribute('data-magnum-zai-rm'));
          const box = document.querySelector('.messageInputContainer');
          if (!box) return false;
          const form = box.querySelector('form');
          const btns = Array.from(box.querySelectorAll('button')).filter(b => {
            if (b.id === 'upload-file-button' || b.id === 'send-message-button' || b.id === 'model-selector-input-x-preview-l-button') return false;
            if (form && form.contains(b)) {
              const aria = (b.getAttribute('aria-label') || '').toLowerCase();
              const title = (b.getAttribute('title') || '').toLowerCase();
              return /remove|delete|close|clear|حذف/.test(aria + ' ' + title);
            }
            return true;
          });
          if (!wantNames) {
            const b = btns.find(x => /remove|delete|close|clear|حذف/i.test((x.getAttribute('aria-label') || '') + (x.getAttribute('title') || '')));
            if (b) { b.setAttribute('data-magnum-zai-rm', '1'); return true; }
            return false;
          }
          for (const n of wantNames) {
            const el = Array.from(box.querySelectorAll('div, span')).find(e =>
              e.children.length === 0 && (e.textContent || '').trim() === n
            );
            if (!el) continue;
            let scope = el;
            for (let up = 0; up < 5 && scope && scope !== box; up++) {
              const b = Array.from(scope.querySelectorAll('button')).find(x =>
                x.id !== 'upload-file-button' && x.id !== 'send-message-button'
              );
              if (b) { b.setAttribute('data-magnum-zai-rm', '1'); return true; }
              scope = scope.parentElement;
            }
          }
          return false;
        }, names).catch(() => false);
        if (!tagged) break;
        await this.humanClick(this.page.locator('[data-magnum-zai-rm="1"]').first());
        await this.page.evaluate(() => {
          document.querySelectorAll('[data-magnum-zai-rm]').forEach(el => el.removeAttribute('data-magnum-zai-rm'));
        }).catch(() => {});
        await this.page.waitForTimeout(300);
      }
    } catch (e) {
      console.warn('Z.ai clearStagedMedia warning:', e.message);
    }
  }

  async getAuthState() {
    if (!this.page || this.page.isClosed()) return { status: 'closed', url: '' };
    const url = this.page.url() || '';
    let pathname = '';
    try { pathname = new URL(url).pathname; } catch {}
    if (pathname === '/auth' || pathname.startsWith('/auth/')) return { status: 'login_page', url };
    const st = await this.extractLiveState();
    if (!st) return { status: 'loading', url };
    if (st.captcha) return { status: 'captcha', url };
    if (st.needsLogin) return { status: 'login_page', url };
    if (!st.composerReady) return { status: 'no_input', url };
    return { status: 'ready', url };
  }

  async sendMessage(text, options = {}) {
    if (options.lang) this.lang = options.lang === 'fa' ? 'fa' : 'en';
    if (!this.page || this.page.isClosed()) throw new Error(this.t('closed'));
    if (!/chat\.z\.ai/i.test(this.page.url())) {
      await this.page.goto(ZAI_NEW_CHAT, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await this.page.waitForTimeout(1200);
    }

    await this._warmUpIfNeeded();

    const auth = await this.getAuthState();
    if (auth.status === 'login_page') {
      const e = new Error('ZAI_LOGIN_REQUIRED'); e.code = 'ZAI_LOGIN_REQUIRED'; throw e;
    }
    if (auth.status === 'captcha') {
      const onCaptcha = options.onCaptcha || this._onCaptcha;
      if (typeof onCaptcha === 'function') {
        await this._waitForCaptchaClear(onCaptcha, options.onStatus || null);
      } else {
        const e = new Error('CAPTCHA_REQUIRED'); e.code = 'CAPTCHA_REQUIRED'; throw e;
      }
    }

    await this.ensureModelAndEffort(ZAI_MODEL, options.zaiThinking || options.thinkingLevel || this.thinkingLevel);

    const pre = await this.extractLiveState();
    this._baseline = {
      ids: (pre && pre.turnIds) || [],
      lastText: (pre && pre.bodyText) || '',
      count: (pre && pre.turnCount) || 0
    };

    const input = await this.findInputElement();
    if (!input) throw new Error(this.t('notReady'));

    const filled = await this._fillComposerHuman(input, text);
    if (!filled) {
      throw new Error(this.t('sendFailed'));
    }

    await this.page.waitForTimeout(Math.floor(Math.random() * 450) + 550);

    const isSentOrPending = () => this.page.evaluate(({ compSel, sendSel }) => {
      const el = document.querySelector(compSel);
      const val = el ? (el.value || '').trim() : '';
      const sb = document.querySelector(sendSel);
      return val === '' && (!sb || sb.disabled);
    }, { compSel: COMPOSER_SEL, sendSel: SEND_SEL }).catch(() => false);

    let sent = false;
    for (let attempt = 1; attempt <= 2 && !sent; attempt++) {
      const clicked = await this.clickSendButton();
      if (!clicked) {
        await input.focus().catch(() => {});
        await this.page.keyboard.press('Enter');
      }

      await this.page.waitForTimeout(1150);
      const st = await this.extractLiveState();
      if (st && (st.captcha || st.stopVisible || st.thinkingVisible)) return true;

      sent = await isSentOrPending();
      if (!sent && attempt === 1) {
        await this.page.waitForTimeout(500);
        const st2 = await this.extractLiveState();
        if (st2 && (st2.captcha || st2.stopVisible || st2.thinkingVisible)) return true;
        sent = await isSentOrPending();
      }
    }

    if (!sent) {
      const stFinal = await this.extractLiveState();
      if (stFinal && (stFinal.captcha || stFinal.stopVisible || stFinal.thinkingVisible)) return true;
      throw new Error(this.t('sendFailed'));
    }
    return true;
  }

  async extractLiveState() {
    if (!this.page || this.page.isClosed()) return null;
    try {
      return await this.page.evaluate(({ compSel }) => {
        const visible = (el) => {
          if (!el) return false;
          const r = el.getBoundingClientRect();
          if (!r || r.width < 2 || r.height < 2) return false;
          const st = window.getComputedStyle(el);
          return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
        };
        const isTrulyVisibleInViewport = (el) => {
          if (!el) return false;
          let cur = el;
          while (cur && cur.nodeType === 1) {
            if (cur.getAttribute('aria-hidden') === 'true') return false;
            const s = window.getComputedStyle(cur);
            if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
            cur = cur.parentElement;
          }
          const r = el.getBoundingClientRect();
          if (!r || r.width < 20 || r.height < 20) return false;
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 800;
          return r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
        };
        const norm = (s) => (s || '').replace(/\u00a0/g, ' ').trim();
        const url = location.href;

        const composer = document.querySelector(compSel);
        const composerReady = !!composer && visible(composer) && !composer.hasAttribute('disabled');

        const onAuthPath = /\/auth(\/|$)/i.test(location.pathname);
        const chatContainer = document.querySelector('#chat-container');
        const guestAttr = chatContainer ? chatContainer.getAttribute('data-guest') : null;
        const hasUserMenu = !!document.querySelector('button[aria-label="Open User Menu"]');
        const signInBtn = Array.from(document.querySelectorAll('button, a')).find(el =>
          visible(el) &&
          !el.closest('#messages-container') &&
          /^(sign in|log in|login|get started)$/i.test((el.innerText || el.textContent || '').trim())
        );
        const needsLogin = onAuthPath || guestAttr === 'true' || (!hasUserMenu && !!signInBtn);

        let captcha = false;
        const captchaSelectors = [
          '#aliyunCaptcha-window-popup.window-show',
          '#aliyunCaptcha-window-popup:not(.window-hidden)',
          '#aliyunCaptcha-window-float.window-show',
          '#aliyunCaptcha-window-float:not(.window-hidden)',
          '#aliyunCaptcha-window-embed',
          '#aliyunCaptcha-mask.mask-show',
          '#aliyunCaptcha-sliding-body',
          '#aliyunCaptcha-img-box',
          '#challenge-stage',
          '#turnstile-wrapper',
          'iframe[src*="challenges.cloudflare.com"]'
        ];
        for (const cs of captchaSelectors) {
          const el = document.querySelector(cs);
          if (el && isTrulyVisibleInViewport(el)) { captcha = true; break; }
        }

        const hasStopRect = (svg) => {
          if (!svg) return false;
          return Array.from(svg.querySelectorAll('rect')).some(r => !r.closest('clipPath, defs'));
        };
        let stopVisible = false;
        const form = document.querySelector('.messageInputContainer form') || document;
        for (const b of form.querySelectorAll('button')) {
          if (!visible(b)) continue;
          if (b.id === 'upload-file-button' || b.id === 'model-selector-input-x-preview-l-button') continue;
          const aria = (b.getAttribute('aria-label') || b.getAttribute('title') || '').toLowerCase();
          const id = (b.id || '').toLowerCase();
          if (/stop/i.test(aria) || /stop/i.test(id)) { stopVisible = true; break; }
          if (b.id !== 'send-message-button' && hasStopRect(b.querySelector('svg'))) { stopVisible = true; break; }
        }

        const scopeRoot = document.querySelector('#messages-container') || document;
        const assistantEls = Array.from(scopeRoot.querySelectorAll('.chat-assistant')).filter(visible);
        const turnIds = assistantEls.map(el => {
          const wrap = el.closest('[id^="message-"]');
          return wrap ? wrap.id : '';
        });
        const lastEl = assistantEls.length ? assistantEls[assistantEls.length - 1] : null;
        const turnWrapper = lastEl ? (lastEl.closest('[id^="message-"]') || lastEl.parentElement) : null;
        const lastTurnId = turnWrapper ? (turnWrapper.id || '') : '';

        const finishedMarker = !!(turnWrapper && turnWrapper.querySelector(
          '.copy-response-button, .regenerate-response-button, button[aria-label="Regenerate"]'
        ));

        let thinkingVisible = false;
        if (lastEl) {
          const thoughtWrap = lastEl.querySelector('.not-prose');
          if (thoughtWrap) {
            const btnText = (thoughtWrap.innerText || '').trim();
            const hasSpin = !!thoughtWrap.querySelector('[class*="animate-spin"], [class*="animate-pulse"]');
            if (/^Thinking\b/i.test(btnText) || (hasSpin && !finishedMarker)) {
              thinkingVisible = true;
            }
          }
          if (!finishedMarker && lastEl.querySelector('.animate-pulse, [data-streaming="true"], [class*="streaming"]')) {
            thinkingVisible = true;
          }
        }

        let bodyText = '';
        let hasCodeBlock = false;
        if (lastEl) {
          hasCodeBlock = !!lastEl.querySelector('pre.app-code-pre, .app-code, pre');
          const md = lastEl.querySelector('.chat-markdown') || lastEl.querySelector('#response-content-container');
          if (md) {
            const clone = md.cloneNode(true);
            clone.querySelectorAll('.not-prose, button, .copy-code-button, [data-slot="tooltip-trigger"], [id^="plt-canvas-"]').forEach(n => n.remove());

            const codePres = Array.from(clone.querySelectorAll('pre.app-code-pre, pre'));
            for (const pre of codePres) {
              const card = pre.closest('.relative.my-2') || pre.closest('.app-code') || pre;
              const langEl = card.querySelector('[class*="language-"]');
              let lang = '';
              if (langEl) {
                const m = (langEl.className || '').match(/language-([a-z0-9_-]+)/i);
                if (m) lang = m[1];
              }
              if (!lang) {
                const badge = card.querySelector('.text-xs');
                if (badge && /^[a-z0-9_-]{1,20}$/i.test((badge.textContent || '').trim())) {
                  lang = (badge.textContent || '').trim();
                }
              }
              const codeStr = (pre.innerText || pre.textContent || '').trim();
              const maxRun = (codeStr.match(/`+/g) || []).reduce((m, r) => Math.max(m, r.length), 2);
              const fence = '`'.repeat(Math.max(3, maxRun + 1));
              const fenced = document.createTextNode('\n' + fence + lang + '\n' + codeStr + '\n' + fence + '\n');
              if (card.parentNode) card.parentNode.replaceChild(fenced, card);
            }

            bodyText = norm(clone.innerText || clone.textContent || '');
          }
        }

        const RATE_RE = /you(?:'ve| have) reached|usage limit|rate limit|too many requests|quota(?:.*exhausted)?|out of (?:free )?(?:messages|quota|credits)|limit reached|try again later|upgrade to (?:pro|plus|max)|please wait/i;
        const dialogText = Array.from(document.querySelectorAll('[role="dialog"]'))
          .filter(visible)
          .map(d => norm(d.innerText || ''))
          .join('\n');
        const toastText = Array.from(document.querySelectorAll('[data-slot="notification-viewport"] li, [role="alert"]'))
          .filter(visible)
          .map(t => norm(t.innerText || ''))
          .join('\n');
        const combinedBanner = (dialogText + '\n' + toastText).trim();
        const rateLimit = RATE_RE.test(combinedBanner) || (
          !hasCodeBlock && bodyText.length > 0 && bodyText.length <= 350 &&
          !/"action"\s*:/.test(bodyText) && RATE_RE.test(bodyText)
        );
        const errorText = /error|failed|unable|wrong|quota|limit/i.test(toastText) ? toastText.slice(0, 400) : '';

        return {
          bodyText,
          turnIds,
          turnCount: assistantEls.length,
          lastTurnId,
          stopVisible,
          thinkingVisible,
          finishedMarker,
          rateLimit,
          errorText,
          needsLogin,
          captcha,
          composerReady,
          url
        };
      }, { compSel: COMPOSER_SEL });
    } catch {
      return null;
    }
  }

  async _waitForCaptchaClear(onCaptcha, onStatus = null) {
    onCaptcha({ active: true, url: this.page.url() });
    let clearCount = 0;
    let ticks = 0;
    while (true) {
      if (this.isAborted) {
        try { onCaptcha({ active: false }); } catch {}
        throw new Error(this.t('cancelled'));
      }
      if (!this.page || this.page.isClosed()) {
        try { onCaptcha({ active: false }); } catch {}
        throw new Error(this.t('closed'));
      }
      await this.page.waitForTimeout(700);
      ticks++;
      if (ticks > 260) {
        const e = new Error('CAPTCHA_REQUIRED'); e.code = 'CAPTCHA_REQUIRED'; throw e;
      }
      const st = await this.extractLiveState();
      if (!st) continue;
      if (st.needsLogin) {
        try { onCaptcha({ active: false }); } catch {}
        const e = new Error('ZAI_LOGIN_REQUIRED'); e.code = 'ZAI_LOGIN_REQUIRED'; throw e;
      }
      if (st.captcha) {
        clearCount = 0;
        if (typeof onStatus === 'function') onStatus(this.t('captchaWaiting'));
      } else {
        clearCount++;
        if (clearCount >= 2) break;
      }
    }
    onCaptcha({ active: false });
    if (typeof onStatus === 'function') onStatus(this.t('captchaResolved'));
    await this.page.waitForTimeout(800);
  }

  async waitForCompletion(onProgress, onStatus = null, onRetry = null, onCaptcha = null) {
    this.isAborted = false;
    const baseline = this._baseline || { ids: [], lastText: '', count: 0 };
    const baseIds = new Set(baseline.ids || []);
    let lastLen = -1;
    let stable = 0;
    let loops = 0;
    let emptyNew = 0;
    let sawRunning = false;
    let sawNewTurn = false;
    let lastEmitted = '';

    try {
      while (true) {
        if (this.isAborted) throw new Error(this.t('cancelled'));
        if (!this.page || this.page.isClosed()) throw new Error(this.t('closed'));
        await this.page.waitForTimeout(700);
        if (this.isAborted) throw new Error(this.t('cancelled'));
        loops++;

        const state = await this.extractLiveState();
        if (!state) continue;

        if (state.captcha) {
          const captchaCb = onCaptcha || this._onCaptcha;
          if (typeof captchaCb === 'function') {
            await this._waitForCaptchaClear(captchaCb, onStatus);
            loops = 0;
            stable = 0;
            continue;
          }
          const e = new Error('CAPTCHA_REQUIRED'); e.code = 'CAPTCHA_REQUIRED'; throw e;
        }

        if (state.needsLogin) {
          const e = new Error('ZAI_LOGIN_REQUIRED'); e.code = 'ZAI_LOGIN_REQUIRED'; throw e;
        }
        if (state.rateLimit) {
          const e = new Error('ZAI_RATE_LIMIT'); e.code = 'ZAI_RATE_LIMIT'; throw e;
        }

        const running = state.stopVisible || state.thinkingVisible;
        if (running) sawRunning = true;

        let isNewTurn = false;
        if (state.lastTurnId) {
          isNewTurn = !baseIds.has(state.lastTurnId);
        } else {
          isNewTurn = state.turnCount > (baseline.count || 0) ||
            (!!state.bodyText && state.bodyText !== (baseline.lastText || ''));
        }
        if (isNewTurn && (state.bodyText || '').length > 0) sawNewTurn = true;

        if (running) {
          stable = 0;
          lastLen = (state.bodyText || '').length;
          if (isNewTurn && state.bodyText && state.bodyText !== lastEmitted && typeof onProgress === 'function') {
            onProgress({ text: state.bodyText });
            lastEmitted = state.bodyText;
          }
          if (typeof onStatus === 'function') onStatus(this.t('thinking'));
          continue;
        }

        if (!sawNewTurn) {
          const cont = await this.clickContinueButton();
          if (cont) { sawRunning = true; stable = 0; await this.page.waitForTimeout(1000); continue; }
          if (loops > 150 && !sawRunning) {
            const e = new Error('NO_NEW_RESPONSE: Z.ai never started a new reply.');
            e.code = 'NO_NEW_RESPONSE'; throw e;
          }
          if (loops > 340) {
            const e = new Error('NO_NEW_RESPONSE: Z.ai response could not be located.');
            e.code = 'NO_NEW_RESPONSE'; throw e;
          }
          if (typeof onStatus === 'function') onStatus(this.t('preparing'));
          continue;
        }

        const text = state.bodyText || '';
        if (text.length > 5) {
          emptyNew = 0;
          if (text.length === lastLen) stable++;
          else {
            lastLen = text.length;
            stable = 0;
            if (typeof onProgress === 'function' && text !== lastEmitted) {
              onProgress({ text });
              lastEmitted = text;
            }
          }
          const need = state.finishedMarker ? 1 : 3;
          if (stable >= need) {
            await this.page.waitForTimeout(450);
            const verify = await this.extractLiveState();
            if (
              verify &&
              !verify.stopVisible &&
              !verify.thinkingVisible &&
              (verify.bodyText || '') === text &&
              (!verify.lastTurnId || !baseIds.has(verify.lastTurnId))
            ) {
              console.log('✅ Z.ai response finished and verified.');
              return text;
            }
            if (verify && (verify.stopVisible || verify.thinkingVisible)) sawRunning = true;
            stable = 0;
            continue;
          }
        } else {
          emptyNew++;
          stable = 0;
          if (emptyNew > 50) {
            if (state.errorText) throw new Error(this.t('errorPrefix', state.errorText));
            const e = new Error('NO_NEW_RESPONSE: Z.ai started a reply but no content was captured.');
            e.code = 'NO_NEW_RESPONSE'; throw e;
          }
        }

        if (loops > 500) {
          if (text.length > 5) return text;
          throw new Error(this.t('timeout'));
        }
      }
    } finally {
      this._baseline = null;
    }
  }

  async startNewChat() {
    if (!this.page || this.page.isClosed()) return false;
    try {
      const alreadyClean = await this.page.evaluate((compSel) => {
        if (/\/c\//i.test(location.pathname)) return false;
        const hasTurns = document.querySelectorAll('#messages-container .chat-assistant, #messages-container .user-message').length > 0;
        const inp = document.querySelector(compSel);
        const hasText = inp ? (inp.value || '').trim().length > 0 : false;
        return !hasTurns && !hasText;
      }, COMPOSER_SEL).catch(() => false);

      if (alreadyClean) {
        this._baseline = null;
        return true;
      }

      for (const btnSel of ['#sidebar-new-chat-button', '#new-chat-button']) {
        const loc = this.page.locator(btnSel).first();
        if (await loc.isVisible({ timeout: 400 }).catch(() => false)) {
          await this.humanClick(loc);
          const deadline = Date.now() + 1500;
          while (Date.now() < deadline) {
            const cleared = await this.page.evaluate(() => {
              return !/\/c\//i.test(location.pathname) &&
                document.querySelectorAll('#messages-container .chat-assistant, #messages-container .user-message').length === 0;
            }).catch(() => false);
            if (cleared) {
              this._baseline = null;
              return true;
            }
            await this.page.waitForTimeout(80);
          }
        }
      }

      await this.page.goto(ZAI_NEW_CHAT, { waitUntil: 'domcontentloaded', timeout: 25000 });
      this.page.__zaiWarmedUp = false;
      await this.page.waitForTimeout(1000);
      this._baseline = null;
      return true;
    } catch (e) {
      console.warn('Z.ai startNewChat warning:', e.message);
      return false;
    }
  }

  async getChatUrl() {
    if (!this.page || this.page.isClosed()) return null;
    return this.page.url();
  }

  async parkTab() {
    if (!this.page || this.page.isClosed()) return;
    try {
      await this.page.goto('about:blank', { waitUntil: 'domcontentloaded', timeout: 8000 });
    } catch (e) {
      console.warn('Z.ai parkTab warning:', e.message);
    }
  }

  async checkChatExists(targetUrl) {
    if (!this.page || this.page.isClosed()) return true;
    if (!targetUrl) return true;
    if (!targetUrl.includes('chat.z.ai/c/')) return false;
    try {
      const norm = (u) => String(u || '').split('?')[0].split('#')[0].replace(/\/+$/, '');
      if (norm(this.page.url()) !== norm(targetUrl)) {
        await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
      }
      const deadline = Date.now() + 6000;
      while (Date.now() < deadline) {
        if (this.page.isClosed()) return true;
        const url = this.page.url();
        if (/\/auth(\/|$)/i.test(url)) return true;
        if (!url.includes('/c/')) return false;
        const st = await this.page.evaluate((compSel) => {
          const guestAttr = document.querySelector('#chat-container')?.getAttribute('data-guest');
          if (guestAttr === 'true') return { needLogin: true };
          const turns = document.querySelectorAll('#messages-container .chat-assistant, #messages-container .user-message').length;
          const clone = document.body ? document.body.cloneNode(true) : null;
          if (clone) {
            clone.querySelectorAll('#messages-container .chat-assistant, #messages-container .user-message, pre, code').forEach(el => el.remove());
          }
          const chromeHead = ((clone && clone.innerText) || '').slice(0, 1500);
          const notFound = /chat not found|conversation not found|doesn't exist|does not exist|page not found|permission denied|404/i.test(chromeHead);
          return { needLogin: false, turns, notFound, hasComposer: !!document.querySelector(compSel) };
        }, COMPOSER_SEL).catch(() => null);
        if (st) {
          if (st.needLogin) return true;
          if (st.notFound && st.turns === 0) return false;
          if (st.turns > 0) return true;
        }
        await this.page.waitForTimeout(350);
      }
      const finalUrl = this.page.url();
      if (/\/auth(\/|$)/i.test(finalUrl)) return true;
      if (!finalUrl.includes('/c/')) return false;
      return await this.page.evaluate((compSel) => {
        const clone = document.body ? document.body.cloneNode(true) : null;
        if (clone) {
          clone.querySelectorAll('#messages-container .chat-assistant, #messages-container .user-message, pre, code').forEach(el => el.remove());
        }
        const chromeHead = ((clone && clone.innerText) || '').slice(0, 1500);
        if (/chat not found|conversation not found|doesn't exist|does not exist|page not found|permission denied|404/i.test(chromeHead)) return false;
        return !!document.querySelector(compSel);
      }, COMPOSER_SEL).catch(() => true);
    } catch {
      return true;
    }
  }
}

module.exports = ZaiDriver;
module.exports.ZAI_URL = ZAI_URL;
module.exports.ZAI_NEW_CHAT = ZAI_NEW_CHAT;
module.exports.ZAI_LOGIN_URL = ZAI_LOGIN_URL;
module.exports.ZAI_MODEL = ZAI_MODEL;
module.exports.ZAI_EFFORT_LEVELS = ZAI_EFFORT_LEVELS;
