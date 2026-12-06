'use strict';

const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { ensureNativeWindowAwake } = require('./stealth');

const CHATGPT_URL = 'https://chatgpt.com/';
const CHATGPT_NEW_CHAT = 'https://chatgpt.com/';
const CHATGPT_LOGIN_URL = 'https://chatgpt.com/auth/login';

// Covers: Codex-style (ProseMirror), classic (#prompt-textarea), lightweight (textarea)
const COMPOSER_SEL = [
  'div.ProseMirror[data-composer-markdown]',
  'form[data-chatgpt-composer] div[contenteditable="true"]',
  '#prompt-textarea',
  'div[contenteditable="true"][data-virtualkeyboard]',
  'textarea[data-mobile-composer-prompt]',
  'form[data-chatgpt-composer] textarea'
].join(', ');

const SEND_SEL = [
  'button[type="submit"][aria-label="Send"]',
  'form[data-chatgpt-composer] button[type="submit"]',
  'button[data-testid="send-button"]',
  'button[data-composer-submit]',
  'button[aria-label="Send prompt"]',
  'button[aria-label="Send"]',
  'button[aria-label="Send message"]',
  'form[data-chatgpt-composer] button[aria-label*="send" i]',
  'form[data-chatgpt-composer] button.bg-composer-primary',
  'button:has(svg.icon-primary-action)'
].join(', ');

const STOP_SEL = [
  'button[data-testid="stop-button"]',
  'button[data-composer-voice-stop]',
  'button[data-composer-stop]',
  'button[aria-label="Stop streaming"]',
  'button[aria-label="Stop generating"]',
  'button[aria-label="Stop answering"]',
  'form[data-chatgpt-composer] button[aria-label*="stop" i]'
].join(', ');

const CHATGPT_MSG = {
  en: {
    closed: 'ChatGPT session was closed. Please reconnect.',
    notReady: 'ChatGPT is not ready to receive messages yet. If a sign-in window is open, please sign in first.',
    sendFailed: 'Could not send message to ChatGPT. Please start a new chat and try again.',
    cancelled: 'Task was cancelled by user.',
    thinking: 'ChatGPT is thinking and writing...',
    preparing: 'ChatGPT is preparing response...',
    errorPrefix: (e) => `ChatGPT error: ${e}`,
    timeout: 'ChatGPT response timed out before completion. Please re-send your prompt.'
  },
  fa: {
    closed: 'اتصال با \u200FChatGPT\u200F قطع شده است. لطفاً دوباره متصل شوید.',
    notReady: '\u200FChatGPT\u200F هنوز آماده دریافت پیام نیست. اگر پنجره ورود باز است، ابتدا وارد حساب خود شوید.',
    sendFailed: 'ارسال پیام به \u200FChatGPT\u200F انجام نشد. لطفاً یک گفتگوی جدید باز کنید و دوباره تلاش کنید.',
    cancelled: 'عملیات توسط کاربر متوقف شد.',
    thinking: '\u200FChatGPT\u200F در حال فکر کردن و نوشتن است...',
    preparing: '\u200FChatGPT\u200F در حال آماده‌سازی پاسخ است...',
    errorPrefix: (e) => `خطای \u200FChatGPT\u200F: \u200F${e}\u200F`,
    timeout: 'زمان انتظار برای دریافت پاسخ \u200FChatGPT\u200F به پایان رسید. لطفاً پیام خود را دوباره بفرستید.'
  }
};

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



class ChatGptDriver {
  constructor(page) {
    this.page = page;
    this.isAborted = false;
    this.thinkEnabled = true;
    this._baseline = null;
    this.lang = 'en';
    this._cursor = null;
    this.conversationUrl = null;
  }

  t(key, ...args) {
    const table = CHATGPT_MSG[this.lang === 'fa' ? 'fa' : 'en'] || CHATGPT_MSG.en;
    const v = table[key];
    return typeof v === 'function' ? v(...args) : v;
  }

  abort() {
    this.isAborted = true;
    this.clickStopButton().catch(() => {});
  }

  async humanMoveTo(targetX, targetY) {
    if (!this.page || this.page.isClosed()) return;
    const vp = this.page.viewportSize() || { width: 1280, height: 800 };
    const start = this._cursor || {
      x: Math.round(vp.width * (0.28 + Math.random() * 0.44)),
      y: Math.round(vp.height * (0.45 + Math.random() * 0.35)),
    };
    const dx = targetX - start.x;
    const dy = targetY - start.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) {
      await this.page.mouse.move(targetX, targetY);
      this._cursor = { x: targetX, y: targetY };
      return;
    }

    const spread = Math.min(90, Math.max(12, dist * (0.12 + Math.random() * 0.18)));
    const sign = Math.random() < 0.5 ? 1 : -1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const tCtrl = 0.35 + Math.random() * 0.3;
    const cx = start.x + dx * tCtrl + nx * spread * sign;
    const cy = start.y + dy * tCtrl + ny * spread * sign;

