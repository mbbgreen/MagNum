import { AppSettings } from '../types';
import { getCurrentWindow, UserAttentionType } from '@tauri-apps/api/window';

const SETTINGS_KEY = 'magnum_app_settings_v1';
const READ_ACCESS_MIGRATED_KEY = 'magnum_read_access_default_v2';

export const REQUIRED_DOMAINS = [
  'chat.deepseek.com',
  'aistudio.google.com',
  'accounts.google.com',
  'chatgpt.com',
  'chat.z.ai',
  'magnum.nethersgames.com'
];

export const DEFAULT_APP_SETTINGS: AppSettings = {
  showTips: true,
  startupRestore: 'default',
  systemNotifications: true,
  warningNotifications: false,
  completionSound: true,

  toolDensity: 'compact',
  chatWidth: 'default',
  codeWordWrap: false,
  reduceTransparency: false,
  uiZoom: 100,
  codeFontSize: 12,

  submitWithCtrlEnter: false,
  newMessageBehavior: 'queue',
  webSearchTool: true,
  autoAcceptWebSearch: true,
  readAccess: 'system',
  fileDeletionProtection: true,
  externalFileProtection: true,
  commandAllowlist: ['git status', 'git diff', 'git log', 'npm test', 'npm run build', 'cargo check', 'cargo test', 'dir', 'ls', 'pwd'],
  commandDenylist: ['rm -rf', 'rmdir /s', 'del /s', 'del /f', 'format ', 'git reset --hard', 'git clean -f', 'Remove-Item -Recurse'],

  browserProtection: false,
  openLocalLinks: true,
  httpMode: 'HTTP/2',
  proxyUrl: '',
  context7ApiKey: '',
  searxngUrl: '',

  indexForInstantGrep: true,
  respectGitignore: true
};

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      localStorage.setItem(READ_ACCESS_MIGRATED_KEY, '1');
      return DEFAULT_APP_SETTINGS;
    }
    const parsed = JSON.parse(raw);
    const merged: AppSettings = {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      commandAllowlist: Array.isArray(parsed.commandAllowlist) ? parsed.commandAllowlist : DEFAULT_APP_SETTINGS.commandAllowlist,
      commandDenylist: Array.isArray(parsed.commandDenylist) ? parsed.commandDenylist : DEFAULT_APP_SETTINGS.commandDenylist
    };
    if (!localStorage.getItem(READ_ACCESS_MIGRATED_KEY)) {
      localStorage.setItem(READ_ACCESS_MIGRATED_KEY, '1');
      if (merged.readAccess === 'workspace') {
        merged.readAccess = 'system';
        saveAppSettings(merged);
      }
    }
    return merged;
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export function saveAppSettings(s: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {}
}

export function applyAppearanceVars(s: AppSettings): void {
  const root = document.documentElement;
  const widthMap = { narrow: '640px', default: '780px', wide: '1040px' };
  root.style.setProperty('--chat-max-width', widthMap[s.chatWidth] || '780px');
  root.style.setProperty('--code-font-size', `${Math.min(20, Math.max(10, s.codeFontSize || 12))}px`);
  root.style.setProperty('--code-white-space', s.codeWordWrap ? 'pre-wrap' : 'pre');
  root.style.zoom = `${Math.min(125, Math.max(80, s.uiZoom || 100))}%`;
  if (s.reduceTransparency) root.setAttribute('data-reduce-transparency', 'true');
  else root.removeAttribute('data-reduce-transparency');
}

export function playNotificationSound(kind: 'done' | 'warn' = 'done'): void {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = kind === 'done' ? [523.25, 659.25] : [440, 349.23];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.11;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.07, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
    setTimeout(() => ctx.close().catch(() => {}), 700);
  } catch {}
}

export async function notifyAttention(title: string, body: string, desktopEnabled: boolean): Promise<void> {
  if (!desktopEnabled) return;
  const isUnfocused = document.hidden || !document.hasFocus();
  if (!isUnfocused) return;
  try {
    await getCurrentWindow().requestUserAttention(UserAttentionType.Informational).catch(() => {});
  } catch {}
  try {
    if ('Notification' in window) {
      if (Notification.permission === 'default') {
        await Notification.requestPermission().catch(() => {});
      }
      if (Notification.permission === 'granted' && isUnfocused) {
        new Notification(title, { body });
      }
    }
  } catch {}
}
