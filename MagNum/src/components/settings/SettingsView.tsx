import React, { useEffect, useState } from 'react';
import { AppSettings } from '../../types';
import { REQUIRED_DOMAINS } from '../../utils/appSettings';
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
import { Tooltip } from '../shared/Tooltip';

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
  initialCategory?: 'browser' | 'general' | 'appearance' | 'models' | 'agents' | 'codeIntelligence';
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  ignoredPatterns: string[];
  onUpdateIgnored: (list: string[]) => void;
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
  diagnosticResult,
  initialCategory,
  settings,
  onUpdateSettings,
  ignoredPatterns,
  onUpdateIgnored
}) => {
  const [activeCategory, setActiveCategory] = useState<'browser' | 'general' | 'appearance' | 'models' | 'agents' | 'codeIntelligence'>('browser');
  const [searchQuery, setSearchQuery] = useState('');
  const [showDomains, setShowDomains] = useState(false);
  const [newAllow, setNewAllow] = useState('');
  const [newDeny, setNewDeny] = useState('');
  const [newIgnore, setNewIgnore] = useState('');

  useEffect(() => { if (initialCategory) setActiveCategory(initialCategory); }, [initialCategory]);

  const t = translations[currentLang];
  const isFa = currentLang === 'fa';

  const q = searchQuery.trim().toLowerCase();
  const catKeywords: Record<typeof activeCategory, string> = {
    general: `${t.general} ${t.languageSetting} ${t.startupSection} ${t.showTipsSetting} ${t.startupRestoreSetting} ${t.notificationsSection} ${t.systemNotificationsSetting} ${t.warningNotificationsSetting} ${t.completionSoundSetting} language startup tips restoration notifications warning sound`,
    appearance: `${t.appearance} ${t.themeSetting} ${t.agentConversationsSection} ${t.toolDensitySetting} ${t.chatWidthSetting} ${t.codeWordWrapSetting} ${t.colorsSection} ${t.reduceTransparencySetting} ${t.typographySection} ${t.uiZoomSetting} ${t.editorFontSize} theme dark light tool density chat width word wrap transparency zoom font size`,
    agents: `${t.agents} ${t.submitCtrlEnterSetting} ${t.newMessagesSetting} ${t.openWebLinks} ${t.autoAcceptWebSearchSetting} ${t.readAccessSetting} ${t.fileDeletionProtectionSetting} ${t.externalFileProtectionSetting} ${t.commandAllowlistSetting} ${t.commandDenylistSetting} ${t.autoPatchSetting} ${t.autoRunSetting} ctrl enter queue interrupt web search auto accept patch command run read access deletion external allowlist denylist`,
    browser: `${t.browserNetwork} ${t.browserProtection} ${t.openLocalLinks} ${t.httpMode} ${t.proxyUrlSetting} ${t.requiredDomainsSetting} ${t.runDiagnostic} context7 searxng ${t.context7KeySetting} ${t.searxngUrlSetting} browser protection localhost http proxy domains diagnostic network`,
    codeIntelligence: `${t.codeIntelligence} ${t.indexGrepSetting} ${t.respectGitignoreSetting} ${t.ignoredPatternsSetting} code intelligence index grep gitignore ignore filter`,
    models: `${t.models} models provider deepthink thinking`
  };
  const showCat = (cat: typeof activeCategory, _ignored?: string) =>
    q ? catKeywords[cat].toLowerCase().includes(q) : activeCategory === cat;
  const anyCatMatch = !q || Object.values(catKeywords).some(k => k.toLowerCase().includes(q));

  const renderTagList = (list: string[], value: string, setValue: (v: string) => void, onUpdate: (l: string[]) => void) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', gap: '6px' }}>
        <input
          type="text"
          dir="auto"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && value.trim() && !list.includes(value.trim())) { onUpdate([...list, value.trim()]); setValue(''); } }}
          placeholder={t.addPatternPlaceholder}
          className="mg-search-box"
          style={{ flex: 1, background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', padding: '6px 10px', borderRadius: '7px', color: 'var(--text-main)', fontSize: '12px', outline: 'none' }}
        />
        <button
          type="button"
          onClick={() => { if (value.trim() && !list.includes(value.trim())) { onUpdate([...list, value.trim()]); setValue(''); } }}
          className="mg-btn-primary"
          style={{ background: 'var(--accent-green)', border: 'none', color: 'var(--on-accent)', padding: '0 14px', borderRadius: '7px', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}
        >
          {t.addBtn}
        </button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {list.map(p => (
          <div key={p} className="mg-chip-in" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', padding: '4px 8px', borderRadius: '7px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>{p}</span>
            <Tooltip content={t.removeBtn} position="top"><button type="button" onClick={() => onUpdate(list.filter(i => i !== p))} className="mg-icon-btn" style={{ color: 'var(--diff-del-text)', padding: 1 }}>×</button></Tooltip>
          </div>
        ))}
      </div>
    </div>
  );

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
            onClick={() => setActiveCategory('codeIntelligence')}
            className="mg-settings-nav hover-bright"
            data-active={activeCategory === 'codeIntelligence' ? 'true' : 'false'}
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
          <Tooltip content={t.nethersTitle} position="top">
          <div
            className="hover-bright"
            onClick={() => {
              import('@tauri-apps/plugin-opener')
                .then(m => m.openUrl('https://nethersgames.com'))
                .catch(() => window.open('https://nethersgames.com', '_blank'));
            }}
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
          </Tooltip>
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
        {q && !anyCatMatch && (
          <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>{t.noSettingsFound}</div>
        )}

        {(showCat('browser', 'browser protection localhost http proxy domains diagnostic network')) && (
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
                  on={settings.browserProtection}
                  onChange={(v) => onUpdateSettings({ browserProtection: v })}
                  label={t.browserProtection}
                />
              </div>

              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.openLocalLinks}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.openLocalLinksDesc}</div>
                </div>
                <MotionToggle
                  on={settings.openLocalLinks}
                  onChange={(v) => onUpdateSettings({ openLocalLinks: v })}
                  label={t.openLocalLinks}
                />
              </div>

              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.openWebLinks}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.openWebLinksDesc}</div>
                </div>
                <MotionToggle
                  on={settings.webSearchTool}
                  onChange={(v) => onUpdateSettings({ webSearchTool: v })}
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
                    value={settings.httpMode}
                    options={['HTTP/2', 'HTTP/1.1'] as const}
                    onChange={(v) => onUpdateSettings({ httpMode: v })}
                    labels={{ 'HTTP/2': 'HTTP/2', 'HTTP/1.1': 'HTTP/1.1' }}
                    minWidth={150}
                  />
                </div>

                <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', gap: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.proxyUrlSetting}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.proxyUrlDesc}</div>
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.proxyUrl}
                    onChange={(e) => onUpdateSettings({ proxyUrl: e.target.value })}
                    placeholder={t.proxyUrlPlaceholder}
                    className="mg-search-box"
                    style={{ width: 260, background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', padding: '6px 10px', borderRadius: '7px', color: 'var(--text-main)', fontSize: '12px', outline: 'none' }}
                  />
                </div>

                <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', gap: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.context7KeySetting}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.context7KeyDesc}</div>
                  </div>
                  <input
                    type="password"
                    dir="ltr"
                    value={settings.context7ApiKey}
                    onChange={(e) => onUpdateSettings({ context7ApiKey: e.target.value })}
                    placeholder="ctx7sk-..."
                    className="mg-search-box"
                    style={{ width: 240, background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', padding: '6px 10px', borderRadius: '7px', color: 'var(--text-main)', fontSize: '12px', outline: 'none' }}
                  />
                </div>
                <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', gap: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.searxngUrlSetting}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.searxngUrlDesc}</div>
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.searxngUrl}
                    onChange={(e) => onUpdateSettings({ searxngUrl: e.target.value })}
                    placeholder="https://searx.example.com"
                    className="mg-search-box"
                    style={{ width: 240, background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', padding: '6px 10px', borderRadius: '7px', color: 'var(--text-main)', fontSize: '12px', outline: 'none' }}
                  />
                </div>
                <div style={{ padding: '16px', borderTop: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.requiredDomainsSetting}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.requiredDomainsDesc}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        onClick={() => { navigator.clipboard.writeText(REQUIRED_DOMAINS.join('\n')).catch(() => {}); }}
                        className="mg-btn-primary"
                        style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid var(--border-subtle)', color: 'var(--text-main)', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        {t.copyDomainsBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDomains(v => !v)}
                        className="mg-btn-primary"
                        style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid var(--border-subtle)', color: 'var(--text-main)', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        {t.showDomainsBtn}
                      </button>
                    </div>
                  </div>
                  {showDomains && (
                    <div className="code-font selectable-text" style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {REQUIRED_DOMAINS.map(d => (
                        <span key={d} style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', padding: '3px 8px', borderRadius: 6, fontSize: 11, color: 'var(--text-muted)' }}>{d}</span>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)' }}>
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

        {showCat('general', 'language startup tips restoration notifications warning sound') && (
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

            <div style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 600 }}>{t.startupSection}</div>
            <div className="mg-settings-panel-box">
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ maxWidth: '480px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.showTipsSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.showTipsDesc}</div>
                </div>
                <MotionToggle on={settings.showTips} onChange={(v) => onUpdateSettings({ showTips: v })} label={t.showTipsSetting} />
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ maxWidth: '480px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.startupRestoreSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.startupRestoreDesc}</div>
                </div>
                <MotionSegmented<'default' | 'clean'>
                  compact
                  value={settings.startupRestore}
                  options={['default', 'clean'] as const}
                  onChange={(v) => onUpdateSettings({ startupRestore: v })}
                  labels={{ default: t.startupDefault, clean: t.startupClean }}
                  minWidth={190}
                />
              </div>
            </div>

            <div style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 600 }}>{t.notificationsSection}</div>
            <div className="mg-settings-panel-box">
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ maxWidth: '480px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.systemNotificationsSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.systemNotificationsDesc}</div>
                </div>
                <MotionToggle on={settings.systemNotifications} onChange={(v) => onUpdateSettings({ systemNotifications: v })} label={t.systemNotificationsSetting} />
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ maxWidth: '480px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.warningNotificationsSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.warningNotificationsDesc}</div>
                </div>
                <MotionToggle on={settings.warningNotifications} onChange={(v) => onUpdateSettings({ warningNotifications: v })} label={t.warningNotificationsSetting} />
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ maxWidth: '480px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.completionSoundSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.completionSoundDesc}</div>
                </div>
                <MotionToggle on={settings.completionSound} onChange={(v) => onUpdateSettings({ completionSound: v })} label={t.completionSoundSetting} />
              </div>
            </div>
          </div>
        )}

        {showCat('agents', 'ctrl enter queue interrupt web search auto accept patch command run read access deletion external allowlist denylist') && (
          <div key="agents" className="mg-tab-pane" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700 }}>{t.agents}</h2>
            <div className="mg-settings-panel-box">
              <div style={{ padding: '16px', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>{t.agentsDesc}</div>
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.submitCtrlEnterSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.submitCtrlEnterDesc}</div>
                </div>
                <MotionToggle on={settings.submitWithCtrlEnter} onChange={(v) => onUpdateSettings({ submitWithCtrlEnter: v })} label={t.submitCtrlEnterSetting} />
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.newMessagesSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.newMessagesDesc}</div>
                </div>
                <MotionSegmented<'queue' | 'interrupt'>
                  compact
                  value={settings.newMessageBehavior}
                  options={['queue', 'interrupt'] as const}
                  onChange={(v) => onUpdateSettings({ newMessageBehavior: v })}
                  labels={{ queue: t.queueLabel, interrupt: t.interruptLabel }}
                  minWidth={180}
                />
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.openWebLinks}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.openWebLinksDesc}</div>
                </div>
                <MotionToggle on={settings.webSearchTool} onChange={(v) => onUpdateSettings({ webSearchTool: v })} label={t.openWebLinks} />
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.autoAcceptWebSearchSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.autoAcceptWebSearchDesc}</div>
                </div>
                <MotionToggle on={settings.autoAcceptWebSearch} onChange={(v) => onUpdateSettings({ autoAcceptWebSearch: v })} label={t.autoAcceptWebSearchSetting} />
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.readAccessSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.readAccessDesc}</div>
                </div>
                <MotionSegmented<'workspace' | 'system'>
                  compact
                  value={settings.readAccess}
                  options={['workspace', 'system'] as const}
                  onChange={(v) => onUpdateSettings({ readAccess: v })}
                  labels={{ workspace: t.workspaceOnlyLabel, system: t.systemAccessLabel }}
                  minWidth={180}
                />
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.fileDeletionProtectionSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.fileDeletionProtectionDesc}</div>
                </div>
                <MotionToggle on={settings.fileDeletionProtection} onChange={(v) => onUpdateSettings({ fileDeletionProtection: v })} label={t.fileDeletionProtectionSetting} />
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.externalFileProtectionSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.externalFileProtectionDesc}</div>
                </div>
                <MotionToggle on={settings.externalFileProtection} onChange={(v) => onUpdateSettings({ externalFileProtection: v })} label={t.externalFileProtectionSetting} />
              </div>
              <div style={{ padding: '16px', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: 2 }}>{t.commandAllowlistSetting}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginBottom: 10 }}>{t.commandAllowlistDesc}</div>
                {renderTagList(settings.commandAllowlist, newAllow, setNewAllow, (l) => onUpdateSettings({ commandAllowlist: l }))}
              </div>
              <div style={{ padding: '16px' }}>
                <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: 2 }}>{t.commandDenylistSetting}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginBottom: 10 }}>{t.commandDenylistDesc}</div>
                {renderTagList(settings.commandDenylist, newDeny, setNewDeny, (l) => onUpdateSettings({ commandDenylist: l }))}
              </div>
            </div>
            <div className="mg-settings-panel-box">
              <div style={{ padding: '16px', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>{t.agentsScopeNote}</div>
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

        {showCat('appearance', 'theme dark light tool density chat width word wrap transparency zoom font size') && (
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

            <div style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 600 }}>{t.agentConversationsSection}</div>
            <div className="mg-settings-panel-box">
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ maxWidth: '420px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.toolDensitySetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.toolDensityDesc}</div>
                </div>
                <MotionSegmented<'compact' | 'detailed'>
                  compact
                  value={settings.toolDensity}
                  options={['compact', 'detailed'] as const}
                  onChange={(v) => onUpdateSettings({ toolDensity: v })}
                  labels={{ compact: t.compactLabel, detailed: t.detailedLabel }}
                  minWidth={170}
                />
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ maxWidth: '420px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.chatWidthSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.chatWidthDesc}</div>
                </div>
                <MotionSegmented<'narrow' | 'default' | 'wide'>
                  compact
                  value={settings.chatWidth}
                  options={['narrow', 'default', 'wide'] as const}
                  onChange={(v) => onUpdateSettings({ chatWidth: v })}
                  labels={{ narrow: t.narrowLabel, default: isFa ? 'پیش‌فرض' : 'Default', wide: t.wideLabel }}
                  minWidth={230}
                />
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ maxWidth: '420px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.codeWordWrapSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.codeWordWrapDesc}</div>
                </div>
                <MotionToggle on={settings.codeWordWrap} onChange={(v) => onUpdateSettings({ codeWordWrap: v })} label={t.codeWordWrapSetting} />
              </div>
            </div>

            <div style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 600 }}>{t.colorsSection}</div>
            <div className="mg-settings-panel-box">
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ maxWidth: '420px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.reduceTransparencySetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.reduceTransparencyDesc}</div>
                </div>
                <MotionToggle on={settings.reduceTransparency} onChange={(v) => onUpdateSettings({ reduceTransparency: v })} label={t.reduceTransparencySetting} />
              </div>
            </div>

            <div style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 600 }}>{t.typographySection}</div>
            <div className="mg-settings-panel-box">
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ maxWidth: '420px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.uiZoomSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.uiZoomDesc}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button type="button" className="mg-icon-btn" style={{ color: 'var(--text-main)', padding: 2 }} onClick={() => onUpdateSettings({ uiZoom: Math.max(80, (settings.uiZoom || 100) - 5) })}>−</button>
                  <span style={{ fontSize: 12, fontWeight: 700, minWidth: 42, textAlign: 'center' }}>{settings.uiZoom}%</span>
                  <button type="button" className="mg-icon-btn" style={{ color: 'var(--text-main)', padding: 2 }} onClick={() => onUpdateSettings({ uiZoom: Math.min(125, (settings.uiZoom || 100) + 5) })}>+</button>
                </div>
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ maxWidth: '420px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.editorFontSize}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.codeFontSizeDesc}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button type="button" className="mg-icon-btn" style={{ color: 'var(--text-main)', padding: 2 }} onClick={() => onUpdateSettings({ codeFontSize: Math.max(10, (settings.codeFontSize || 12) - 1) })}>−</button>
                  <span style={{ fontSize: 12, fontWeight: 700, minWidth: 32, textAlign: 'center' }}>{settings.codeFontSize}px</span>
                  <button type="button" className="mg-icon-btn" style={{ color: 'var(--text-main)', padding: 2 }} onClick={() => onUpdateSettings({ codeFontSize: Math.min(20, (settings.codeFontSize || 12) + 1) })}>+</button>
                </div>
              </div>
              <div style={{ padding: '12px 16px' }}>
                <div className="code-font selectable-text" style={{ fontSize: settings.codeFontSize, whiteSpace: settings.codeWordWrap ? 'pre-wrap' : 'pre', overflowX: 'auto', color: 'var(--diff-add-text)', background: 'var(--diff-add)', padding: '6px 8px', borderRadius: 6 }}>+ const preview = "MagNum code preview";</div>
              </div>
            </div>
          </div>
        )}

        {showCat('codeIntelligence', 'code intelligence index grep gitignore ignore filter') && (
          <div key="codeIntelligence" className="mg-tab-pane" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700 }}>{t.codeIntelligence}</h2>
            <div style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 600 }}>{t.codebaseSection}</div>
            <div className="mg-settings-panel-box">
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ maxWidth: '420px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.indexGrepSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.indexGrepDesc}</div>
                </div>
                <MotionToggle on={settings.indexForInstantGrep} onChange={(v) => onUpdateSettings({ indexForInstantGrep: v })} label={t.indexGrepSetting} />
              </div>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 600 }}>{t.ignoreFilesSection}</div>
            <div className="mg-settings-panel-box">
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ maxWidth: '420px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.respectGitignoreSetting}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>{t.respectGitignoreDesc}</div>
                </div>
                <MotionToggle on={settings.respectGitignore} onChange={(v) => onUpdateSettings({ respectGitignore: v })} label={t.respectGitignoreSetting} />
              </div>
              <div style={{ padding: '16px' }}>
                <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: 2 }}>{t.ignoredPatternsSetting}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginBottom: 10 }}>{t.ignoredPatternsDesc}</div>
                {renderTagList(ignoredPatterns, newIgnore, setNewIgnore, onUpdateIgnored)}
              </div>
            </div>
          </div>
        )}

        {showCat('models', 'models provider deepthink thinking') && (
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