    const steps = Math.min(22, Math.max(8, Math.round(dist / 35) + Math.floor(Math.random() * 5)));
    for (let i = 1; i <= steps; i++) {
      if (this.isAborted || !this.page || this.page.isClosed()) break;
      const rawT = i / steps;
      const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
      const inv = 1 - t;
      const jitter = i < steps ? (Math.random() - 0.5) * 2.2 : 0;
      const x = inv * inv * start.x + 2 * inv * t * cx + t * t * targetX + jitter;
      const y = inv * inv * start.y + 2 * inv * t * cy + t * t * targetY + jitter;
      await this.page.mouse.move(x, y);
      await this.page.waitForTimeout(Math.floor(Math.random() * 12) + 6);
    }
    this._cursor = { x: targetX, y: targetY };
  }

  async humanClick(target) {
    if (!this.page || this.page.isClosed()) return false;
    try {
      let locator = null;
      if (typeof target === 'string') {
        locator = this.page.locator(target).last();
      } else if (target && typeof target.boundingBox === 'function') {
        locator = target;
      }
      if (!locator) return false;

      await locator.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
      const box = await locator.boundingBox({ timeout: 2000 }).catch(() => null);
      if (!box || box.width <= 0 || box.height <= 0) return false;

      const clickX = box.x + box.width * (0.25 + Math.random() * 0.5);
      const clickY = box.y + box.height * (0.25 + Math.random() * 0.5);

      await this.humanMoveTo(clickX, clickY);
      await this.page.waitForTimeout(Math.floor(Math.random() * 55) + 35);
      await this.page.mouse.down();
      await this.page.waitForTimeout(Math.floor(Math.random() * 55) + 40);
      await this.page.mouse.up();
      return true;
    } catch { return false; }
  }

  async setThinkEnabled(enable = true) {
    if (!this.page || this.page.isClosed()) return false;
    const want = Boolean(enable);
    try {
      const candidates = [
        this.page.locator('form[data-chatgpt-composer] button:has-text("Think")').last(),
        this.page.locator('button[aria-label*="think" i]').last(),
        this.page.locator('button[data-testid="thinking-toggle"]').last()
      ];
      let btn = null;
      for (const c of candidates) {
        if (await c.isVisible({ timeout: 600 }).catch(() => false)) { btn = c; break; }
      }
      if (!btn) { this.thinkEnabled = want; return false; }
      const readState = async () => {
        const pressed = await btn.getAttribute('aria-pressed').catch(() => null);
        if (pressed === 'true') return true;
        if (pressed === 'false') return false;
        const cls = (await btn.getAttribute('class').catch(() => '')) || '';
        if (/active|selected|pressed/i.test(cls)) return true;
        return null;
      };
      let cur = await readState();
      if (cur === want) { this.thinkEnabled = want; return true; }
      await this.humanClick(btn);
      await this.page.waitForTimeout(450);
      const menuOpen = await this.page.locator('[role="menu"]').first().isVisible({ timeout: 300 }).catch(() => false);
      if (menuOpen) {
        await this.page.keyboard.press('Escape').catch(() => {});
        await this.page.waitForTimeout(250);
      }
      cur = await readState();
      if (cur === null || cur === want) { this.thinkEnabled = want; return true; }
      await this.humanClick(btn);
      await this.page.waitForTimeout(400);
      await this.page.keyboard.press('Escape').catch(() => {});
      this.thinkEnabled = want;
      return true;
    } catch {
      await this.page.keyboard.press('Escape').catch(() => {});
      return false;
    }
  }

  async setThinkingLevel(level) {
    return this.setThinkEnabled(!/^(off|low|instant|standard|fast|minimal)$/i.test(String(level || '')));
  }

  async setDeepThink(enable = true) {
    return this.setThinkEnabled(Boolean(enable));
  }

  async findInputElement() {
    for (const sel of COMPOSER_SEL.split(', ')) {
      const loc = this.page.locator(sel);
      const n = await loc.count().catch(() => 0);
      for (let i = n - 1; i >= 0; i--) {
        const item = loc.nth(i);
        if (await item.isVisible({ timeout: 400 }).catch(() => false)) return item;
      }
    }
    return null;
  }

  async readComposerText() {
    if (!this.page || this.page.isClosed()) return '';
    return await this.page.evaluate((sel) => {
      const visible = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        return r && r.width > 4 && r.height > 4;
      };
      const el = Array.from(document.querySelectorAll(sel)).reverse().find(visible);
      if (!el) return '';
      const isField = el.tagName === 'TEXTAREA' || el.tagName === 'INPUT';
      const txt = isField ? el.value : (el.innerText || el.textContent || '');
      return String(txt || '').replace(/\u00a0/g, ' ').trim();
    }, COMPOSER_SEL).catch(() => '');
  }

  async _removePastedChips({ all = false } = {}) {
    if (!this.page || this.page.isClosed()) return;
    try {
      for (let i = 0; i < 12; i++) {
        const cardTagged = await this.page.evaluate((removeAll) => {
          document.querySelectorAll('[data-magnum-cgpt-rm-card], [data-magnum-cgpt-rm-btn]').forEach(el => {
            el.removeAttribute('data-magnum-cgpt-rm-card');
            el.removeAttribute('data-magnum-cgpt-rm-btn');
          });
          const attRoot = document.querySelector('form[data-chatgpt-composer] [data-composer-attachments], [data-composer-attachments]');
          if (!attRoot) return false;
          const cards = Array.from(attRoot.children).filter(el => {
            const r = el.getBoundingClientRect();
            return r && r.width > 10 && r.height > 10;
          });
          for (const card of cards) {
            const txt = (card.innerText || card.textContent || '').replace(/\s+/g, ' ').trim();
            const isPasted = removeAll ||
              /adding pasted text|pasted text|MAGNUM\s*[—-]\s*AUTONOMOUS|IMPORTANT REMINDER FOR THIS FIRST TURN|NEW USER TASK:|TOOL RESULT:/i.test(txt);
            if (!isPasted) continue;
            card.setAttribute('data-magnum-cgpt-rm-card', '1');
            return true;
          }
          return false;
        }, all).catch(() => false);

        if (!cardTagged) break;

        const cardLoc = this.page.locator('[data-magnum-cgpt-rm-card="1"]').first();
        await cardLoc.hover({ force: true }).catch(() => {});
        await this.page.waitForTimeout(150);

        const btnTagged = await this.page.evaluate(() => {
          const card = document.querySelector('[data-magnum-cgpt-rm-card="1"]');
          if (!card) return false;
          const btns = Array.from(card.querySelectorAll('button'));
          const rmBtn = btns.find(b => /remove|delete|cancel|close|discard|clear|حذف/i.test(
            (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.getAttribute('data-testid') || '')
          )) || btns.find(b => {
            const r = b.getBoundingClientRect();
            return r && r.width > 0 && r.width <= 44 && r.height <= 44;
          });
          if (!rmBtn) return false;
          rmBtn.setAttribute('data-magnum-cgpt-rm-btn', '1');
          return true;
        }).catch(() => false);

        if (btnTagged) {
          const btnLoc = this.page.locator('[data-magnum-cgpt-rm-btn="1"]').first();
          let clicked = await this.humanClick(btnLoc);
          if (!clicked) {
            clicked = await btnLoc.click({ force: true, timeout: 1000 }).then(() => true).catch(() => false);
          }
        } else {
          break;
        }

        await this.page.evaluate(() => {
          document.querySelectorAll('[data-magnum-cgpt-rm-card], [data-magnum-cgpt-rm-btn]').forEach(el => {
            el.removeAttribute('data-magnum-cgpt-rm-card');
            el.removeAttribute('data-magnum-cgpt-rm-btn');
          });
        }).catch(() => {});
        await this.page.waitForTimeout(250);
      }
    } catch {}
  }

  async _sweepStoredDrafts() {
    if (!this.page || this.page.isClosed()) return;
    await this.page.evaluate(() => {
      try {
        const doomed = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && /draft/i.test(k)) doomed.push(k);
        }
        doomed.forEach(k => localStorage.removeItem(k));
      } catch {}
    }).catch(() => {});
  }

  async clearComposer({ attempts = 3, settleMs = 300, waitMs = 8000, clearAllAttachments = false, clearPastedOnly = false } = {}) {
    if (!this.page || this.page.isClosed()) return false;

    if (clearAllAttachments) {
      await this._removePastedChips({ all: true });
    } else if (clearPastedOnly) {
      await this._removePastedChips({ all: false });
    }

    let input = await this.findInputElement();
    if (!input) {
      await this.page.waitForSelector(COMPOSER_SEL, { timeout: waitMs }).catch(() => {});
      input = await this.findInputElement();
      if (!input) return false;
    }

    for (let attempt = 1; attempt <= attempts; attempt++) {
      if (!(await this.readComposerText())) {
        await this._sweepStoredDrafts();
        if (attempts > 2) {
          await this.page.waitForTimeout(attempt === 1 ? 450 : settleMs);
          if (!(await this.readComposerText())) return true;
          continue;
        }
        return true;
      }

      await input.focus().catch(() => {});
      await this.page.waitForTimeout(80);

      await this.page.evaluate((sel) => {
        const visible = (el) => {
          if (!el) return false;
          const r = el.getBoundingClientRect();
          return r && r.width > 4 && r.height > 4;
        };
        const el = Array.from(document.querySelectorAll(sel)).reverse().find(visible);
        if (!el) return;
        const isField = el.tagName === 'TEXTAREA' || el.tagName === 'INPUT';
        const fire = () => {
          try { el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' })); } catch {}
          try { el.dispatchEvent(new Event('change', { bubbles: true })); } catch {}
        };
        el.focus();
        if (isField) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set
            || Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
          if (setter) setter.call(el, ''); else el.value = '';
          fire();
          return;
        }
        try {
          const range = document.createRange();
          range.selectNodeContents(el);
          const s = window.getSelection();
          s.removeAllRanges();
          s.addRange(range);
          document.execCommand('delete', false, null);
        } catch {}
        if ((el.textContent || '').trim() !== '') {
          try { document.execCommand('selectAll', false, null); document.execCommand('delete', false, null); } catch {}
        }
        if ((el.textContent || '').trim() !== '') {
          while (el.firstChild) el.removeChild(el.firstChild);
        }
        fire();
      }, COMPOSER_SEL).catch(() => {});

      if (await this.readComposerText()) {
        await this.page.keyboard.press('Control+a').catch(() => {});
        await this.page.keyboard.press('Backspace').catch(() => {});
      }

      await this.page.waitForTimeout(settleMs);
      await this._sweepStoredDrafts();
      if (!(await this.readComposerText())) return true;
    }
    return !(await this.readComposerText());
  }

  async clickStopButton() {
    if (!this.page || this.page.isClosed()) return false;
    try {
      return await this.page.evaluate((sel) => {
        const visible = (el) => {
          if (!el) return false;
          const r = el.getBoundingClientRect();
          if (!r || r.width < 4 || r.height < 4) return false;
          const st = window.getComputedStyle(el);
          return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
        };
        const b = Array.from(document.querySelectorAll(sel)).find(el => visible(el) && !el.disabled);
        if (b) { b.click(); return true; }
        return false;
      }, STOP_SEL);
    } catch { return false; }
  }

  async clickContinueButton() {
    if (!this.page || this.page.isClosed()) return false;
    try {
      const loc = this.page.locator('button:has-text("Continue generating"), div[role="button"]:has-text("Continue generating")').last();
      if (await loc.isVisible({ timeout: 500 }).catch(() => false)) return await this.humanClick(loc);
    } catch {}
    return false;
  }

  async clickSendButton() {
    if (!this.page || this.page.isClosed()) return false;
    try {
      const tagged = await this.page.evaluate(({ compSel, sendSel }) => {
        document.querySelectorAll('[data-magnum-cgpt-send]').forEach(el => el.removeAttribute('data-magnum-cgpt-send'));
        const norm = (s) => (s || '').replace(/\u00a0/g, ' ').trim();
        const isVisible = (el) => {
          const r = el.getBoundingClientRect();
          if (!r || r.width < 4 || r.height < 4) return false;
          const st = window.getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
          if (el.closest('[inert]')) return false;
          return true;
        };
        const isSend = (b) => {
          const label = (b.getAttribute('aria-label') || '').toLowerCase();
          if (/voice|dictate|microphone|record|stop|cancel/.test(label)) return false;
          if (
            b.hasAttribute('data-composer-voice-start') ||
            b.hasAttribute('data-dictation-button') ||
            b.hasAttribute('data-composer-stop') ||
            b.hasAttribute('data-composer-voice-stop')
          ) return false;
          if (b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
          return true;
        };
        const score = (x) =>
          (x.type === 'submit' ? 4 : 0) +
          (/^send/.test((x.getAttribute('aria-label') || '').toLowerCase()) ? 2 : 0) +
          ((x.querySelector('svg.icon-primary-action') || /bg-composer-primary/.test(x.className || '')) ? 1 : 0);

        const scopes = [];
        for (const f of Array.from(document.querySelectorAll('form[data-chatgpt-composer], form'))) {
          const att = f.querySelector('[data-composer-attachments]');
          const hasAtt = Boolean(att && att.children.length > 0);
          const hasEdText = Array.from(f.querySelectorAll(compSel)).some(
            el => norm(el.value || el.innerText || el.textContent || '').length > 0
          );
          if ((hasAtt || hasEdText) && !scopes.includes(f)) scopes.push(f);
        }
        for (const f of Array.from(document.querySelectorAll('form[data-chatgpt-composer]'))) {
          if (!scopes.includes(f)) scopes.push(f);
        }
        scopes.push(document);

        for (const scope of scopes) {
          const btns = Array.from(scope.querySelectorAll(sendSel)).filter(b => isSend(b) && isVisible(b));
          btns.sort((a, b) => score(b) - score(a));
          const b = btns[0];
          if (b) {
            b.scrollIntoView({ block: 'center', inline: 'center' });
            b.setAttribute('data-magnum-cgpt-send', '1');
            return true;
          }
        }
        return false;
      }, { compSel: COMPOSER_SEL, sendSel: SEND_SEL }).catch(() => false);

      if (tagged) {
        const sendLoc = this.page.locator('[data-magnum-cgpt-send="1"]').first();
        let clicked = await this.humanClick(sendLoc);
        if (!clicked) {
          clicked = await sendLoc.click({ timeout: 1500, force: true }).then(() => true).catch(() => false);
        }
        await this.page.evaluate(() => {
          document.querySelectorAll('[data-magnum-cgpt-send]').forEach(el => el.removeAttribute('data-magnum-cgpt-send'));
        }).catch(() => {});
        if (clicked) return true;
      }
    } catch {}

    return await this.page.evaluate((compSel) => {
      for (const f of Array.from(document.querySelectorAll('form[data-chatgpt-composer], form'))) {
        if ((f.querySelector(compSel) || f.querySelector('[data-composer-attachments]')) && typeof f.requestSubmit === 'function') {
          try {
            const btn = f.querySelector('button[type="submit"]:not([disabled])');
            f.requestSubmit(btn || undefined);
            return true;
          } catch {}
        }
      }
      return false;
    }, COMPOSER_SEL).catch(() => false);
  }

  async uploadFiles(filePaths = []) {
    if (!this.page || this.page.isClosed() || !filePaths.length) return;
    try {
      const input = this.page.locator('input[aria-label="Attach files"], input[type="file"][multiple]').last();
      if (await input.count() > 0) {
        console.log(`📤 Uploading ${filePaths.length} file(s) to ChatGPT...`);
        await input.setInputFiles(filePaths);
        const names = filePaths.map(p => path.basename(p));
        const deadline = Date.now() + Math.min(120000, 15000 + filePaths.length * 30000);
        while (Date.now() < deadline) {
          const ok = await this.page.evaluate((ns) => {
            const body = document.body ? document.body.innerText : '';
            const att = document.querySelector('[data-composer-attachments]');
            const busy = att ? !!att.querySelector('[role="progressbar"], [class*="spinner"], [class*="animate-spin"]') : false;
            return ns.every(n => body.includes(n)) && !busy;
          }, names).catch(() => false);
          if (ok) break;
          await this.page.waitForTimeout(700);
        }
        await this.page.waitForTimeout(600);
      }
    } catch (err) {
      console.warn('⚠️ ChatGPT upload warning:', err.message);
    }
  }

  async clearStagedMedia(names = null) {
    if (!this.page || this.page.isClosed()) return;
    try {
      for (let i = 0; i < 20; i++) {
        const cardTagged = await this.page.evaluate((wantNames) => {
          document.querySelectorAll('[data-magnum-cgpt-rm-card], [data-magnum-cgpt-rm-btn]').forEach(el => {
            el.removeAttribute('data-magnum-cgpt-rm-card');
            el.removeAttribute('data-magnum-cgpt-rm-btn');
          });
          const attRoot = document.querySelector('form[data-chatgpt-composer] [data-composer-attachments], [data-composer-attachments]');
          const scope = attRoot || document;
          const isRemove = (b) => /remove|delete|cancel|close|discard|clear|حذف/i.test(
            (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.getAttribute('data-testid') || '')
          );
          if (!wantNames) {
            if (attRoot) {
              const firstCard = Array.from(attRoot.children).find(el => {
                const r = el.getBoundingClientRect();
                return r && r.width > 10 && r.height > 10;
              });
              if (firstCard) { firstCard.setAttribute('data-magnum-cgpt-rm-card', '1'); return true; }
            }
            const b = Array.from(scope.querySelectorAll('button[aria-label], button[data-testid]')).find(
              x => isRemove(x) && /file|attach/i.test(x.getAttribute('aria-label') || '')
            );
            if (b) { b.setAttribute('data-magnum-cgpt-rm-btn', '1'); return true; }
            return false;
          }
          for (const n of wantNames) {
            const el = Array.from(scope.querySelectorAll('div,span')).find(e =>
              e.children.length === 0 && (e.textContent || '').trim() === n
            );
            if (!el) continue;
            let cur = el;
            for (let up = 0; up < 6 && cur; up++) {
              if (cur.querySelector('button')) { cur.setAttribute('data-magnum-cgpt-rm-card', '1'); return true; }
              cur = cur.parentElement;
            }
          }
          return false;
        }, names).catch(() => false);
        if (!cardTagged) break;

        const cardLoc = this.page.locator('[data-magnum-cgpt-rm-card="1"]').first();
        if (await cardLoc.count().catch(() => 0)) {
          await cardLoc.hover({ force: true }).catch(() => {});
          await this.page.waitForTimeout(120);
          await this.page.evaluate(() => {
            const card = document.querySelector('[data-magnum-cgpt-rm-card="1"]');
            if (!card) return;
            const btns = Array.from(card.querySelectorAll('button'));
            const rm = btns.find(b => /remove|delete|cancel|close|discard|clear|حذف/i.test(
              (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.getAttribute('data-testid') || '')
            )) || btns[0];
            if (rm) rm.setAttribute('data-magnum-cgpt-rm-btn', '1');
          }).catch(() => {});
        }
        const btnLoc = this.page.locator('[data-magnum-cgpt-rm-btn="1"]').first();
        if (await btnLoc.count().catch(() => 0)) {
          const clicked = await this.humanClick(btnLoc);
          if (!clicked) await btnLoc.click({ force: true, timeout: 1000 }).catch(() => {});
        } else {
          break;
        }
        await this.page.evaluate(() => {
          document.querySelectorAll('[data-magnum-cgpt-rm-card], [data-magnum-cgpt-rm-btn]').forEach(el => {
            el.removeAttribute('data-magnum-cgpt-rm-card');
            el.removeAttribute('data-magnum-cgpt-rm-btn');
          });
        }).catch(() => {});
        await this.page.waitForTimeout(250);
      }
    } catch (e) { console.warn('ChatGPT clearStagedMedia warning:', e.message); }
  }

  async _getComposerState() {
    if (!this.page || this.page.isClosed()) return null;
    return await this.page.evaluate(({ compSel, sendSel }) => {
      const visible = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        if (!r || r.width < 4 || r.height < 4) return false;
        const st = window.getComputedStyle(el);
        return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
      };

      const ed = Array.from(document.querySelectorAll(compSel))
        .reverse()
        .find(el => visible(el) && !el.hasAttribute('disabled'));
      if (!ed) return null;

      const composerShell =
        ed.closest('form[data-chatgpt-composer]') ||
        ed.closest('[data-composer-body]') ||
        ed.closest('form') ||
        document.body;

      const isField = ed.tagName === 'TEXTAREA' || ed.tagName === 'INPUT';
      const val = ((isField ? ed.value : (ed.innerText || ed.textContent)) || '').replace(/\u00a0/g, ' ');
      const valLen = val.trim().length;
      const hasLiteralPaste = Boolean(!isField && ed.querySelector('[data-prompt-literal-paste]'));

      const attContainer = composerShell.querySelector('[data-composer-attachments]');
      let cardCount = 0;
      let pastedCount = 0;
      let addingPasted = false;

      if (attContainer) {
        const directCards = Array.from(attContainer.children).filter(el => {
          const r = el.getBoundingClientRect();
          return r && r.width > 10 && r.height > 10;
        });
        cardCount = directCards.length;
        const attText = (attContainer.innerText || attContainer.textContent || '').replace(/\s+/g, ' ').trim();
        addingPasted = /adding pasted text/i.test(attText) || Boolean(
          attContainer.querySelector('[role="progressbar"], [class*="spinner"], [class*="animate-spin"]')
        );

        for (const c of directCards) {
          const ct = (c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim();
          const hasPastedCue =
            /adding pasted text|pasted text|\bpasted\b/i.test(ct) ||
            Boolean(c.querySelector('[aria-label*="pasted" i], [data-testid*="paste" i]'));
          if (hasPastedCue) pastedCount++;
        }
        if (cardCount === 0 && attText.length > 0) {
          cardCount = 1;
          if (/adding pasted text|pasted/i.test(attText)) pastedCount = 1;
        }
      } else {
        const shellAdding = Array.from(composerShell.querySelectorAll('span, div, p')).some(el =>
          el.children.length === 0 && !ed.contains(el) && visible(el) &&
          /adding pasted text/i.test((el.textContent || '').trim())
        );
        if (shellAdding) {
          addingPasted = true;
          cardCount = 1;
          pastedCount = 1;
        }
      }

      const sendBtns = Array.from(composerShell.querySelectorAll(sendSel)).filter(b => {
        if (!visible(b)) return false;
        const label = (b.getAttribute('aria-label') || '').toLowerCase();
        if (/voice|dictate|microphone|record|stop|cancel/.test(label)) return false;
        if (
          b.hasAttribute('data-composer-voice-start') ||
          b.hasAttribute('data-dictation-button') ||
          b.hasAttribute('data-composer-stop') ||
          b.hasAttribute('data-composer-voice-stop')
        ) return false;
        if (b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
        return true;
      });
      const sendReady = sendBtns.length > 0 && !addingPasted;

      return { val, valLen, hasLiteralPaste, cardCount, pastedCount, addingPasted, sendReady };
    }, { compSel: COMPOSER_SEL, sendSel: SEND_SEL }).catch(() => null);
  }

  async _waitForPasteAccepted(preSnap, expectedLen, timeoutMs = 2500) {
    const deadline = Date.now() + timeoutMs;
    const minTextLen = Math.max(1, Math.min(Math.floor(expectedLen * 0.7), 50));
    while (Date.now() < deadline) {
      if (this.isAborted || !this.page || this.page.isClosed()) return { accepted: false, mode: null };
      const snap = await this._getComposerState();
      if (snap) {
        if (snap.addingPasted || snap.cardCount > preSnap.cardCount || snap.pastedCount > preSnap.pastedCount) {
          return { accepted: true, mode: 'card' };
        }
        if (snap.valLen >= minTextLen && snap.valLen > preSnap.valLen) {
          return { accepted: true, mode: 'text' };
        }
      }
      await this.page.waitForTimeout(80);
    }
    return { accepted: false, mode: null };
  }

  async _pasteViaOsClipboard(text) {
    if (process.platform !== 'win32') return false;
    const stamp = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const setPath = path.join(os.tmpdir(), `magnum-cgpt-clip-set-${stamp}.txt`);
    const prevPath = path.join(os.tmpdir(), `magnum-cgpt-clip-prev-${stamp}.txt`);
    const prevImgPath = path.join(os.tmpdir(), `magnum-cgpt-clip-prev-${stamp}.png`);
    let mode = '';

    try {
      fs.writeFileSync(setPath, text, 'utf8');
      const setScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$setPath = $env:MAGNUM_CLIP_SET_PATH
$prevPath = $env:MAGNUM_CLIP_PREV_PATH
$prevImgPath = $env:MAGNUM_CLIP_PREV_IMG_PATH
try {
  if (-not [System.Windows.Forms.Clipboard]::ContainsText() -and [System.Windows.Forms.Clipboard]::ContainsFileDropList()) {
    [Console]::Out.WriteLine('__FILEDROP__')
    exit 0
  }
  $mode = '__OK_EMPTY__'
  if ([System.Windows.Forms.Clipboard]::ContainsText()) {
    $old = [System.Windows.Forms.Clipboard]::GetText()
    if ($old) {
      [System.IO.File]::WriteAllText($prevPath, $old, [System.Text.Encoding]::UTF8)
      $mode = '__OK_PREV_TEXT__'
    }
  } elseif ([System.Windows.Forms.Clipboard]::ContainsImage()) {
    $img = [System.Windows.Forms.Clipboard]::GetImage()
    if ($img) {
      $img.Save($prevImgPath, [System.Drawing.Imaging.ImageFormat]::Png)
      $img.Dispose()
      $mode = '__OK_PREV_IMG__'
    }
  }
  $txt = [System.IO.File]::ReadAllText($setPath, [System.Text.Encoding]::UTF8)
  [System.Windows.Forms.Clipboard]::SetDataObject($txt, $true, 10, 100)
  [Console]::Out.WriteLine($mode)
} catch {
  [Console]::Out.WriteLine('__ERR__' + $_.Exception.Message)
}
`;
      mode = await runPsEncoded(setScript, {
        MAGNUM_CLIP_SET_PATH: setPath,
        MAGNUM_CLIP_PREV_PATH: prevPath,
        MAGNUM_CLIP_PREV_IMG_PATH: prevImgPath,
      });

      if (mode !== '__OK_PREV_TEXT__' && mode !== '__OK_PREV_IMG__' && mode !== '__OK_EMPTY__') {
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
      if (mode === '__OK_PREV_TEXT__' || mode === '__OK_PREV_IMG__' || mode === '__OK_EMPTY__') {
        const restoreScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$prevPath = $env:MAGNUM_CLIP_PREV_PATH
$prevImgPath = $env:MAGNUM_CLIP_PREV_IMG_PATH
try {
  if ($prevPath -and (Test-Path -LiteralPath $prevPath)) {
    $old = [System.IO.File]::ReadAllText($prevPath, [System.Text.Encoding]::UTF8)
    if ($old) { [System.Windows.Forms.Clipboard]::SetDataObject($old, $true, 10, 100) }
  } elseif ($prevImgPath -and (Test-Path -LiteralPath $prevImgPath)) {
    $bytes = [System.IO.File]::ReadAllBytes($prevImgPath)
    $ms = New-Object System.IO.MemoryStream(, $bytes)
    $img = [System.Drawing.Image]::FromStream($ms)
    [System.Windows.Forms.Clipboard]::SetImage($img)
    $img.Dispose()
    $ms.Dispose()
  } else {
    [System.Windows.Forms.Clipboard]::Clear()
  }
} catch {}
`;
        await runPsEncoded(restoreScript, {
          MAGNUM_CLIP_PREV_PATH: prevPath,
          MAGNUM_CLIP_PREV_IMG_PATH: prevImgPath,
        }).catch(() => {});
      }
      try { fs.unlinkSync(setPath); } catch {}
      try { fs.unlinkSync(prevPath); } catch {}
      try { fs.unlinkSync(prevImgPath); } catch {}
    }
  }

  async _dispatchSyntheticPaste(text) {
    return await this.page.evaluate(({ compSel, content }) => {
      const visible = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        return r && r.width > 4 && r.height > 4;
      };
      const el = Array.from(document.querySelectorAll(compSel)).reverse().find(visible);
      if (!el) return false;
      el.focus();
      try {
        const dt = new DataTransfer();
        dt.setData('text/plain', content);
        el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
        return true;
      } catch {
        return false;
      }
    }, { compSel: COMPOSER_SEL, content: text }).catch(() => false);
  }

  async _insertChunkedText(input, fullText) {
    const CHUNK = 3000;
    await input.focus().catch(() => {});
    for (let i = 0; i < fullText.length; i += CHUNK) {
      if (this.isAborted || !this.page || this.page.isClosed()) break;
      await this.page.keyboard.insertText(fullText.slice(i, i + CHUNK));
      if (i + CHUNK < fullText.length) {
        await this.page.waitForTimeout(Math.floor(Math.random() * 35) + 20);
      }
    }
    await this.page.waitForTimeout(250);
    const snap = await this._getComposerState();
    const minExpected = Math.max(1, Math.min(Math.floor(fullText.trim().length * 0.7), 50));
    if (!snap || snap.valLen < minExpected) {
      await this.page.evaluate(({ sel, content }) => {
        const visible = (el) => {
          if (!el) return false;
          const r = el.getBoundingClientRect();
          return r && r.width > 4 && r.height > 4;
        };
        const el = Array.from(document.querySelectorAll(sel)).reverse().find(visible);
        if (!el) return;
        el.focus();
        const isField = el.tagName === 'TEXTAREA' || el.tagName === 'INPUT';
        if (isField) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set
            || Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
          if (setter) setter.call(el, content); else el.value = content;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
          try { document.execCommand('selectAll', false, null); document.execCommand('delete', false, null); } catch {}
          const lines = content.split('\n');
          for (let i = 0; i < lines.length; i++) {
            if (i > 0) document.execCommand('insertParagraph', false, null);
            if (lines[i].length) document.execCommand('insertText', false, lines[i]);
          }
        }
      }, { sel: COMPOSER_SEL, content: fullText }).catch(() => {});
      await this.page.waitForTimeout(250);
    }
  }

  async _fillComposerHuman(input, text) {
    const fullText = String(text || '');
    await ensureNativeWindowAwake(this.page).catch(() => {});

    const clickedInput = await this.humanClick(input);
    if (!clickedInput) await input.focus().catch(() => {});
    await this.page.waitForTimeout(Math.floor(Math.random() * 140) + 120);

    const preSnap = (await this._getComposerState()) || {
      valLen: 0, cardCount: 0, pastedCount: 0, addingPasted: false, hasLiteralPaste: false, sendReady: false
    };

    if (preSnap.valLen > 0) {
      await this.clearComposer({ attempts: 2, settleMs: 120, waitMs: 2000 });
      preSnap.valLen = 0;
      preSnap.hasLiteralPaste = false;
    }

    if (fullText.length <= 60 && !/[\r\n]/.test(fullText)) {
      await this.page.keyboard.type(fullText, { delay: Math.floor(Math.random() * 24) + 24 });
      const res = await this._waitForPasteAccepted(preSnap, fullText.length, 800);
      if (res.accepted) return { preSnap, mode: res.mode };
    } else {
      await input.focus().catch(() => {});
      const osPasted = await this._pasteViaOsClipboard(fullText);
      if (osPasted) {
        const res = await this._waitForPasteAccepted(preSnap, fullText.length, 2500);
        if (res.accepted) return { preSnap, mode: res.mode };
      }

      await input.focus().catch(() => {});
      const synPasted = await this._dispatchSyntheticPaste(fullText);
      if (synPasted) {
        const res = await this._waitForPasteAccepted(preSnap, fullText.length, 2500);
        if (res.accepted) return { preSnap, mode: res.mode };
      }
    }

    await this._insertChunkedText(input, fullText);
    return { preSnap, mode: 'insert' };
  }

  _isConvUrl(u) {
    return /chatgpt\.com\/c\//i.test(String(u || ''));
  }

  async ensureConversation(targetUrl) {
    if (!this.page || this.page.isClosed()) return false;
    const want = String(targetUrl || this.conversationUrl || '').trim();
    if (!this._isConvUrl(want)) return false;
    const norm = (u) => String(u || '').split('?')[0].split('#')[0].replace(/\/+$/, '');
    if (norm(this.page.url()) === norm(want)) return true;
    try {
      await this.page.goto(want, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await this.page.waitForSelector(COMPOSER_SEL, { timeout: 12000 }).catch(() => {});
      await this.page.waitForTimeout(700);
      if (this._isConvUrl(this.page.url())) {
        this.conversationUrl = this.page.url();
        return true;
      }
      return false;
    } catch {
      return this._isConvUrl(this.page.url());
    }
  }

  async sendMessage(text, options = {}) {
    if (options.lang) this.lang = options.lang === 'fa' ? 'fa' : 'en';
    if (!this.page || this.page.isClosed()) throw new Error(this.t('closed'));
    await ensureNativeWindowAwake(this.page).catch(() => {});
    const targetConv = String(options.conversationUrl || this.conversationUrl || '').trim();
    const onSite = /chatgpt\.com/.test(this.page.url());
    const onConv = this._isConvUrl(this.page.url());
    if (!onSite) {
      await this.page.goto(this._isConvUrl(targetConv) ? targetConv : CHATGPT_NEW_CHAT, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await this.page.waitForTimeout(1200);
    } else if (!onConv && this._isConvUrl(targetConv)) {
      // پیام ادامه‌دار هرگز نباید به صفحه اصلی برود؛ به همان گفتگوی نشست برگرد
      await this.ensureConversation(targetConv);
    }

    const auth = await this.getAuthState();
    if (auth.status === 'login_page') {
      const e = new Error('CHATGPT_LOGIN_REQUIRED'); e.code = 'CHATGPT_LOGIN_REQUIRED'; throw e;
    }
    if (auth.status === 'captcha') {
      const e = new Error('CAPTCHA_REQUIRED'); e.code = 'CAPTCHA_REQUIRED'; throw e;
    }

    const wantThink = typeof options.chatgptThink === 'boolean' ? options.chatgptThink : this.thinkEnabled;
    await this.setThinkEnabled(wantThink);

    // پاک‌سازی متن پیش‌نویس و کارت‌های پیست نیمه‌کاره قبلی (فایل‌های کاربر دست‌نخورده می‌مانند)
    await this.clearComposer({ attempts: 2, waitMs: 3000, settleMs: 120, clearPastedOnly: true });

    const pre = await this.extractLiveState();
    const preUrl = this.page.url();
    const preUserCount = (pre && pre.userTurnCount) || 0;
    this._baseline = {
      ids: (pre && pre.turnIds) || [],
      lastText: (pre && pre.bodyText) || '',
      count: (pre && pre.turnCount) || 0
    };

    const input = await this.findInputElement();
    if (!input) throw new Error(this.t('notReady'));

    const full = String(text);
    const { preSnap } = await this._fillComposerHuman(input, full);

    // صبر برای پایان یافتن "Adding pasted text..." و آماده شدن دکمه ارسال
    const readyDeadline = Date.now() + 18000;
    let sawAddingPasted = false;
    let isComposerReady = false;

    while (Date.now() < readyDeadline) {
      if (this.isAborted) throw new Error(this.t('cancelled'));
      const snap = await this._getComposerState();
      if (snap) {
        if (snap.addingPasted) sawAddingPasted = true;
        const hasContent = snap.valLen > 0 || snap.cardCount > preSnap.cardCount || snap.pastedCount > preSnap.pastedCount;
        if (!snap.addingPasted && snap.sendReady && hasContent) {
          isComposerReady = true;
          break;
        }
        if (sawAddingPasted && !snap.addingPasted && !hasContent) {
          break;
        }
      }
      await this.page.waitForTimeout(200);
    }

    // ریکاوری اگر ChatGPT روی "Adding pasted text..." قفل شد یا کارت را حذف کرد
    if (!isComposerReady) {
      const snap = await this._getComposerState();
      if (snap && (snap.addingPasted || (snap.valLen === 0 && snap.cardCount <= preSnap.cardCount))) {
        console.warn('⚠️ ChatGPT pasted-text attachment stalled — recovering via inline chunked input...');
        if (snap.addingPasted || snap.cardCount > preSnap.cardCount) {
          await this._removePastedChips({ all: false });
        }
        const retryInput = await this.findInputElement();
        if (!retryInput) throw new Error(this.t('notReady'));
        await this.humanClick(retryInput);
        await retryInput.focus().catch(() => {});
        await this.page.waitForTimeout(120);
        await this._insertChunkedText(retryInput, full);

        const waitSend = Date.now() + 5000;
        while (Date.now() < waitSend) {
          const s2 = await this._getComposerState();
          if (s2 && s2.sendReady && s2.valLen > 0) {
            isComposerReady = true;
            break;
          }
          await this.page.waitForTimeout(150);
        }
      }
    }

    await this.page.waitForTimeout(Math.floor(Math.random() * 250) + 250);

    const isSent = async () => {
      if (!this.page || this.page.isClosed()) return false;
      if (!/\/c\//.test(preUrl) && /\/c\//.test(this.page.url())) return true;
      const [snap, st] = await Promise.all([
        this._getComposerState(),
        this.extractLiveState()
      ]);
      if (st && (st.stopVisible || st.thinkingVisible)) return true;
      if (st && st.turnCount > (this._baseline?.count || 0)) return true;
      if (st && st.userTurnCount > preUserCount) return true;
      if (snap && snap.valLen === 0 && snap.cardCount === 0 && !snap.addingPasted) return true;
      return false;
    };

    let sent = false;
    for (let attempt = 1; attempt <= 3 && !sent; attempt++) {
      const clicked = await this.clickSendButton();
      if (!clicked) {
        const curInput = await this.findInputElement();
        if (curInput) await curInput.focus().catch(() => {});
        await this.page.keyboard.press('Enter');
      }
      const checkDeadline = Date.now() + 1600;
      while (Date.now() < checkDeadline) {
        await this.page.waitForTimeout(200);
        if (await isSent()) { sent = true; break; }
      }
      if (!sent) {
        const curInput = await this.findInputElement();
        if (curInput) await curInput.focus().catch(() => {});
        await this.page.keyboard.press('Enter');
        await this.page.waitForTimeout(700);
        sent = await isSent();
      }
      if (!sent) console.warn(`⚠️ ChatGPT send attempt ${attempt} not confirmed — retrying...`);
    }

    if (!sent) {
      throw new Error(this.t('sendFailed'));
    }

    if (this._isConvUrl(this.page.url())) this.conversationUrl = this.page.url();
    return true;
  }

  async extractLiveState() {
    if (!this.page || this.page.isClosed()) return null;
    try {
      return await this.page.evaluate(({ compSel, stopSel }) => {
        const visible = (el) => {
          if (!el) return false;
          const r = el.getBoundingClientRect();
          if (!r || r.width < 2 || r.height < 2) return false;
          const st = window.getComputedStyle(el);
          return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
        };
        const norm = (s) => (s || '').replace(/\u00a0/g, ' ').trim();
        const url = location.href;

        const composer = document.querySelector(compSel);
        const composerReady = !!composer && visible(composer) && !composer.hasAttribute('disabled');

        const onAuthHost = /(^|\.)auth\.openai\.com$/.test(location.hostname) || location.hostname === 'accounts.google.com';
        const loginModal = document.querySelector('#mobile-auth-dialog[open]');
        const loginBtn = document.querySelector('button[data-login-button], a[href*="/auth/login"]');
        const needsLogin = onAuthHost || !!loginModal || /\/auth\/(login|login_with)/.test(location.pathname) || (!composerReady && !!loginBtn);

        const cfTitle = /just a moment|attention required|verify you are human/i.test(document.title);
        const cfStage = document.querySelector('#challenge-stage, #turnstile-wrapper, iframe[src*="challenges.cloudflare.com"]');
        const bodyHead = (document.body ? document.body.innerText : '').slice(0, 1500);
        const captcha = !composerReady && (cfTitle || (cfStage && visible(cfStage)) || /verify you are human|checking your browser/i.test(bodyHead));

        const stopVisible = Array.from(document.querySelectorAll(stopSel)).some(visible);
        const streamingEl = document.querySelector('.result-streaming, [data-dil-streaming="true"], [data-testid="conversation-turn-streaming"], [data-is-streaming="true"]');
        const thinkLeaf = Array.from(document.querySelectorAll('span, div, p'))
          .filter(el => el.children.length === 0 && visible(el) && !el.closest('form[data-chatgpt-composer], pre, code'))
          .reverse()
          .find(el => /^(Thinking|Reasoning|Generating)(…|\.{3})?$/i.test((el.textContent || '').trim()));
        const thinkingVisible = !!streamingEl || !!thinkLeaf;

        const userTurnCount = Array.from(
          document.querySelectorAll('[data-message-author-role="user"], [data-turn="user"], [data-user-message]')
        ).filter(visible).length;

        let turnEls = Array.from(document.querySelectorAll('[data-response-body]')).filter(visible);
        let idAttr = 'data-response-body';
        if (!turnEls.length) {
          turnEls = Array.from(document.querySelectorAll('[data-message-author-role="assistant"]')).filter(visible);
          idAttr = 'data-message-id';
        }
        if (!turnEls.length) {
          turnEls = Array.from(document.querySelectorAll('[data-dil-response]')).filter(visible);
          idAttr = 'data-dil-message-id';
        }
        const idOf = (el) => {
          const direct = el.getAttribute(idAttr);
          if (direct) return direct;
          const dil = el.querySelector('[data-dil-message-id]');
          if (dil) return dil.getAttribute('data-dil-message-id') || '';
          const sel = el.querySelector('[data-chatgpt-selection-message-id]');
          if (sel) return sel.getAttribute('data-chatgpt-selection-message-id') || '';
          return '';
        };
        const turnIds = turnEls.map(idOf);
        const lastEl = turnEls.length ? turnEls[turnEls.length - 1] : null;
        const lastTurnId = lastEl ? idOf(lastEl) : '';

        const wrapCodeFence = (raw, lang = 'json') => {
          const s = (raw || '').trim();
          const maxRun = (s.match(/`+/g) || []).reduce((m, r) => Math.max(m, r.length), 2);
          const fence = '`'.repeat(Math.max(3, maxRun + 1));
          return fence + lang + '\n' + s + '\n' + fence;
        };

        let bodyText = '';
        if (lastEl) {
          const codes = Array.from(lastEl.querySelectorAll('[data-chatgpt-copy-code]'))
            .map(n => n.getAttribute('data-chatgpt-copy-code') || '')
            .filter(c => c.trim().length > 0);
          const actionCode = [...codes].reverse().find(c => /["«“]action["»”]\s*:/i.test(c));
          if (actionCode) {
            bodyText = wrapCodeFence(actionCode, 'json');
          } else {
            const rawFull = norm(lastEl.innerText || lastEl.textContent || '');
            const looksLikePlainAction = /["«“]action["»”]\s*:/i.test(rawFull);
            if (!looksLikePlainAction && codes.length) {
              bodyText = codes.map(c => {
                const t = c.trim();
                const lang = /^[{[]/.test(t) ? 'json' : '';
                return wrapCodeFence(t, lang);
              }).join('\n');
            } else {
              const clone = lastEl.cloneNode(true);
              clone.querySelectorAll('button, [data-markdown-copy="exclude"], [class*="actionRow"], [class*="turn-action"], [data-code-block-controls]').forEach(n => n.remove());
              clone.querySelectorAll('br').forEach(br => br.replaceWith(document.createTextNode('\n')));
              clone.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, blockquote, tr').forEach(b => {
                b.appendChild(document.createTextNode('\n'));
              });
              bodyText = norm(clone.innerText || clone.textContent || '');
            }
          }
        }

        let finishedMarker = false;
        if (lastEl) {
          const scope = lastEl.closest('[data-turn-key]') || lastEl.parentElement || lastEl;
          finishedMarker = !!scope.querySelector(
            'button[aria-label="Rate response"], button[aria-label="Read aloud"], [data-testid="copy-turn-action-button"], button[aria-label="More actions"], button[aria-label="Good response"], button[aria-label="Bad response"]'
          );
        }
        const responseComplete = Array.from(document.querySelectorAll('[role="status"]'))
          .some(el => /response complete/i.test(el.textContent || ''));

        const RATE_RE = /you(?:'ve| have) reached|usage limit|rate limit|too many requests|out of (?:free )?messages|limit reached|try again later|upgrade to (?:plus|pro)|get plus to|you(?:'re| are) out of/i;
        const bannerEls = Array.from(document.querySelectorAll('[role="alert"], [data-testid*="rate-limit"], [class*="rate-limit"], [class*="usage-limit"], [class*="error-banner"], [data-testid="conversation-error"]'))
          .filter(el => visible(el) && (!el.closest('pre, code, [data-response-body]') || el.matches('[data-testid="conversation-error"], [data-testid*="rate-limit"]')));
        const bannerText = bannerEls.map(el => norm(el.innerText || '')).join('\n');
        const rateLimit = RATE_RE.test(bannerText);
        const errorText = /error|wrong|failed|unable|couldn't/i.test(bannerText) ? bannerText.slice(0, 400) : '';

        const notFound = !composerReady && /conversation not found|this conversation may have been deleted|doesn't exist|page not found/i.test(bodyHead);

        return {
          bodyText, turnIds, turnCount: turnEls.length, userTurnCount, lastTurnId,
          stopVisible, thinkingVisible, finishedMarker, responseComplete,
          rateLimit, errorText, needsLogin, captcha, notFound, composerReady, url
        };
      }, { compSel: COMPOSER_SEL, stopSel: STOP_SEL });
    } catch { return null; }
  }

  async getAuthState() {
    if (!this.page || this.page.isClosed()) return { status: 'closed', url: '' };
    const url = this.page.url();
    if (/auth\.openai\.com|accounts\.google\.com|\/auth\/login/.test(url)) return { status: 'login_page', url };
    const st = await this.extractLiveState();
    if (!st) return { status: 'loading', url };
    if (st.captcha) return { status: 'captcha', url };
    if (st.needsLogin) return { status: 'login_page', url };
    if (!st.composerReady) return { status: 'no_input', url };
    return { status: 'ready', url };
  }

  async waitForCompletion(onProgress, onStatus = null) {
    this.isAborted = false;
    const baseline = this._baseline || { ids: [], lastText: '', count: 0 };
    const baseIds = new Set(baseline.ids || []);
    let lastLen = -1, stable = 0, loops = 0, emptyNew = 0;
    let sawRunning = false, sawNewTurn = false, lastEmitted = '';

    while (true) {
      if (this.isAborted) throw new Error(this.t('cancelled'));
      if (!this.page || this.page.isClosed()) throw new Error(this.t('closed'));
      await this.page.waitForTimeout(700);
      if (this.isAborted) throw new Error(this.t('cancelled'));
      loops++;

      const state = await this.extractLiveState();
      if (!state) continue;

      if (state.captcha) { const e = new Error('CAPTCHA_REQUIRED'); e.code = 'CAPTCHA_REQUIRED'; throw e; }
      if (state.needsLogin) { const e = new Error('CHATGPT_LOGIN_REQUIRED'); e.code = 'CHATGPT_LOGIN_REQUIRED'; throw e; }
      if (state.rateLimit) { const e = new Error('CHATGPT_RATE_LIMIT'); e.code = 'CHATGPT_RATE_LIMIT'; throw e; }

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
        if (loops > 110 && !sawRunning) {
          const e = new Error('NO_NEW_RESPONSE: ChatGPT never started a new reply.');
          e.code = 'NO_NEW_RESPONSE'; throw e;
        }
        if (loops > 300) {
          const e = new Error('NO_NEW_RESPONSE: ChatGPT response could not be located.');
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
        const need = (state.finishedMarker || state.responseComplete) ? 1 : 3;
        if (stable >= need) {
          await this.page.waitForTimeout(450);
          const verify = await this.extractLiveState();
          if (verify && !verify.stopVisible && !verify.thinkingVisible &&
              (verify.bodyText || '') === text &&
              (!state.lastTurnId || verify.lastTurnId === state.lastTurnId)) {
            console.log('✅ ChatGPT response finished and verified (pre-send baseline).');
            return text;
          }
          if (verify && (verify.stopVisible || verify.thinkingVisible)) sawRunning = true;
          stable = 0;
          continue;
        }
      } else {
        emptyNew++;
        stable = 0;
        if (emptyNew > 40) {
          if (state.errorText) throw new Error(this.t('errorPrefix', state.errorText));
          const e = new Error('NO_NEW_RESPONSE: ChatGPT started a reply but no content was captured.');
          e.code = 'NO_NEW_RESPONSE'; throw e;
        }
      }

      if (loops > 420) {
        if (text.length > 5) return text;
        throw new Error(this.t('timeout'));
      }
    }
  }

  async startNewChat() {
    if (!this.page || this.page.isClosed()) return false;
    try {
      this.conversationUrl = null;
      this._baseline = null;
      const checkClean = () => this.page.evaluate((compSel) => {
        if (/\/c\//i.test(location.pathname)) return false;
        const hasTurns = document.querySelectorAll('[data-response-body], [data-message-author-role], [data-turn]').length > 0;
        if (hasTurns) return false;
        const ed = document.querySelector(compSel);
        const val = ed ? ((ed.value !== undefined ? ed.value : ed.innerText) || '').replace(/\u00a0/g, ' ').trim() : '';
        const att = document.querySelector('[data-composer-attachments]');
        const hasAtt = Boolean(att && att.children.length > 0);
        return !val && !hasAtt;
      }, COMPOSER_SEL).catch(() => false);

      if (await checkClean()) return true;

      let navigatedInApp = false;
      const spaBtn = this.page.locator('a[data-testid="create-new-chat-button"], button[data-testid="create-new-chat-button"], button[aria-label="New chat"]').first();
      if (await spaBtn.isVisible({ timeout: 400 }).catch(() => false)) {
        navigatedInApp = await this.humanClick(spaBtn);
      } else {
        await this.page.keyboard.press('Control+Shift+O').catch(() => {});
        navigatedInApp = true;
      }

      let isNewPage = false;
      if (navigatedInApp) {
        const deadline = Date.now() + 1500;
        while (Date.now() < deadline) {
          const ok = await this.page.evaluate(() =>
            !/\/c\//i.test(location.pathname) &&
            document.querySelectorAll('[data-response-body], [data-message-author-role]').length === 0
          ).catch(() => false);
          if (ok) { isNewPage = true; break; }
          await this.page.waitForTimeout(80);
        }
      }

      if (!isNewPage) {
        await this.page.goto(CHATGPT_NEW_CHAT, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await this.page.waitForSelector(COMPOSER_SEL, { timeout: 8000 }).catch(() => {});
      }

      const auth = await this.getAuthState();
      if (auth.status === 'login_page' || auth.status === 'captcha') return true;

      const needsClear = await this.page.evaluate(() => {
        const att = document.querySelector('[data-composer-attachments]');
        return Boolean(att && att.children.length > 0);
      }).catch(() => false);

      if (needsClear || (await this.readComposerText())) {
        await this.clearComposer({ attempts: 2, settleMs: 180, waitMs: 2500, clearAllAttachments: true });
      }
      return true;
    } catch (e) {
      console.warn('ChatGPT startNewChat warning:', e.message);
      return false;
    }
  }

  async getChatUrl() {
    if (!this.page || this.page.isClosed()) return null;
    const u = this.page.url();
    if (this._isConvUrl(u)) this.conversationUrl = u;
    return u;
  }

  async parkTab() {
    if (!this.page || this.page.isClosed()) return;
    try {
      // ★ قبل از پارک، پیش‌نویس ارسال‌نشده پاک شود تا ChatGPT اصلاً آن را ذخیره نکند
      await this.clearComposer({ attempts: 2, waitMs: 1500, settleMs: 150, clearAllAttachments: true }).catch(() => {});
      await this.page.goto('about:blank', { waitUntil: 'domcontentloaded', timeout: 8000 });
    } catch (e) { console.warn('parkTab warning:', e.message); }
  }

  async checkChatExists(targetUrl) {
    if (!this.page || this.page.isClosed()) return true;
    if (!targetUrl) return true;
    if (!targetUrl.includes('chatgpt.com/c/')) return false;
    try {
      const norm = (u) => String(u || '').split('?')[0].split('#')[0].replace(/\/+$/, '');
      if (norm(this.page.url()) !== norm(targetUrl)) {
        await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
      }
      await this.page.waitForSelector(COMPOSER_SEL, { timeout: 12000 }).catch(() => {});
      const deadline = Date.now() + 2500;
      while (Date.now() < deadline) {
        if (this.page.isClosed()) return true;
        const url = this.page.url();
        if (/\/auth\/(login|login_with)|auth\.openai\.com|accounts\.google\.com/i.test(url)) return true;
        if (!url.includes('/c/')) return false;
        const verdict = await this.page.evaluate((compSel) => {
          const clone = document.body ? document.body.cloneNode(true) : null;
          if (clone) {
            clone.querySelectorAll('[data-response-body], [data-message-author-role], [data-turn], pre, code').forEach(el => el.remove());
          }
          const chromeHead = ((clone && clone.innerText) || '').slice(0, 2000);
          const turns = document.querySelectorAll('[data-response-body], [data-message-author-role="assistant"], [data-message-author-role="user"]').length;
          return {
            notFound: /unable to load conversation|can't load conversation|conversation not found|may have been deleted|page not found/i.test(chromeHead),
            turns,
            hasComposer: !!document.querySelector(compSel)
          };
        }, COMPOSER_SEL).catch(() => null);
        if (verdict) {
          if (verdict.notFound && verdict.turns === 0) return false;
          if (verdict.turns > 0) return true;
        }
        await this.page.waitForTimeout(300);
      }
      const finalUrl = this.page.url();
      if (/\/auth\/(login|login_with)|auth\.openai\.com|accounts\.google\.com/i.test(finalUrl)) return true;
      if (!finalUrl.includes('/c/')) return false;
      const finalNotFound = await this.page.evaluate(() => {
        const clone = document.body ? document.body.cloneNode(true) : null;
        if (clone) {
          clone.querySelectorAll('[data-response-body], [data-message-author-role], [data-turn], pre, code').forEach(el => el.remove());
        }
        const chromeHead = ((clone && clone.innerText) || '').slice(0, 2000);
        return /unable to load conversation|can't load conversation|conversation not found|may have been deleted|page not found/i.test(chromeHead);
      }).catch(() => false);
      return !finalNotFound;
      // نبود کامپوزر در لحظه، دلیل حذف گفتگو نیست (هیدریشن SPA جدید کند است)
      return true;
    } catch {
      return true;
    }
  }
}

module.exports = ChatGptDriver;
module.exports.CHATGPT_URL = CHATGPT_URL;
module.exports.CHATGPT_NEW_CHAT = CHATGPT_NEW_CHAT;
module.exports.CHATGPT_LOGIN_URL = CHATGPT_LOGIN_URL;