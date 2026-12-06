import React, { useState, useRef, useEffect } from 'react';
import { Tooltip } from '../shared/Tooltip';
import { Plus, ArrowUp, Square, Globe, MonitorOff } from 'lucide-react';
import { Attachment, ModelProvider, ZaiThinkingLevel, QueuedPrompt } from '../../types';
import { alertDialog } from '../modals/AppDialog';
import { AttachmentPreview } from '../shared/AttachmentViews';
import { ProviderLogo } from '../shared/ProviderLogo';
import { ThinkingModeButton } from './ThinkingModeButton';
import { useAnimatedMount } from '../../hooks/useAnimatedMount';
import { stageAttachments as stageToProvider, unstageAttachment, trackComposerAttachments } from '../../utils/attachmentStaging';
import { getModelCharLimit, getCharCounterThreshold, getProviderDisplayName } from '../../utils/providerLimits';
import { Language, translations } from '../../i18n/translations';

const PROVIDER_RGB: Record<ModelProvider, string> = {
  deepseek: '77, 107, 254',
  gemini: '66, 133, 244',
  chatgpt: '16, 163, 127',
  zai: '139, 92, 246'
};

interface ChatInputBarProps {
  isRunning: boolean;
  isDeepThink?: boolean;
  onToggleDeepThink?: () => void;
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
  onOpenFolder: () => void;
  provider?: ModelProvider;
  geminiThinking?: 'low' | 'medium' | 'high';
  onCycleThinking?: () => void;
  onSelectGeminiThinking?: (level: 'low' | 'medium' | 'high') => void;
  zaiThinking?: ZaiThinkingLevel;
  onCycleZaiThinking?: () => void;
  onSelectZaiThinking?: (level: ZaiThinkingLevel) => void;
  chatgptThink?: boolean;
  onToggleChatgptThink?: () => void;
  onShowBrowser?: () => void;
  onHideBrowser?: () => void;
  submitWithCtrlEnter?: boolean;
  newMessageBehavior?: 'queue' | 'interrupt';
  queuedPrompts?: QueuedPrompt[];
  onQueuePrompt?: (text: string, attachments: Attachment[]) => void;
  onRemoveQueued?: (id: string) => void;
  onInterruptSend?: (text: string, attachments: Attachment[]) => void;
  lang?: Language;
}

const MAX_ATTACHMENTS = 10;
const MAX_FILE_SIZE = 100 * 1024 * 1024;
const MAX_TOTAL_SIZE = 300 * 1024 * 1024;

