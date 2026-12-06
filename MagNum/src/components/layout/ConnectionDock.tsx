import React, { useEffect, useRef, useState } from 'react';
import { Globe, LogOut, ChevronDown, MonitorOff, Lock } from 'lucide-react';
import { Language, translations } from '../../i18n/translations';
import { ProviderLogo } from '../shared/ProviderLogo';
import { MotionCheckMark } from '../shared/MotionControls';
import { useAnimatedMount } from '../../hooks/useAnimatedMount';
import { Tooltip } from '../shared/Tooltip';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected';
export type ProviderName = 'deepseek' | 'gemini' | 'chatgpt' | 'zai';
export interface ProvidersStatus { deepseek: ConnectionStatus; gemini: ConnectionStatus; chatgpt: ConnectionStatus; zai: ConnectionStatus; }

interface ConnectionDockProps {
  providers: ProvidersStatus;
  selectedProvider: ProviderName;
  onSelectProvider: (p: ProviderName) => void;
  onConnect: (p: ProviderName) => void;
  onShowBrowser: (p: ProviderName) => void;
  onHideBrowser: (p: ProviderName) => void;
  onDisconnect: (p: ProviderName) => void;
  locked?: boolean;
  lang?: Language;
}

const META: Record<ProviderName, { label: string; color: string; rgb: string }> = {
  deepseek: { label: 'DeepSeek', color: '#4d6bfe', rgb: '77, 107, 254' },
  gemini:   { label: 'Gemini',   color: '#4285f4', rgb: '66, 133, 244' },
  chatgpt:  { label: 'ChatGPT',  color: '#10a37f', rgb: '16, 163, 127' },
  zai:      { label: 'Z.ai',     color: '#8b5cf6', rgb: '139, 92, 246' }
};

const PROVIDERS_ORDER: ProviderName[] = ['deepseek', 'gemini', 'chatgpt', 'zai'];

