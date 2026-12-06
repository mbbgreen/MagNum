import React from 'react';
import { AlertTriangle, Plus, RefreshCw } from 'lucide-react';
import { ModelProvider } from '../../types';
import { Language, translations } from '../../i18n/translations';
import { getProviderDisplayName } from '../../utils/providerLimits';

interface InaccessibleChatNoticeProps {
  provider: ModelProvider;
  isRechecking?: boolean;
  onRecheck: () => void;
  onNewChat: () => void;
  lang?: Language;
}

export const InaccessibleChatNotice: React.FC<InaccessibleChatNoticeProps> = ({
  provider,
  isRechecking = false,
  onRecheck,
  onNewChat,
  lang = 'en'
}) => {
  const t = translations[lang];
  const isFa = lang === 'fa';
  const providerName = getProviderDisplayName(provider);
  const reasons = t.chatInaccessibleReasons(providerName);

  return (
    <div
      className="mg-inputbar-enter"
      style={{
        padding: '0 24px 16px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        background: 'transparent'
      }}
    >
      <div
        dir={isFa ? 'rtl' : 'ltr'}
        style={{
          width: '100%',
          maxWidth: 'var(--chat-max-width, 780px)',
          background: 'var(--bg-surface)',
          border: '1px solid rgba(245, 158, 11, 0.35)',
          borderRadius: 18,
          padding: '14px 16px',
          boxShadow: 'var(--shadow-input)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0, flex: 1 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 9,
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(245, 158, 11, 0.14)',
                color: 'var(--warn-text)'
              }}
            >
              <AlertTriangle size={16} />
            </div>

            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-main)' }}>
                {t.chatInaccessibleTitle(providerName)}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.6 }}>
                {t.chatInaccessibleSubtitle}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <button
              type="button"
              onClick={onRecheck}
              disabled={isRechecking}
              className="hover-bright"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-main)',
                padding: '6px 12px',
                borderRadius: 8,
                fontSize: 11.5,
                fontWeight: 600,
                cursor: isRechecking ? 'wait' : 'pointer',
                opacity: isRechecking ? 0.7 : 1
              }}
            >
              <RefreshCw
                size={12}
                style={isRechecking ? { animation: 'magnumSpin 0.9s linear infinite' } : undefined}
              />
              <span>{t.chatInaccessibleRecheckBtn}</span>
            </button>

            <button
              type="button"
              onClick={onNewChat}
              className="mg-btn-primary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: 'var(--accent-green)',
                border: 'none',
                color: 'var(--on-accent)',
                padding: '6px 14px',
                borderRadius: 8,
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <Plus size={13} />
              <span>{t.chatInaccessibleNewChatBtn}</span>
            </button>
          </div>
        </div>

        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 10,
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 5
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)' }}>
            {t.chatInaccessibleReasonsTitle}
          </div>
          <ul
            style={{
              margin: 0,
              paddingInlineStart: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 3,
              fontSize: 11.5,
              color: 'var(--text-dim)',
              lineHeight: 1.7
            }}
          >
            {reasons.map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