export const ChatInputBar: React.FC<ChatInputBarProps> = ({
  isRunning,
  isDeepThink,
  onToggleDeepThink,
  onSend,
  onStop,
  provider = 'deepseek',
  geminiThinking,
  onCycleThinking,
  onSelectGeminiThinking,
  zaiThinking,
  onCycleZaiThinking,
  onSelectZaiThinking,
  chatgptThink = true,
  onToggleChatgptThink,
  onShowBrowser,
  onHideBrowser,
  submitWithCtrlEnter = false,
  newMessageBehavior = 'queue',
  queuedPrompts = [],
  onQueuePrompt,
  onRemoveQueued,
  onInterruptSend,
  lang = 'en'
}) => {
  const t = translations[lang];
  const isFa = lang === 'fa';
  const [val, setVal] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [modelHover, setModelHover] = useState(false);
  const [modelMenuPinned, setModelMenuPinned] = useState(false);
  const modelMenuMount = useAnimatedMount((modelHover || modelMenuPinned) && Boolean(onShowBrowser || onHideBrowser), 160);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const maxMessageChars = getModelCharLimit(provider);
  const charCounterAt = getCharCounterThreshold(maxMessageChars);

  const handleValChange = (next: string) => {
    setVal((prev) => {
      if (next.length <= maxMessageChars) return next;
      if (prev.length > maxMessageChars && next.length <= prev.length) return next;
      return next.slice(0, maxMessageChars);
    });
  };

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [val]);

  useEffect(() => {
  trackComposerAttachments(attachments);
  if (attachments.length > 0) {
  stageToProvider(provider ?? 'deepseek', attachments);
  }
  }, [attachments, provider]);

  useEffect(() => {
  const onInsertText = (e: Event) => {
  const snippet = (e as CustomEvent<{ text?: string }>).detail?.text?.trim();
  if (!snippet) return;
  setVal((prev) => {
  const sep = prev.length > 0 && !/\s$/.test(prev) ? ' ' : '';
  const next = prev + sep + snippet + ' ';
  return next.length <= maxMessageChars ? next : next.slice(0, maxMessageChars);
  });
  requestAnimationFrame(() => {
  const el = inputRef.current;
  if (el) {
  el.focus();
  const len = el.value.length;
  try { el.setSelectionRange(len, len); } catch {}
  }
  });
  };
  window.addEventListener('magnum:insert-chat-text', onInsertText);
  return () => window.removeEventListener('magnum:insert-chat-text', onInsertText);
  }, [maxMessageChars]);

  const addFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (incoming.length === 0) return;
    const oversized = incoming.filter((f) => f.size > MAX_FILE_SIZE);
    if (oversized.length > 0) {
      alertDialog({
        title: t.fileTooLargeTitle,
        message: t.fileTooLargeMsg(oversized.map((f) => f.name || 'file').join(isFa ? '، ' : ', '))
      });
    }

    const currentTotal = attachments.reduce((sum, a) => sum + (a.size || 0), 0);
    let budget = MAX_TOTAL_SIZE - currentTotal;
    const valid: File[] = [];
    for (const f of incoming) {
      if (f.size > MAX_FILE_SIZE) continue;
      if (f.size > budget) {
        alertDialog({
          title: t.attachLimitTitle,
          message: t.attachTotalLimitMsg(MAX_TOTAL_SIZE / (1024 * 1024), f.name || 'file')
        });
        break;
      }
      valid.push(f);
      budget -= f.size;
    }
    if (valid.length === 0) return;
    const remaining = MAX_ATTACHMENTS - attachments.length;
    if (remaining <= 0) {
      alertDialog({ title: t.attachLimitTitle, message: t.attachMaxCountMsg(MAX_ATTACHMENTS) });
      return;
    }
    if (valid.length > remaining) {
      alertDialog({ title: t.attachLimitTitle, message: t.attachPartialCountMsg(remaining, valid.length, MAX_ATTACHMENTS) });
    }
    valid.slice(0, remaining).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = reader.result as string;
        const safeName = file.name || `pasted-image-${Date.now()}.png`;
        setAttachments((prev) => {
          if (prev.length >= MAX_ATTACHMENTS) return prev;
          return [
            ...prev,
            { id: Math.random().toString(36).substring(2, 9), name: safeName, size: file.size, type: file.type, base64 }
          ];
        });
      };
      reader.readAsDataURL(file);
    });
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const files: File[] = [];
    const items = e.clipboardData?.items;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file') {
          const f = items[i].getAsFile();
          if (f) files.push(f);
        }
      }
    }
    if (!files.length && e.clipboardData?.files?.length) {
      files.push(...Array.from(e.clipboardData.files));
    }
    if (files.length > 0) {
      e.preventDefault();
      addFiles(files);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const isSubmitKey = submitWithCtrlEnter
      ? e.key === 'Enter' && (e.ctrlKey || e.metaKey)
      : e.key === 'Enter' && !e.shiftKey;
    if (isSubmitKey) {
      e.preventDefault();
      submit();
    }
  };

  const submit = () => {
    if (val.length > maxMessageChars) {
      alertDialog({
        title: t.msgTooLongTitle,
        message: t.msgTooLongMsg(val.length, maxMessageChars, getProviderDisplayName(provider), t.msgTooLongShortenHint)
      });
      return;
    }
    if (!val.trim() && attachments.length === 0) return;
    if (isRunning) {
      if (newMessageBehavior === 'interrupt' && onInterruptSend) onInterruptSend(val.trim(), attachments);
      else if (onQueuePrompt) onQueuePrompt(val.trim(), attachments);
    } else {
      onSend(val.trim(), attachments);
    }
    setVal('');
    setAttachments([]);
  };

  const canSend = Boolean(val.trim()) || attachments.length > 0;

  return (
    <div className="mg-inputbar-enter" style={{ padding: '0 24px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, background: 'transparent' }}>
      <input
        type="file"
        ref={fileInputRef}
        onChange={(e) => {
          if (e.target.files) addFiles(e.target.files);
          if (fileInputRef.current) fileInputRef.current.value = '';
        }}
        multiple
        accept="image/*,.pdf,.doc,.docx,.xlsx,.xls,.ppt,.pptx,.txt,.json,.js,.ts,.tsx,.jsx,.html,.css,.rs,.py"
        style={{ display: 'none' }}
      />
      <div
        className="mg-composer-card"
        data-dragging={isDragging ? 'true' : 'false'}
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={(e) => { e.preventDefault(); setIsDragging(false); }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
        }}
        style={{
          '--pc-rgb': PROVIDER_RGB[provider],
          width: '100%',
          maxWidth: 'var(--chat-max-width, 780px)',
          background: 'var(--bg-surface)',
          border: isDragging ? '1px dashed var(--accent-green)' : '1px solid var(--border-subtle)',
          borderRadius: 22,
          padding: '8px 10px 6px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          boxShadow: 'var(--shadow-input)'
        } as React.CSSProperties}
      >
        {queuedPrompts.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '6px 6px 2px', alignItems: 'center' }}>
            <span style={{ fontSize: 10.5, color: 'var(--text-dim)', fontWeight: 600 }}>{t.queuedBanner(queuedPrompts.length)}</span>
            {queuedPrompts.map(q => (
              <div key={q.id} className="mg-chip-in" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', padding: '2px 4px 2px 8px', borderRadius: 7, fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, maxWidth: 220 }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{q.text || `[${q.attachments.length} file(s)]`}</span>
                <button type="button" onClick={() => onRemoveQueued && onRemoveQueued(q.id)} className="mg-icon-btn" style={{ color: 'var(--diff-del-text)', padding: 1, flexShrink: 0 }}>✕</button>
              </div>
            ))}
          </div>
        )}
        {attachments.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, padding: '6px 6px 4px', alignItems: 'center' }}>
            <AttachmentPreview
              attachments={attachments}
              variant="composer"
              lang={lang}
              onRemove={(id) => {
                setAttachments(prev => prev.filter(a => a.id !== id));
                unstageAttachment(provider ?? 'deepseek', id);
              }}
            />
            <span style={{ fontSize: 10, color: 'var(--text-dim)', marginLeft: 'auto' }}>{attachments.length}/{MAX_ATTACHMENTS}</span>
          </div>
        )}
        <textarea
          ref={inputRef}
          rows={1}
          value={val}
          maxLength={maxMessageChars}
          onChange={(e) => handleValChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder={isRunning ? t.inputRunningPlaceholder : t.inputIdlePlaceholder}
          dir={val ? 'auto' : (isFa ? 'rtl' : 'ltr')}
          style={{
            display: 'block',
            width: '100%',
            background: 'transparent',
            border: 'none',
            outline: 'none',
            color: 'var(--text-main)',
            fontSize: 13,
            fontFamily: 'inherit',
            lineHeight: 1.55,
            resize: 'none',
            padding: '2px 4px',
            maxHeight: 180,
            overflowY: 'auto',
            wordBreak: 'break-word',
            overflowWrap: 'anywhere'
          }}
        />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <Tooltip content={t.attachFilesTip(MAX_ATTACHMENTS)} position="top">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mg-plus-btn"
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', color: 'var(--text-muted)', borderRadius: '50%', width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
          >
            <Plus size={14} />
          </button>
          </Tooltip>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {val.length >= charCounterAt && (
              <span className="code-font" style={{ fontSize: 10, flexShrink: 0, color: val.length >= maxMessageChars ? 'var(--diff-del-text)' : 'var(--text-dim)' }}>
                {val.length}/{maxMessageChars}
              </span>
            )}
            <ThinkingModeButton
              provider={provider}
              isDeepThink={isDeepThink}
              onToggleDeepThink={onToggleDeepThink}
              geminiThinking={geminiThinking}
              onCycleThinking={onCycleThinking}
              onSelectGeminiThinking={onSelectGeminiThinking}
              zaiThinking={zaiThinking}
              onCycleZaiThinking={onCycleZaiThinking}
              onSelectZaiThinking={onSelectZaiThinking}
              chatgptThink={chatgptThink}
              onToggleChatgptThink={onToggleChatgptThink}
              lang={lang}
            />
            <div
              style={{ position: 'relative', display: 'flex', alignItems: 'center', flexShrink: 0 }}
              onMouseEnter={() => setModelHover(true)}
              onMouseLeave={() => setModelHover(false)}
            >
              {modelMenuMount.mounted && (
                <div
                  className="mg-popover"
                  data-origin="bottom"
                  data-state={modelMenuMount.visible ? 'open' : 'closed'}
                  style={{ position: 'absolute', bottom: '100%', left: '50%', transform: modelMenuMount.visible ? 'translateX(-50%) translateY(0) scale(1)' : 'translateX(-50%) translateY(6px) scale(0.95)', paddingBottom: 6, zIndex: 60 }}
                >
                  <div dir={isFa ? 'rtl' : 'ltr'} style={{ display: 'flex', flexDirection: 'column', gap: 3, padding: 4, background: 'var(--bg-popover)', border: '1px solid var(--border-subtle)', borderRadius: 10, boxShadow: '0 10px 26px var(--shadow-heavy)', minWidth: 150 }}>
                    {onShowBrowser && (
                      <Tooltip content={t.showWindowTip} position="left">
                        <button
                          onClick={onShowBrowser}
                          className="hover-bright"
                          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', color: 'var(--accent-green)', borderRadius: 7, padding: '5px 10px', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap' }}
                        >
                          <Globe size={13} />
                          <span>{t.showWindow}</span>
                        </button>
                      </Tooltip>
                    )}
                    {onHideBrowser && (
                      <Tooltip content={t.hideWindowTip} position="left">
                        <button
                          onClick={onHideBrowser}
                          className="hover-bright"
                          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', color: 'var(--text-muted)', borderRadius: 7, padding: '5px 10px', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap' }}
                        >
                          <MonitorOff size={13} />
                          <span>{t.hideWindow}</span>
                        </button>
                      </Tooltip>
                    )}
                  </div>
                </div>
              )}
              <Tooltip content={t.modelLockedTip} position="bottom" disabled={modelHover || modelMenuPinned}>
              <button
                type="button"
                onClick={() => setModelMenuPinned(p => !p)}
                className="mg-model-pill"
                style={{ '--pc-rgb': PROVIDER_RGB[provider] } as React.CSSProperties}
              >
                <ProviderLogo provider={provider} size={13} />
                <span style={{ fontWeight: 600 }}>{getProviderDisplayName(provider)}</span>
              </button>
              </Tooltip>
            </div>
            {isRunning && (
              <Tooltip key="stop" content={t.stopTip} position="top">
                <button type="button" onClick={onStop} className="mg-send-btn mg-pop" style={{ background: '#ef4444', border: 'none', borderRadius: '50%', width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, boxShadow: '0 3px 12px rgba(239,68,68,0.35)' }}>
                  <Square size={10} fill="#fff" color="#fff" />
                </button>
              </Tooltip>
            )}
            {(!isRunning || canSend) && (
              <Tooltip
                key="send"
                content={isRunning ? (newMessageBehavior === 'interrupt' ? t.interruptTip : t.queueTip) : ''}
                disabled={!isRunning}
                position="top"
              >
                <button
                  type="button"
                  onClick={submit}
                  disabled={!canSend}
                  className="mg-send-btn"
                  data-active={canSend ? 'true' : 'false'}
                  style={{
                    background: canSend ? 'var(--accent-green)' : 'var(--bg-card)',
                    color: canSend ? 'var(--on-accent)' : 'var(--text-dim)',
                    border: 'none', borderRadius: '50%', width: 26, height: 26,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: canSend ? 'pointer' : 'default', flexShrink: 0
                  }}
                >
                  <ArrowUp size={14} />
                </button>
              </Tooltip>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