export const ConnectionDock: React.FC<ConnectionDockProps> = ({
  providers, selectedProvider, onSelectProvider, onConnect,
  onShowBrowser, onHideBrowser, onDisconnect, locked = false, lang = 'en'
}) => {
  const [open, setOpen] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const { mounted, visible } = useAnimatedMount(open, 190);
  const boxRef = useRef<HTMLDivElement>(null);
  const prevSel = useRef(selectedProvider);
  const t = translations[lang];
  const isFa = lang === 'fa';

  useEffect(() => {
    if (prevSel.current !== selectedProvider) {
      setBurstKey(Date.now());
      prevSel.current = selectedProvider;
    }
  }, [selectedProvider]);

  const statusText: Record<ConnectionStatus, string> = {
    disconnected: t.statusDisconnected,
    connecting: t.statusConnecting,
    connected: t.statusConnected
  };

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const dot = (s: ConnectionStatus, color: string) => (
    <span style={{
      width: 6, height: 6, borderRadius: '50%', flexShrink: 0,
      background: s === 'connected' ? color : s === 'connecting' ? '#f59e0b' : 'var(--text-dim)',
      boxShadow: s === 'connected' ? `0 0 7px ${color}` : 'none',
      animation: s === 'connecting' ? 'cursorPulse 1.4s infinite' : 'none',
      transition: 'background 0.25s ease, box-shadow 0.25s ease'
    }} />
  );

  const sel = selectedProvider;
  const selStatus = providers[sel];
  const selMeta = META[sel];

  const pick = (p: ProviderName) => {
    if (locked) return;
    setBurstKey(Date.now());
    onSelectProvider(p);
    if (providers[p] === 'disconnected') onConnect(p);
    setOpen(false);
  };

  const row = (p: ProviderName, idx: number) => {
    const s = providers[p];
    const active = p === sel;
    const m = META[p];
    return (
      <div
        key={p}
        onClick={() => pick(p)}
        className={`mg-provider-row ${active ? 'is-active' : ''} ${locked && !active ? 'is-locked' : ''}`}
        style={{
          '--pc': m.color,
          '--pc-rgb': m.rgb,
          animationDelay: `${idx * 40}ms`,
          cursor: locked && !active ? 'default' : 'pointer',
          opacity: locked && !active ? 0.45 : 1
        } as React.CSSProperties}
      >
        {active && burstKey > 0 && <span key={`rb-${burstKey}`} className="mg-burst" />}
        {active && burstKey > 0 && (
          <span className="mg-shine-clip"><span key={`rs-${burstKey}`} className="mg-shine" /></span>
        )}
        <div className="mg-provider-logo-box">
          <ProviderLogo provider={p} size={17} />
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span dir="ltr" style={{ fontSize: 12, fontWeight: 700, color: active ? m.color : 'var(--text-main)' }}>
              {m.label}
            </span>
            {active && (
              <span style={{ color: m.color, display: 'inline-flex', alignItems: 'center' }}>
                <MotionCheckMark size={11} />
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            {dot(s, m.color)}
            <span style={{ fontSize: 10, color: s === 'connected' ? m.color : 'var(--text-dim)' }}>
              {statusText[s]}
            </span>
          </div>
        </div>

        {s !== 'disconnected' && (
          <span style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              <Tooltip content={t.showWindowTip} position="top">
                <button
                  onClick={() => onShowBrowser(p)}
                  className="mg-icon-btn"
                  style={{
                    color: 'var(--text-muted)', padding: '1px 5px', borderRadius: 5,
                    fontSize: 9.5, fontWeight: 600, gap: 3, whiteSpace: 'nowrap'
                  }}
                >
                  <Globe size={10} /> {t.showWindow}
                </button>
              </Tooltip>
              <Tooltip content={t.hideWindowTip} position="top">
                <button
                  onClick={() => onHideBrowser(p)}
                  className="mg-icon-btn"
                  style={{
                    color: 'var(--text-dim)', padding: '1px 5px', borderRadius: 5,
                    fontSize: 9.5, fontWeight: 600, gap: 3, whiteSpace: 'nowrap'
                  }}
                >
                  <MonitorOff size={10} /> {t.hideWindow}
                </button>
              </Tooltip>
            </span>
            <Tooltip content={t.disconnectTitle} position="top">
              <button
                onClick={() => onDisconnect(p)}
                className="mg-icon-btn"
                style={{ color: 'var(--text-dim)', padding: 4, borderRadius: 6 }}
              >
                <LogOut size={12} />
              </button>
            </Tooltip>
          </span>
        )}
      </div>
    );
  };

  return (
    <div ref={boxRef} style={{ position: 'relative' }}>
      <Tooltip content={t.modelConnTitle} position="top" disabled={open}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="mg-model-pill"
        style={{ '--pc': selMeta.color, '--pc-rgb': selMeta.rgb } as React.CSSProperties}
      >
        {burstKey > 0 && <span key={`pb-${burstKey}`} className="mg-burst" />}
        {burstKey > 0 && (
          <span className="mg-shine-clip"><span key={`ps-${burstKey}`} className="mg-shine" /></span>
        )}
        <span key={sel} className={burstKey > 0 ? 'mg-chip-in' : ''} style={{ display: 'inline-flex' }}>
          <ProviderLogo provider={sel} size={14} />
        </span>
        {dot(selStatus, selMeta.color)}
        <span>{selMeta.label}</span>
        {locked && <Lock size={10} style={{ opacity: 0.5 }} />}
        <span className="mg-chevron-down" data-open={open ? 'true' : 'false'}>
          <ChevronDown size={11} style={{ opacity: 0.7 }} />
        </span>
      </button>
      </Tooltip>

      {mounted && (
        <div
          dir={isFa ? 'rtl' : 'ltr'}
          className="mg-popover"
          data-origin="bottom-start"
          data-state={visible ? 'open' : 'closed'}
          style={{
            position: 'absolute', bottom: '100%', left: 0, marginBottom: 8,
            width: 332, background: 'var(--bg-popover)',
            border: '1px solid var(--border-subtle)', borderRadius: 14,
            boxShadow: '0 18px 44px var(--shadow-heavy)', padding: 8, zIndex: 4000,
            display: 'flex', flexDirection: 'column', gap: 6
          }}
        >
          <span style={{ fontSize: 10, color: 'var(--text-dim)', fontWeight: 700, letterSpacing: isFa ? 0 : 0.4, padding: '2px 4px' }}>
            {t.aiProvidersHeader} {locked ? t.providersLockedNote : t.providersSingleNote}
          </span>
          {PROVIDERS_ORDER.map((p, idx) => row(p, idx))}
        </div>
      )}
    </div>
  );
};
