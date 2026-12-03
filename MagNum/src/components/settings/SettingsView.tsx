import React, { useState } from 'react';
import { 
  ArrowLeft, 
  ArrowRight,
  Search, 
  Settings as GeneralIcon, 
  Palette, 
  Cpu, 
  Globe, 
  Code, 
  BookOpen, 
  ExternalLink,
  Bot
} from 'lucide-react';
import { Language, translations } from '../../i18n/translations';
import { alertDialog } from '../modals/AppDialog';
import { NethersLogo } from '../shared/NethersLogo';
import { ModelsSettings } from './ModelsSettings';
import { ProviderId } from '../shared/ProviderLogo';
import { MotionToggle, MotionSegmented, MotionCheckMark } from '../shared/MotionControls';

interface SettingsViewProps {
  defaultProvider: ProviderId;
  onDefaultProviderChange: (p: ProviderId) => void;
  geminiThinking?: 'low' | 'medium' | 'high';
  onGeminiThinkingChange?: (level: 'low' | 'medium' | 'high') => void;
  chatgptThink?: boolean;
  onChatgptThinkChange?: (enabled: boolean) => void;
  zaiThinking?: 'low' | 'high' | 'max';
  onZaiThinkingChange?: (level: 'low' | 'high' | 'max') => void;
  currentLang: Language;
  onLanguageChange: (lang: Language) => void;
  currentTheme: 'dark' | 'light';
  onThemeChange: (theme: 'dark' | 'light') => void;
  isDeepThink: boolean;
  onDeepThinkChange: (enabled: boolean) => void;
  autoApplyPatch: boolean;
  onToggleAutoPatch: () => void;
  requireCommandApproval: boolean;
  onToggleCommandApproval: () => void;
  onClose: () => void;
  onRunDiagnostic: () => void;
  diagnosticResult?: any;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  defaultProvider,
  onDefaultProviderChange,
  geminiThinking,
  onGeminiThinkingChange,
  chatgptThink = true,
  onChatgptThinkChange,
  zaiThinking,
  onZaiThinkingChange,
  currentLang,
  onLanguageChange,
  currentTheme,
  onThemeChange,
  isDeepThink,
  onDeepThinkChange,
  autoApplyPatch,
  onToggleAutoPatch,
  requireCommandApproval,
  onToggleCommandApproval,
  onClose,
  onRunDiagnostic,
  diagnosticResult
}) => {
  const [activeCategory, setActiveCategory] = useState<'browser' | 'general' | 'appearance' | 'models' | 'agents'>('browser');
  const [searchQuery, setSearchQuery] = useState('');
  
  const [browserProtection, setBrowserProtection] = useState(false);
  const [openLocalhost, setOpenLocalhost] = useState(true);
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [httpMode, setHttpMode] = useState<'HTTP/2' | 'HTTP/1.1'>('HTTP/2');

  const t = translations[currentLang];
  const isFa = currentLang === 'fa';

  return (
    <div
      dir={isFa ? 'rtl' : 'ltr'}
      style={{
        display: 'flex',
        height: '100%',
        width: '100%',
        background: 'var(--bg-primary)',
        color: 'var(--text-main)',
        overflow: 'hidden'
      }}
    >
      <aside style={{
        width: '260px',
        minWidth: '260px',
        borderInlineEnd: '1px solid var(--border-subtle)',
        background: 'var(--bg-topbar)',
        display: 'flex',
        flexDirection: 'column',
        padding: '12px 10px',
        gap: '12px'
      }}>
        <button
          onClick={onClose}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--text-main)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '6px 8px',
            borderRadius: '6px'
          }}
          className="hover-bright"
        >
          {isFa ? <ArrowRight size={14} /> : <ArrowLeft size={14} />}
          <span>{t.back}</span>
        </button>

        <div className="mg-search-box" style={{
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '8px',
          padding: '6px 10px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}>
          <Search size={13} color="var(--text-dim)" />
          <input 
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchSettings}
            style={{
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--text-main)',
              fontSize: '12px',
              width: '100%'
            }}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, overflowY: 'auto' }}>
          <div 
            onClick={() => setActiveCategory('general')}
            className="mg-settings-nav hover-bright"
            data-active={activeCategory === 'general' ? 'true' : 'false'}
          >
            <GeneralIcon size={14} />
            <span>{t.general}</span>
          </div>

          <div 
            onClick={() => setActiveCategory('appearance')}
            className="mg-settings-nav hover-bright"
            data-active={activeCategory === 'appearance' ? 'true' : 'false'}
          >
            <Palette size={14} />
            <span>{t.appearance}</span>
          </div>

          <div 
            onClick={() => setActiveCategory('models')}
            className="mg-settings-nav hover-bright"
            data-active={activeCategory === 'models' ? 'true' : 'false'}
          >
            <Cpu size={14} />
            <span>{t.models}</span>
          </div>

          <div
            onClick={() => setActiveCategory('agents')}
            className="mg-settings-nav hover-bright"
            data-active={activeCategory === 'agents' ? 'true' : 'false'}
          >
            <Bot size={14} />
            <span>{t.agents}</span>
          </div>

          <div 
            onClick={() => setActiveCategory('browser')}
            className="mg-settings-nav hover-bright"
            data-active={activeCategory === 'browser' ? 'true' : 'false'}
          >
            <Globe size={14} />
            <span>{t.browserNetwork}</span>
          </div>

          <div 
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '8px 10px',
              borderRadius: '6px',
              color: 'var(--text-dim)',
              fontSize: '12px'
            }}
          >
            <Code size={14} />
            <span>{t.codeIntelligence}</span>
          </div>

          <div 
            onClick={() => alertDialog({ title: t.docs, message: t.docsInfo })}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 10px',
              borderRadius: '6px',
              color: 'var(--text-dim)',
              fontSize: '12px',
              cursor: 'pointer'
            }}
            className="hover-bright"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <BookOpen size={14} />
              <span>{t.docs}</span>
            </div>
            <ExternalLink size={11} />
          </div>
        </div>

        <div style={{ paddingTop: '10px', borderTop: '1px solid var(--border-subtle)' }}>
          <div
            className="hover-bright"
            onClick={() => {
              import('@tauri-apps/plugin-opener')
                .then(m => m.openUrl('https://nethersgames.com'))
                .catch(() => window.open('https://nethersgames.com', '_blank'));
            }}
            title={t.nethersTitle}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              cursor: 'pointer',
              padding: '2px 4px',
              borderRadius: 8
            }}
          >
            <div style={{
              width: 24,
              height: 24,
              borderRadius: '50%',
              flexShrink: 0,
              background: 'var(--accent-green-dim)',
              color: 'var(--accent-green)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <NethersLogo size={14} />
            </div>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent-green)' }}>
              NethersGames
            </span>
          </div>
        </div>
      </aside>

      <main style={{
        flex: 1,
        overflowY: 'auto',
        padding: '30px 48px',
        display: 'flex',
        flexDirection: 'column',
        gap: '24px',
        maxWidth: '850px'
      }}>
        {activeCategory === 'browser' && (
          <div key="browser" className="mg-tab-pane" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700 }}>{t.browserNetwork}</h2>

            {diagnosticResult && (
              <div
                dir={isFa ? 'rtl' : 'ltr'}
                className="mg-card-in"
                style={{ padding: '10px 14px', borderRadius: 8, border: `1px solid ${diagnosticResult.ok ? 'rgba(16,185,129,0.4)' : 'rgba(239,68,68,0.4)'}`, background: diagnosticResult.ok ? 'var(--accent-green-dim)' : 'var(--diff-del)', color: diagnosticResult.ok ? 'var(--diff-add-text)' : 'var(--diff-del-text)', fontSize: 12, lineHeight: 1.7 }}
              >
                {diagnosticResult.message}
              </div>
            )}

            <div className="mg-settings-panel-box">
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.browserAutomation}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.browserAutomationDesc}</div>
                </div>
                <div style={{ background: 'rgba(255,255,255,0.06)', padding: '4px 10px', borderRadius: '6px', fontSize: '12px', border: '1px solid var(--border-subtle)' }}>
                  {t.browserModeLabel}
                </div>
              </div>

              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.browserProtection}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.browserProtectionDesc}</div>
                </div>
                <MotionToggle
                  on={browserProtection}
                  onChange={setBrowserProtection}
                  label={t.browserProtection}
                />
              </div>

              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.openLocalLinks}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.openLocalLinksDesc}</div>
                </div>
                <MotionToggle
                  on={openLocalhost}
                  onChange={setOpenLocalhost}
                  label={t.openLocalLinks}
                />
              </div>

              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.openWebLinks}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.openWebLinksDesc}</div>
                </div>
                <MotionToggle
                  on={webSearchEnabled}
                  onChange={setWebSearchEnabled}
                  label={t.openWebLinks}
                />
              </div>
            </div>

            <div style={{ marginTop: '8px' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 600, marginBottom: '8px' }}>{t.network}</div>
              
              <div className="mg-settings-panel-box">
                <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.httpMode}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.httpModeDesc}</div>
                  </div>
                  <MotionSegmented<'HTTP/2' | 'HTTP/1.1'>
                    compact
                    value={httpMode}
                    options={['HTTP/2', 'HTTP/1.1'] as const}
                    onChange={setHttpMode}
                    labels={{ 'HTTP/2': 'HTTP/2', 'HTTP/1.1': 'HTTP/1.1' }}
                    minWidth={150}
                  />
                </div>

                <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.runDiagnostic}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.diagnosticDesc}</div>
                  </div>
                  <button
                    onClick={onRunDiagnostic}
                    style={{
                      background: 'rgba(255,255,255,0.08)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-main)',
                      padding: '6px 14px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                    className="mg-btn-primary"
                  >
                    {t.runDiagnosticBtn}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeCategory === 'general' && (
          <div key="general" className="mg-tab-pane" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700 }}>{t.general}</h2>

            <div className="mg-settings-panel-box">
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ maxWidth: '480px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.languageSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '4px', lineHeight: '1.5' }}>
                    {t.languageSettingDesc}
                  </div>
                </div>
                <MotionSegmented<Language>
                  value={currentLang}
                  options={['en', 'fa'] as const}
                  onChange={onLanguageChange}
                  labels={{ en: 'English', fa: 'فارسی' }}
                  minWidth={160}
                />
              </div>
            </div>
          </div>
        )}

        {activeCategory === 'agents' && (
          <div key="agents" className="mg-tab-pane" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700 }}>{t.agents}</h2>
            <div className="mg-settings-panel-box">
              <div style={{ padding: '16px', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>{t.agentsDesc}</div>
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.autoPatchSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.autoPatchDesc}</div>
                </div>
                <MotionToggle
                  on={autoApplyPatch}
                  onChange={onToggleAutoPatch}
                  label={t.autoPatchSetting}
                />
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.autoRunSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.autoRunDesc}</div>
                </div>
                <MotionToggle
                  on={!requireCommandApproval}
                  onChange={onToggleCommandApproval}
                  label={t.autoRunSetting}
                />
              </div>
              <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-subtle)', fontSize: '11.5px', color: 'var(--text-dim)', lineHeight: 1.7 }}>
                {t.agentsScopeNote}
              </div>
            </div>
          </div>
        )}

        {activeCategory === 'appearance' && (
          <div key="appearance" className="mg-tab-pane" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700 }}>{t.appearance}</h2>
            <div className="mg-settings-panel-box" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.themeSetting}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.themeSettingDesc}</div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px' }}>
                <div
                  onClick={() => onThemeChange('dark')}
                  className={`mg-card ${currentTheme === 'dark' ? 'is-selected' : ''}`}
                  style={{ padding: '12px', background: '#0a0b0e', cursor: 'pointer' }}
                >
                  {currentTheme === 'dark' && <span className="mg-burst" />}
                  {currentTheme === 'dark' && <span className="mg-shine-clip"><span className="mg-shine" /></span>}
                  <div style={{ height: '56px', background: '#14171d', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.08)', borderLeft: '3px solid #10b981', marginBottom: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 10px', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
                      <span style={{ width: '60%', height: '8px', borderRadius: '4px', background: 'rgba(255,255,255,0.12)' }} />
                      <span style={{ width: '20%', height: '8px', borderRadius: '4px', background: 'rgba(16,185,129,0.5)' }} />
                    </div>
                    {currentTheme === 'dark' && <span style={{ color: 'var(--accent-green)', display: 'inline-flex' }}><MotionCheckMark size={14} /></span>}
                  </div>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#f3f4f6' }}>{t.themeDarkTitle}</div>
                  <div style={{ fontSize: '10.5px', color: '#9ca3af', marginTop: '2px' }}>{t.themeDarkDesc}</div>
                </div>
                <div
                  onClick={() => onThemeChange('light')}
                  className={`mg-card ${currentTheme === 'light' ? 'is-selected' : ''}`}
                  style={{ padding: '12px', background: '#ffffff', cursor: 'pointer' }}
                >
                  {currentTheme === 'light' && <span className="mg-burst" />}
                  {currentTheme === 'light' && <span className="mg-shine-clip"><span className="mg-shine" /></span>}
                  <div style={{ height: '56px', background: '#f1f5f3', borderRadius: '6px', border: '1px solid rgba(15,23,20,0.1)', borderLeft: '3px solid #059669', marginBottom: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 10px', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
                      <span style={{ width: '60%', height: '8px', borderRadius: '4px', background: 'rgba(15,23,20,0.12)' }} />
                      <span style={{ width: '20%', height: '8px', borderRadius: '4px', background: 'rgba(5,150,105,0.45)' }} />
                    </div>
                    {currentTheme === 'light' && <span style={{ color: 'var(--accent-green)', display: 'inline-flex' }}><MotionCheckMark size={14} /></span>}
                  </div>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#111827' }}>{t.themeLightTitle}</div>
                  <div style={{ fontSize: '10.5px', color: '#4b5563', marginTop: '2px' }}>{t.themeLightDesc}</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeCategory === 'models' && (
          <div key="models" className="mg-tab-pane">
            <ModelsSettings
              lang={currentLang}
              defaultProvider={defaultProvider}
              onDefaultProviderChange={onDefaultProviderChange}
              deepThink={isDeepThink}
              onDeepThinkChange={onDeepThinkChange}
              geminiThinking={geminiThinking || 'medium'}
              onGeminiThinkingChange={(lv) => onGeminiThinkingChange && onGeminiThinkingChange(lv)}
              chatgptThink={chatgptThink !== false}
              onChatgptThinkChange={(en) => onChatgptThinkChange && onChatgptThinkChange(en)}
              zaiThinking={zaiThinking || 'high'
              }
              onZaiThinkingChange={(lv) => onZaiThinkingChange && onZaiThinkingChange(lv)}
            />
          </div>
        )}
      </main>
    </div>
  );
};
