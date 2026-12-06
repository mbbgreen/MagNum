import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { ModelProvider, RightPanelTab, AppSettings, QueuedPrompt } from './types';
import { ChatGptMemoryModalHost, maybeShowChatGptMemoryNotice } from './components/modals/ChatGptMemoryModal';
import { Language, translations } from './i18n/translations';
import { useMagNumSocket, AgentRunNotice } from './hooks/useMagNumSocket';
import { loadAppSettings, saveAppSettings, applyAppearanceVars, playNotificationSound, notifyAttention } from './utils/appSettings';
import { useAnimatedMount } from './hooks/useAnimatedMount';
import { TopMenuBar } from './components/layout/TopMenuBar';
import { confirmDialog, AppDialogHost } from './components/modals/AppDialog';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { EmptyState } from './components/chat/EmptyState';
import { MessageList } from './components/chat/MessageList';
import { ChatInputBar } from './components/chat/ChatInputBar';
import { InaccessibleChatNotice } from './components/chat/InaccessibleChatNotice';
import { InspectorDrawer } from './components/inspector/InspectorDrawer';
import { stripSkillPrefix } from './utils/skills';
import { FilterModal } from './components/modals/FilterModal';
import { SettingsView } from './components/settings/SettingsView';
import { UpdateGate } from './components/update/UpdateGate';
import { ImageViewerHost } from './components/shared/ImageViewer';
import { FolderPickerModal } from './components/shared/FolderPickerModal';
import { LinkPreviewHost } from './components/shared/LinkPreview';
import { ContextMenuHost, selectAllChatMessages } from './components/modals/ContextMenuHost';
import { FileResolverContext, LinkOpenerContext, buildFileResolver } from './utils/markdown';
import { embeddedBrowser } from './utils/embeddedBrowser';

import './App.css';

export default function App() {
  type PanelKey = Exclude<RightPanelTab, null>;

  const [rightPanelTab, setRightPanelTab] = useState<RightPanelTab>(null);
  const [openTabs, setOpenTabs] = useState<PanelKey[]>([]);
  const openTabsRef = useRef<PanelKey[]>([]);
  useEffect(() => { openTabsRef.current = openTabs; }, [openTabs]);

  const openRightTab = useCallback((tb: PanelKey) => {
    setOpenTabs(prev => (prev.includes(tb) ? prev : [...prev, tb]));
    setRightPanelTab(tb);
  }, []);

  const closeRightTab = useCallback((tb: PanelKey) => {
    const next = openTabsRef.current.filter(x => x !== tb);
    openTabsRef.current = next;
    setOpenTabs(next);
    setRightPanelTab(cur => (cur === tb ? (next[next.length - 1] ?? null) : cur));
  }, []);

  const toggleRightPanel = useCallback(() => {
    if (rightPanelTab !== null) {
      setRightPanelTab(null);
    } else {
      const target = openTabsRef.current[openTabsRef.current.length - 1] || 'browser';
      openRightTab(target);
    }
  }, [rightPanelTab, openRightTab]);

  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const settingsMount = useAnimatedMount(isSettingsOpen, 220);

  const [settingsCategory, setSettingsCategory] = useState<'browser' | 'general' | 'appearance' | 'models' | 'agents' | 'codeIntelligence'>('browser');
  const [appSettings, setAppSettings] = useState<AppSettings>(() => loadAppSettings());
  const appSettingsRef = useRef(appSettings);
  useEffect(() => {
    appSettingsRef.current = appSettings;
    applyAppearanceVars(appSettings);
  }, [appSettings]);

  const [queuedPrompts, setQueuedPrompts] = useState<QueuedPrompt[]>([]);
  const pendingInterruptRef = useRef<QueuedPrompt | null>(null);
  const lastRunEndRef = useRef<'task_finished' | 'task_stopped' | null>(null);

  const handleRunNotice = useCallback((ev: AgentRunNotice) => {
    const s = appSettingsRef.current;
    const tCur = translations[(localStorage.getItem('magnum_lang') as Language) || 'en'];
    if (ev.type === 'task_finished') {
      lastRunEndRef.current = 'task_finished';
      if (s.completionSound) playNotificationSound('done');
      notifyAttention(tCur.notifDoneTitle, tCur.notifDoneBody, s.systemNotifications);
    } else if (ev.type === 'task_stopped') {
      lastRunEndRef.current = 'task_stopped';
    } else if (ev.type === 'approval') {
      if (s.completionSound) playNotificationSound('warn');
      notifyAttention(tCur.notifWarnTitle, tCur.notifApprovalBody, s.systemNotifications);
    } else if (ev.type === 'captcha') {
      if (s.completionSound) playNotificationSound('warn');
      notifyAttention(tCur.notifWarnTitle, tCur.notifCaptchaBody, s.systemNotifications);
    } else if (ev.type === 'error') {
      notifyAttention(tCur.notifErrorTitle, ev.message || '', s.warningNotifications);
    }
  }, []);

  const [autoApplyPatch, setAutoApplyPatch] = useState<boolean>(() => {
    const saved = localStorage.getItem('magnum_autopatch');
    return saved === null ? true : saved === '1';
  });
  useEffect(() => {
    localStorage.setItem('magnum_autopatch', autoApplyPatch ? '1' : '0');
  }, [autoApplyPatch]);

  const [requireCommandApproval, setRequireCommandApproval] = useState<boolean>(() => {
    const saved = localStorage.getItem('magnum_cmdapproval');
    return saved === null ? true : saved === '1';
  });
  useEffect(() => {
    localStorage.setItem('magnum_cmdapproval', requireCommandApproval ? '1' : '0');
  }, [requireCommandApproval]);

  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const [language, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('magnum_lang');
      if (saved === 'fa' || saved === 'en') return saved;
      const langs = Array.isArray(navigator.languages) && navigator.languages.length
        ? navigator.languages
        : [navigator.language || ''];
      if (String(langs[0] || '').toLowerCase().startsWith('fa')) return 'fa';
    } catch {}
    return 'en';
  });
  const t = translations[language];

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    return localStorage.getItem('magnum_theme') === 'light' ? 'light' : 'dark';
  });

  const [ignoredPatterns, setIgnoredPatterns] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('magnum_ignored_list');
      return saved ? JSON.parse(saved) : ['node_modules', '.git', 'dist', 'build', '.next'];
    } catch {
      return ['node_modules', '.git', 'dist', 'build', '.next'];
    }
  });

  const {
    activeWorkspace,
    fileTree,
    selectedFileName,
    selectedFileContent,
    fileMetaMap,
    messages,
    streamingState,
    isRunning,
    agentStatus,
    isDeepThink,
    setIsDeepThink,
    selectedProvider,
    setSelectedProvider,
    defaultProvider,
    setDefaultProvider,
    setDeepThink,
    sessions,
    currentSessionId,
    pendingPatches,
    pendingCommand,
    editDetails,
    terminalLogs,
    patchHistory,
    diagnosticResult,
    providersStatus,
    recentWorkspaces,
    sendAction,
    sendPrompt,
    loadSession,
    openWorkspace,
    hasMoreMessages,
    isLoadingOlder,
    loadOlderMessages,
    requestEditsIds,
    revertedEditIds,
    animateId,
    networkRetry,
    captchaRequired,
    geminiThinking,
    setGeminiThinking,
    chatgptThink,
    setChatgptThink,
    zaiThinking,
    setZaiThinking,
    termLines,
    termCwd,
    sendTerminalInput,
    sendTerminalInterrupt,
    sendTerminalRestart,
    folderPickerOpen,
    setFolderPickerOpen,
    folderPickerNotice,
    setFolderPickerNotice,
    browseDir,
    getBackendAuth,
    downloadWorkspaceFile,
    inaccessibleChat,
    isRecheckingChat,
    recheckChatAccessibility,
    saveFile,
    createWorkspaceItem,
    renameWorkspaceItem,
    deleteWorkspaceItem
    } = useMagNumSocket((tab) => { if (tab) openRightTab(tab); }, language, handleRunNotice);

  const updateAppSettings = useCallback((patch: Partial<AppSettings>) => {
    setAppSettings(prev => {
      const next = { ...prev, ...patch };
      saveAppSettings(next);
      applyAppearanceVars(next);
      sendAction('update_settings', { settings: next });
      return next;
    });
  }, [sendAction]);

  useEffect(() => {
    if (isRunning) return;
    if (pendingInterruptRef.current && lastRunEndRef.current === 'task_stopped') {
      const next = pendingInterruptRef.current;
      pendingInterruptRef.current = null;
      lastRunEndRef.current = null;
      setTimeout(() => {
        sendPrompt(next.text, autoApplyPatch, [], ignoredPatterns, next.attachments, next.skillId, !requireCommandApproval);
      }, 450);
      return;
    }
    if (lastRunEndRef.current === 'task_finished' && queuedPrompts.length > 0) {
      lastRunEndRef.current = null;
      const [next, ...rest] = queuedPrompts;
      setQueuedPrompts(rest);
      sendPrompt(next.text, autoApplyPatch, [], ignoredPatterns, next.attachments, next.skillId, !requireCommandApproval);
    }
  }, [isRunning, queuedPrompts, autoApplyPatch, ignoredPatterns, requireCommandApproval, sendPrompt]);

  const handleSelectProvider = useCallback((p: ModelProvider) => {
    setSelectedProvider(p);
    if (p === 'chatgpt') maybeShowChatGptMemoryNotice();
  }, [setSelectedProvider]);

  const handleDefaultProviderChange = useCallback((p: ModelProvider) => {
    setDefaultProvider(p);
    if (p === 'chatgpt') maybeShowChatGptMemoryNotice();
  }, [setDefaultProvider]);

  const cycleGeminiThinking = useCallback(() => {
    const order: ('low' | 'medium' | 'high')[] = ['low', 'medium', 'high'];
    setGeminiThinking(order[(order.indexOf(geminiThinking) + 1) % 3]);
  }, [geminiThinking, setGeminiThinking]);

  const cycleZaiThinking = useCallback(() => {
    const order: ('low' | 'high' | 'max')[] = ['low', 'high', 'max'];
    setZaiThinking(order[(order.indexOf(zaiThinking) + 1) % 3]);
  }, [zaiThinking, setZaiThinking]);

  const handleOpenFolder = useCallback(async () => {
    try {
      const picked = await invoke<string | null>('pick_folder');
      if (picked) openWorkspace(picked);
      return;
    } catch {
      sendAction('choose_folder');
    }
  }, [openWorkspace, sendAction]);

  const handleBrowseInApp = useCallback(() => {
    setFolderPickerNotice('');
    setFolderPickerOpen(true);
  }, [setFolderPickerNotice, setFolderPickerOpen]);

 const repoName = activeWorkspace ? activeWorkspace.split(/[\\/]/).filter(Boolean).pop() || activeWorkspace : t.noRepo;

  const resolveFile = useMemo(() => buildFileResolver(fileTree), [fileTree]);

  const openExternalUrl = useCallback((url: string) => {
    import('@tauri-apps/plugin-opener')
      .then(m => m.openUrl(url))
      .catch(() => window.open(url, '_blank', 'noopener,noreferrer'));
  }, []);

  const openInAppBrowser = useCallback((url: string) => {
    openRightTab('browser');
    embeddedBrowser.navigate(url).catch(() => {});
  }, [openRightTab]);

  const linkHandlers = useMemo(
    () => ({ openInAppBrowser, openExternal: openExternalUrl }),
    [openInAppBrowser, openExternalUrl]
  );

  const getMessageText = useCallback((msgId: string) => {
  if (msgId === 'streaming') return streamingState?.text || '';
  const m = messages.find(x => x.id === msgId);
  if (!m) return '';
  return m.role === 'user' ? stripSkillPrefix(m.text) : (m.text || '');
  }, [messages, streamingState]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem('magnum_theme', theme);
    try {
      invoke('set_app_theme', { theme }).catch(() => {});
    } catch {}
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language;
    sendAction('set_language', { lang: language });
  }, [language, sendAction]);

  const handleLanguageChange = (newLang: Language) => {
    setLanguage(newLang);
    localStorage.setItem('magnum_lang', newLang);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setIsSettingsOpen(prev => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        sendAction('new_chat');
        return;
      }
      if (isSettingsOpen) return;

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'a' || e.key === 'A')) {
 const tgt = e.target as HTMLElement | null;
 const inEditable = tgt && (
 tgt instanceof HTMLInputElement ||
 tgt instanceof HTMLTextAreaElement ||
 tgt.isContentEditable ||
 Boolean(tgt.closest('.monaco-editor'))
 );
 if (!inEditable && !isFilterModalOpen && !folderPickerOpen && messages.length > 0) {
 e.preventDefault();
 selectAllChatMessages();
 return;
 }
 }
 if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        setIsSidebarOpen(prev => !prev);
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'g' || e.key === 'G')) {
        if (!(e.target as HTMLElement | null)?.closest?.('.monaco-editor')) {
          e.preventDefault();
          openRightTab('files');
        }
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'j' || e.key === 'J')) { e.preventDefault(); openRightTab('terminal'); }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'e' || e.key === 'E')) { e.preventDefault(); openRightTab('changes'); }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'b' || e.key === 'B')) { e.preventDefault(); openRightTab('browser'); }
      if ((e.ctrlKey || e.metaKey) && e.altKey && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        toggleRightPanel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSettingsOpen, rightPanelTab, messages.length, streamingState, toggleRightPanel, openRightTab, isFilterModalOpen, folderPickerOpen, sendAction]);

  const isChatInaccessible = Boolean(
    inaccessibleChat && (!inaccessibleChat.sessionId || inaccessibleChat.sessionId === currentSessionId)
  );

  useEffect(() => {
    if (isChatInaccessible) setQueuedPrompts([]);
  }, [isChatInaccessible]);

  return (
    <UpdateGate lang={language}>
    <FileResolverContext.Provider value={resolveFile}>
    <LinkOpenerContext.Provider value={linkHandlers}>
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', width: '100vw', background: 'var(--bg-primary)', overflow: 'hidden' }}>
        <TopMenuBar
          activeWorkspace={activeWorkspace}
          isSidebarOpen={isSidebarOpen}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          onNewChat={() => sendAction('new_chat')}
          onOpenFolder={handleOpenFolder}
          onToggleTab={(tb) => { if (rightPanelTab === tb) setRightPanelTab(null); else openRightTab(tb); }}
          onOpenFilters={() => { setSettingsCategory('codeIntelligence'); setIsSettingsOpen(true); }}
          onDiagnose={() => sendAction('diagnose')}
          lang={language}
        />

        <div style={{ position: 'relative', display: 'flex', flex: 1, overflow: 'hidden', minHeight: 0 }}>
          <div
            aria-hidden={isSettingsOpen}
            style={{
              display: 'flex',
              flex: 1,
              overflow: 'hidden',
              minHeight: 0,
              opacity: isSettingsOpen ? 0 : 1,
              transform: isSettingsOpen ? 'scale(0.988)' : 'none',
              pointerEvents: isSettingsOpen ? 'none' : 'auto',
              transition: 'opacity 0.22s var(--ease-out), transform 0.24s var(--ease-out)'
            }}
          >
            <LeftSidebar
              isOpen={isSidebarOpen}
              activeWorkspace={activeWorkspace}
              sessions={sessions}
              currentSessionId={currentSessionId}
              recentWorkspaces={recentWorkspaces}
              onNewChat={() => sendAction('new_chat')}
              onOpenFolder={handleOpenFolder}
              onBrowseInApp={handleBrowseInApp}
              onOpenWorkspace={(p) => openWorkspace(p)}
              onStartScratch={() => sendAction('start_scratch')}
              onOpenFilters={() => { setSettingsCategory('codeIntelligence'); setIsSettingsOpen(true); }}
              onLoadSession={(id) => loadSession(id)}
              onDeleteSession={(id) => sendAction('delete_session', { sessionId: id })}
              onDiagnose={() => { setSettingsCategory('browser'); setIsSettingsOpen(true); }}
              onToggleSidebar={() => setIsSidebarOpen(false)}
              lang={language}
            />

            <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--bg-secondary)', overflow: 'hidden', position: 'relative' }}>
              {messages.length === 0 && !streamingState ? (
                <EmptyState
                  repoName={repoName}
                  activeWorkspace={activeWorkspace}
                  recentWorkspaces={recentWorkspaces}
                  onOpenWorkspace={(p) => openWorkspace(p)}
                  onStartScratch={() => sendAction('start_scratch')}
                  isDeepThink={isDeepThink}
                  autoApplyPatch={autoApplyPatch}
                  onToggleDeepThink={() => {
                    setIsDeepThink(!isDeepThink);
                    sendAction('set_deep_think', { enabled: !isDeepThink });
                  }}
                  onToggleAutoPatch={() => setAutoApplyPatch(!autoApplyPatch)}
                  onOpenFolder={handleOpenFolder}
                  onBrowseInApp={handleBrowseInApp}
                  onSubmit={(text, attachments, skillId) => sendPrompt(text, autoApplyPatch, [], ignoredPatterns, attachments, skillId, !requireCommandApproval)}
                  onOpenIDE={() => sendAction('open_workspace_explorer')}
                  activeRightTab={rightPanelTab}
                  onTogglePanel={toggleRightPanel}
                  isSidebarOpen={isSidebarOpen}
                  onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
                  selectedProvider={selectedProvider}
                  onSelectProvider={handleSelectProvider}
                  geminiThinking={geminiThinking}
                  onCycleThinking={cycleGeminiThinking}
                  onSelectGeminiThinking={setGeminiThinking}
                  chatgptThink={chatgptThink}
                  onToggleChatgptThink={() => setChatgptThink(!chatgptThink)}
                  zaiThinking={zaiThinking}
                  onCycleZaiThinking={cycleZaiThinking}
                  onSelectZaiThinking={setZaiThinking}
                  onConnectProvider={(p) => sendAction(
                    p === 'gemini' ? 'connect_gemini'
                    : p === 'chatgpt' ? 'connect_chatgpt'
                    : p === 'zai' ? 'connect_zai'
                    : 'open_browser'
                  )}
                  providers={providersStatus}
                  onShowProvider={(p) => sendAction('show_provider_browser', { provider: p })}
                  onHideProvider={(p) => sendAction('hide_provider_browser', { provider: p })}
                  onDisconnectProvider={async (p) => {
                    const modelName = p === 'gemini' ? 'Gemini' : p === 'chatgpt' ? 'ChatGPT' : p === 'zai' ? 'Z.ai' : 'DeepSeek';
                    const ok = await confirmDialog({
                      title: t.disconnectModelTitle(modelName),
                      message: t.disconnectModelMsg(modelName),
                      confirmLabel: t.confirmDisconnect,
                      cancelLabel: t.cancel,
                      danger: true
                    });
                    if (ok) sendAction(
                      p === 'gemini' ? 'logout_gemini'
                      : p === 'chatgpt' ? 'logout_chatgpt'
                      : p === 'zai' ? 'logout_zai'
                      : 'logout'
                    );
                  }}
                  providerLocked={Boolean(currentSessionId)}
                  showTips={appSettings.showTips}
                  submitWithCtrlEnter={appSettings.submitWithCtrlEnter}
                  lang={language}
                />
              ) : (
                <MessageList
                  sessionTitle={stripSkillPrefix(messages[0]?.text || '').slice(0, 30) || t.defaultSessionTitle}
                  repoName={repoName}
                  messages={messages}
                  streamingState={streamingState}
                  agentStatus={agentStatus}
                  isSidebarOpen={isSidebarOpen}
                  onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
                  onOpenRightTab={(tab) => { if (tab) openRightTab(tab); else setRightPanelTab(null); }}
                  activeRightTab={rightPanelTab}
                  openTabs={openTabs}
                  onCloseTab={closeRightTab}
                  onReRunPrompt={
                    isChatInaccessible
                      ? undefined
                      : (text, skillId) => sendPrompt(text, autoApplyPatch, [], ignoredPatterns, [], skillId || null, !requireCommandApproval)
                  }
                  onOpenIDE={() => sendAction('open_workspace_explorer')}
                  lang={language}
                  hasMoreMessages={hasMoreMessages}
                  isLoadingOlder={isLoadingOlder}
                  onLoadOlder={loadOlderMessages}
                  editDetails={editDetails}
                  onRequestEditsIds={requestEditsIds}
                  isRunning={isRunning}
                  animateId={animateId}
                  networkRetry={networkRetry}
                  captchaRequired={captchaRequired}
                  sessionId={currentSessionId}
                  toolDensity={appSettings.toolDensity}
                  inputBar={
                    isChatInaccessible && inaccessibleChat ? (
                      <InaccessibleChatNotice
                        provider={inaccessibleChat.provider}
                        isRechecking={isRecheckingChat}
                        onRecheck={recheckChatAccessibility}
                        onNewChat={() => sendAction('new_chat')}
                        lang={language}
                      />
                    ) : (
                    <ChatInputBar
                      isRunning={isRunning}
                      isDeepThink={isDeepThink}
                      provider={selectedProvider}
                      geminiThinking={geminiThinking}
                      onCycleThinking={cycleGeminiThinking}
                      onSelectGeminiThinking={setGeminiThinking}
                      chatgptThink={chatgptThink}
                      onToggleChatgptThink={() => setChatgptThink(!chatgptThink)}
                      zaiThinking={zaiThinking}
                      onCycleZaiThinking={cycleZaiThinking}
                      onSelectZaiThinking={setZaiThinking}
                      onToggleDeepThink={() => {
                        setIsDeepThink(!isDeepThink);
                        sendAction('set_deep_think', { enabled: !isDeepThink });
                      }}
                      submitWithCtrlEnter={appSettings.submitWithCtrlEnter}
                      newMessageBehavior={appSettings.newMessageBehavior}
                      queuedPrompts={queuedPrompts}
                      onQueuePrompt={(text, attachments) => setQueuedPrompts(q => [...q, { id: Math.random().toString(36).slice(2, 9), text, attachments, skillId: null }])}
                      onRemoveQueued={(id) => setQueuedPrompts(q => q.filter(x => x.id !== id))}
                      onInterruptSend={(text, attachments) => {
                        pendingInterruptRef.current = { id: 'int', text, attachments, skillId: null };
                        sendAction('stop_task');
                      }}
                      onSend={(text, attachments) => sendPrompt(text, autoApplyPatch, [], ignoredPatterns, attachments, null, !requireCommandApproval)}
                      onStop={() => sendAction('stop_task')}
                      onOpenFolder={handleOpenFolder}
                      onShowBrowser={() => sendAction('show_provider_browser', { provider: selectedProvider })}
                      onHideBrowser={() => sendAction('hide_provider_browser', { provider: selectedProvider })}
                      lang={language}
                    />
                    )
                  }
                />
              )}
            </main>

            <InspectorDrawer
              tab={rightPanelTab}
              suspended={isSettingsOpen}
              openTabs={openTabs}
              onSelectTab={(k) => setRightPanelTab(k)}
              onCloseTab={closeRightTab}
              onAddTab={openRightTab}
              pendingPatches={pendingPatches}
              pendingCommand={pendingCommand}
              editDetails={editDetails}
              onRequestEditsIds={requestEditsIds}
              messages={messages}
              revertedIds={revertedEditIds}
              onRevertEdits={(ids) => sendAction('revert_edits', { editIds: ids })}
              terminalLogs={terminalLogs}
              patchHistory={patchHistory}
              fileTree={fileTree}
              selectedFileName={selectedFileName}
              selectedFileContent={selectedFileContent}
              repoName={repoName}
              activeWorkspace={activeWorkspace}
              onRefreshFiles={() => { if (activeWorkspace) openWorkspace(activeWorkspace); }}
              fileMetaMap={fileMetaMap}
              onSaveFile={saveFile}
              onCreateItem={createWorkspaceItem}
              onRenameItem={renameWorkspaceItem}
              onDeleteItem={deleteWorkspaceItem}
              agentStatus={agentStatus}
              isRunning={isRunning}
              theme={theme}
              codeFontSize={appSettings.codeFontSize}
              codeWordWrap={appSettings.codeWordWrap}
              onClose={() => setRightPanelTab(null)}
              onApprovePatch={() => sendAction('approve_patch')}
              onRejectPatch={() => sendAction('reject_patch')}
              onApproveCommand={() => sendAction('approve_command')}
              onRejectCommand={() => sendAction('reject_command')}
              onOpenFile={(name) => sendAction('read_file', { filename: name })}
              onOpenBrowser={() => sendAction('open_browser')}
              lang={language}
              termLines={termLines}
              termCwd={termCwd}
              onTerminalInput={sendTerminalInput}
              onTerminalInterrupt={sendTerminalInterrupt}
              onTerminalRestart={sendTerminalRestart}
            />
          </div>

          {settingsMount.mounted && (
            <div
              className="mg-settings-layer"
              data-state={settingsMount.visible ? 'open' : 'closed'}
              style={{ position: 'absolute', inset: 0, zIndex: 30, display: 'flex' }}
            >
              <SettingsView
                defaultProvider={defaultProvider}
                onDefaultProviderChange={handleDefaultProviderChange}
                geminiThinking={geminiThinking}
                onGeminiThinkingChange={setGeminiThinking}
                chatgptThink={chatgptThink}
                onChatgptThinkChange={setChatgptThink}
                zaiThinking={zaiThinking}
                onZaiThinkingChange={setZaiThinking}
                currentLang={language}
                onLanguageChange={handleLanguageChange}
                currentTheme={theme}
                onThemeChange={setTheme}
                isDeepThink={isDeepThink}
                onDeepThinkChange={setDeepThink}
                autoApplyPatch={autoApplyPatch}
                onToggleAutoPatch={() => setAutoApplyPatch(!autoApplyPatch)}
                requireCommandApproval={requireCommandApproval}
                onToggleCommandApproval={() => setRequireCommandApproval(!requireCommandApproval)}
                onClose={() => setIsSettingsOpen(false)}
                onRunDiagnostic={() => sendAction('diagnose')}
                diagnosticResult={diagnosticResult}
                initialCategory={settingsCategory}
                settings={appSettings}
                onUpdateSettings={updateAppSettings}
                ignoredPatterns={ignoredPatterns}
                onUpdateIgnored={(list) => {
                  setIgnoredPatterns(list);
                  localStorage.setItem('magnum_ignored_list', JSON.stringify(list));
                  sendAction('update_ignored_list', { ignored: list, path: activeWorkspace });
                }}
              />
            </div>
          )}
        </div>

        <FilterModal
          isOpen={isFilterModalOpen}
          ignoredPatterns={ignoredPatterns}
          onClose={() => setIsFilterModalOpen(false)}
          onUpdateFilters={(list) => {
            setIgnoredPatterns(list);
            localStorage.setItem('magnum_ignored_list', JSON.stringify(list));
            sendAction('update_ignored_list', { ignored: list, path: activeWorkspace });
          }}
          lang={language}
        />
        <AppDialogHost lang={language} />
        <ChatGptMemoryModalHost lang={language} />
        <ImageViewerHost lang={language} />
        <LinkPreviewHost lang={language} />
        <FolderPickerModal
          open={folderPickerOpen}
          notice={folderPickerNotice}
          onClose={() => setFolderPickerOpen(false)}
          onPick={(p) => { setFolderPickerOpen(false); openWorkspace(p); }}
          browseDir={browseDir}
          lang={language}
          />
          <ContextMenuHost
          lang={language}
          activeWorkspace={activeWorkspace}
          isNewChat={messages.length === 0 && !streamingState}
          onOpenFile={(relPath) => sendAction('read_file', { filename: relPath })}
          onRevealInExplorer={(relPath) => sendAction('reveal_in_explorer', { filename: relPath })}
          onDownloadFile={downloadWorkspaceFile}
          onAddToChat={(relPath) => {
          window.dispatchEvent(new CustomEvent('magnum:insert-chat-text', { detail: { text: relPath } }));
          }}
          getMessageText={getMessageText}
          getBackendAuth={getBackendAuth}
          onOpenInAppBrowser={openInAppBrowser}
          onOpenExternal={openExternalUrl}
          />
          </div>
          </LinkOpenerContext.Provider>
          </FileResolverContext.Provider>
          </UpdateGate>
  );
}
