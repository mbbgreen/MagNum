import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft, ArrowRight, RotateCw, Globe, Maximize2, Minimize2, Search,
  Diff, Terminal, FileText, Plus, PanelRight, Trash2,
  ChevronDown, ChevronRight, Check, RotateCcw, GitBranch, MoreHorizontal, X
} from 'lucide-react';
import { RightPanelTab, FileNode, EditSummary, EditDetail, ChatMessage, DiffLineData, FileContentMeta } from '../../types';
import { FilesPanel } from './FilesPanel';
import { Language, translations } from '../../i18n/translations';
import { embeddedBrowser } from '../../utils/embeddedBrowser';
import { useAnimatedMount } from '../../hooks/useAnimatedMount';
import { CollapsibleBlock } from '../shared/CollapsibleBlock';
import { MotionCheckMark } from '../shared/MotionControls';
import { Tooltip } from '../shared/Tooltip';

type PanelKey = Exclude<RightPanelTab, null>;

interface InspectorDrawerProps {
  tab: RightPanelTab;
  suspended?: boolean;
  openTabs?: PanelKey[];
  onSelectTab: (tab: PanelKey) => void;
  onCloseTab: (tab: PanelKey) => void;
  onAddTab: (tab: PanelKey) => void;
  pendingPatches: EditSummary[];
  editDetails?: Record<number, EditDetail>;
  onRequestEditsIds?: (ids: number[]) => void;
  messages: ChatMessage[];
  revertedIds: number[];
  onRevertEdits: (ids: number[]) => void;
  fileTree: FileNode[];
  selectedFileName: string;
  selectedFileContent: string | null;
  agentStatus: string;
  isRunning: boolean;
  terminalLogs: { line: string; kind: string; ts: number }[];
  patchHistory: { file: string; success: boolean; message?: string; ts: number }[];
  onClose: () => void;
  onApprovePatch: () => void;
  onRejectPatch: () => void;
  pendingCommand: string | null;
  onApproveCommand: () => void;
  onRejectCommand: () => void;
  onOpenFile: (filename: string) => void;
  onOpenBrowser: () => void;
  lang?: Language;
  termLines: { type: 'out' | 'err' | 'echo' | 'sys'; text?: string; cwd?: string; command?: string }[];
  termCwd: string;
  onTerminalInput: (text: string) => void;
  onTerminalInterrupt: () => void;
  onTerminalRestart: () => void;
  theme?: 'dark' | 'light';
  codeFontSize?: number;
  codeWordWrap?: boolean;
  repoName?: string;
  activeWorkspace?: string;
  onRefreshFiles?: () => void;
  fileMetaMap?: Record<string, FileContentMeta>;
  onSaveFile?: (filename: string, content: string) => Promise<{ ok: boolean; error?: string }>;
  onCreateItem?: (filename: string, isDir: boolean) => Promise<{ ok: boolean; error?: string }>;
  onRenameItem?: (oldPath: string, newPath: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteItem?: (filename: string) => Promise<{ ok: boolean; error?: string }>;
}

const getPanelTabs = (t: typeof translations['en']): { key: PanelKey; label: string; icon: React.ReactNode }[] => [
  { key: 'changes', label: t.tabChanges, icon: <Diff size={12} /> },
  { key: 'browser', label: t.tabBrowser, icon: <Globe size={12} /> },
  { key: 'terminal', label: t.tabTerminal, icon: <Terminal size={12} /> },
  { key: 'files', label: t.tabFiles, icon: <FileText size={12} /> }
];

const getPanelMenuItems = (t: typeof translations['en']): { key: PanelKey; label: string; icon: React.ReactNode; shortcut: string }[] => [
  { key: 'files', label: t.tabFiles, icon: <FileText size={14} />, shortcut: 'Ctrl+G' },
  { key: 'terminal', label: t.tabTerminal, icon: <Terminal size={14} />, shortcut: 'Ctrl+J' },
  { key: 'browser', label: t.tabBrowser, icon: <Globe size={14} />, shortcut: 'Ctrl+Shift+B' },
  { key: 'changes', label: t.tabChanges, icon: <Diff size={14} />, shortcut: 'Ctrl+E' }
];

const PanelAddMenu: React.FC<{
  open: boolean;
  pos: { top: number; left: number };
  anchorRef: { current: HTMLElement | null };
  openTabs: PanelKey[];
  fileTree: FileNode[];
  onAddTab: (k: PanelKey) => void;
  onOpenFile: (rel: string) => void;
  onOpenUrl: (q: string) => void;
  onClose: () => void;
  lang?: Language;
}> = ({ open, pos, anchorRef, openTabs, fileTree, onAddTab, onOpenFile, onOpenUrl, onClose, lang = 'en' }) => {
  const t = translations[lang] || translations.en;
  const isFa = lang === 'fa';
  const panelMenuItems = getPanelMenuItems(t);
  const [query, setQuery] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { mounted, visible } = useAnimatedMount(open, 180);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (boxRef.current && boxRef.current.contains(target)) return;
      if (anchorRef.current && anchorRef.current.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, onClose, anchorRef]);

  const q = query.trim().toLowerCase();
  const items = panelMenuItems.filter(it => !q || it.label.toLowerCase().includes(q));
  const files = useMemo(() => {
    const out: string[] = [];
    const walk = (nodes: FileNode[]) => {
      for (const n of nodes) {
        if (n.isDir) { if (n.children) walk(n.children); } else out.push(n.relPath);
      }
    };
    walk(fileTree);
    return out;
  }, [fileTree]);
  const fileHits = q ? files.filter(f => f.toLowerCase().includes(q)).slice(0, 6) : [];
  const rowStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 9, padding: '7px 9px', borderRadius: 7, cursor: 'pointer', fontSize: 12.5, color: 'var(--text-main)' };

  if (!mounted) return null;

  return createPortal(
    <div
      ref={boxRef}
      dir={isFa ? 'rtl' : 'ltr'}
      className="mg-popover"
      data-origin="top-start"
      data-state={visible ? 'open' : 'closed'}
      style={{
        position: 'fixed', top: pos.top, left: pos.left, width: 284,
        background: 'var(--bg-popover)', border: '1px solid var(--border-subtle)', borderRadius: 12,
        boxShadow: '0 18px 44px var(--shadow-heavy)', padding: 6, zIndex: 5000,
        display: 'flex', flexDirection: 'column', gap: 2
      }}
    >
      <div className="mg-search-box" style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '6px 8px', borderBottom: '1px solid var(--border-subtle)', marginBottom: 4 }}>
        <Search size={13} color="var(--text-dim)" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (fileHits.length > 0) { onOpenFile(fileHits[0]); onClose(); }
              else if (query.trim()) { onOpenUrl(query.trim()); onClose(); }
            }
          }}
          placeholder={t.openFileUrlPanel}
          style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', color: 'var(--text-main)', fontSize: 12 }}
        />
      </div>
      {items.map(it => (
        <div key={it.key} className="dropdown-item" style={{ ...rowStyle, justifyContent: 'flex-start' }} onClick={() => { onAddTab(it.key); onClose(); }}>
          <span style={{ color: 'var(--text-muted)', display: 'flex' }}>{it.icon}</span>
          <span style={{ fontWeight: 600 }}>{it.label}</span>
          {openTabs.includes(it.key) && <span style={{ fontSize: 10, color: 'var(--text-dim)' }}>{t.tabOpenBadge}</span>}
          <span dir="ltr" style={{ marginInlineStart: 'auto', fontSize: 10.5, color: 'var(--text-dim)' }}>{it.shortcut}</span>
        </div>
      ))}
      {fileHits.length > 0 && (
        <>
          <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 0' }} />
          {fileHits.map(f => (
            <Tooltip key={f} content={f} position="left">
            <div className="dropdown-item" style={{ ...rowStyle, justifyContent: 'flex-start' }} onClick={() => { onOpenFile(f); onClose(); }}>
              <FileText size={13} color="var(--text-muted)" style={{ flexShrink: 0 }} />
              <span dir="ltr" className="code-font" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f}</span>
            </div>
            </Tooltip>
          ))}
        </>
      )}
      {q && (
        <>
          <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 0' }} />
          <div className="dropdown-item" style={{ ...rowStyle, justifyContent: 'flex-start' }} onClick={() => { onOpenUrl(query.trim()); onClose(); }}>
            <Globe size={13} color="var(--accent-green)" style={{ flexShrink: 0 }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.searchWebFor(query.trim())}</span>
          </div>
        </>
      )}
    </div>,
    document.body
  );
};



const navBtnStyle: React.CSSProperties = { color: 'var(--text-muted)', padding: 5, borderRadius: 6 };

const BrowserPanel: React.FC<{ active: boolean; lang?: Language }> = ({ active, lang = 'en' }) => {
  const t = translations[lang] || translations.en;
  const isFa = lang === 'fa';
  const hostRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const [addr, setAddr] = useState(() => embeddedBrowser.getActiveUrl() || '');
  const [pageTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const addrFocused = useRef(false);

  const syncRect = useCallbackSafe(async () => {
    if (!activeRef.current) return;
    const el = hostRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    try {
      await embeddedBrowser.showIn({ x: r.left, y: r.top, width: r.width, height: r.height });
      if (activeRef.current) {
        setReady(true);
        setError(null);
      }
    } catch (e: any) {
      setError(String(e?.message || e));
    }
  });

  useEffect(() => {
    if (!active) {
      embeddedBrowser.hide();
      return;
    }
    let ro: ResizeObserver | null = null;
    let alive = true;
    (async () => {
      await syncRect();
      if (!alive) return;
      if (hostRef.current && typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => { syncRect(); });
        ro.observe(hostRef.current);
      }
    })();
    const onWinResize = () => syncRect();
    window.addEventListener('resize', onWinResize);
    return () => {
      alive = false;
      ro?.disconnect();
      window.removeEventListener('resize', onWinResize);
      embeddedBrowser.hide();
    };
  }, [active, syncRect]);

  useEffect(() => {
    const onUrl = (e: Event) => {
      const u = (e as CustomEvent<{ url?: string }>).detail?.url;
      if (u && !addrFocused.current) setAddr(u);
    };
    window.addEventListener('magnum:browser-url', onUrl);
    return () => window.removeEventListener('magnum:browser-url', onUrl);
  }, []);

  useEffect(() => {
    if (!active) return;
    const cur = embeddedBrowser.getActiveUrl();
    if (cur && !addrFocused.current) setAddr(cur);
    const iv = setInterval(async () => {
      try {
        const u = embeddedBrowser.getActiveUrl();
        if (u && !addrFocused.current) setAddr(u);
        embeddedBrowser.syncPageContent();
      } catch {}
    }, 1500);
    return () => clearInterval(iv);
  }, [active]);

  const submit = async () => {
    const v = addr.trim();
    if (!v) return;
    try {
      await embeddedBrowser.navigate(v);
      setError(null);
    } catch (e: any) {
      setError(String(e?.message || e));
    }
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 8px', borderBottom: '1px solid var(--border-subtle)', flexShrink: 0 }}>
        <Tooltip content={t.browserBack} position="top"><button className="mg-icon-btn" onClick={() => embeddedBrowser.back()} style={navBtnStyle}><ArrowLeft size={14} /></button></Tooltip>
        <Tooltip content={t.browserForward} position="top"><button className="mg-icon-btn" onClick={() => embeddedBrowser.forward()} style={navBtnStyle}><ArrowRight size={14} /></button></Tooltip>
        <Tooltip content={t.browserReload} position="top"><button className="mg-icon-btn" onClick={() => embeddedBrowser.reload()} style={navBtnStyle}><RotateCw size={13} /></button></Tooltip>
        <input
          value={addr}
          onChange={(e) => setAddr(e.target.value)}
          onFocus={() => { addrFocused.current = true; }}
          onBlur={() => { addrFocused.current = false; }}
          onKeyDown={(e) => { if (e.key === 'Enter') { submit(); (e.target as HTMLInputElement).blur(); } }}
          placeholder={t.browserSearchPlaceholder}
          dir={addr ? 'ltr' : (isFa ? 'rtl' : 'ltr')}
          className="mg-search-box"
          style={{ flex: 1, minWidth: 0, background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 8, color: 'var(--text-main)', fontSize: 12, padding: '5px 10px', outline: 'none' }}
        />
        <Tooltip content={t.browserGo} position="top"><button className="mg-icon-btn" onClick={submit} style={navBtnStyle}><Search size={13} /></button></Tooltip>
      </div>
      <div ref={hostRef} style={{ flex: 1, position: 'relative', background: 'var(--bg-editor)', overflow: 'hidden', marginLeft: 6 }}>
        {!ready && !error && (
          <div dir={isFa ? 'rtl' : 'ltr'} style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, background: 'var(--bg-topbar)', color: 'var(--text-dim)', fontSize: 12, textAlign: 'center', padding: 20 }}>
            <Globe size={30} color="var(--accent-green)" className="animate-pulse-slow" />
            <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>{t.embeddedBrowserTitle}</span>
            <span style={{ fontSize: 11 }}>{t.embeddedBrowserLaunching}</span>
          </div>
        )}
        {error && (
          <div dir={isFa ? 'rtl' : 'ltr'} style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, background: 'var(--bg-topbar)', color: 'var(--diff-del-text)', fontSize: 12, textAlign: 'center', padding: 24 }}>
            <Globe size={28} color="var(--diff-del-text)" />
            <span style={{ fontWeight: 700 }}>{t.embeddedBrowserFailed}</span>
          </div>
        )}
      </div>
      <div style={{ padding: '4px 10px', borderTop: '1px solid var(--border-subtle)', fontSize: 10.5, color: 'var(--text-dim)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flexShrink: 0 }}>
        {pageTitle || t.newTab}{addr && addr !== 'about:blank' ? ` — ${addr}` : ''}
      </div>
    </div>
  );
};

type ChangeScope = 'all' | 'last' | 'pending';
interface ChangeEditRef { id: number; file: string; added: number; deleted: number; }
interface DiffItem { kind: 'add' | 'del' | 'ctx'; text: string; num: number; }
type DiffSeg =
  | { type: 'lines'; items: DiffItem[] }
  | { type: 'fold'; count: number; key: string; items: DiffItem[] };

const extBadge = (file: string) => {
  const ext = file.split('.').pop() || '';
  return (ext.toUpperCase().slice(0, 3)) || 'TXT';
};

function numberDiff(diff: DiffLineData[]): DiffItem[] {
  const out: DiffItem[] = [];
  let n = 0;
  for (const l of diff) {
    n += 1;
    out.push({ kind: l.type, text: l.text, num: n });
  }
  return out;
}

function buildSegments(items: DiffItem[], fileKey: string, editId: number): DiffSeg[] {
  const GUARD = 3;
  const MIN_FOLD = 8;
  const segs: DiffSeg[] = [];
  let buf: DiffItem[] = [];
  let foldIdx = 0;
  const flush = () => { if (buf.length) { segs.push({ type: 'lines', items: buf }); buf = []; } };
  let i = 0;
  while (i < items.length) {
    if (items[i].kind !== 'ctx') { buf.push(items[i]); i++; continue; }
    let j = i;
    while (j < items.length && items[j].kind === 'ctx') j++;
    const run = j - i;
    if (run > MIN_FOLD) {
      const head = i > 0 ? GUARD : 0;
      const tail = j < items.length ? GUARD : 0;
      const foldStart = i + head;
      const foldEnd = j - tail;
      if (head) buf.push(...items.slice(i, foldStart));
      flush();
      segs.push({ type: 'fold', count: foldEnd - foldStart, key: `${fileKey}#${editId}#f${foldIdx++}`, items: items.slice(foldStart, foldEnd) });
      buf = items.slice(foldEnd, j);
    } else {
      buf.push(...items.slice(i, j));
    }
    i = j;
  }
  flush();
  return segs;
}

const ChangesPanel: React.FC<{
  messages: ChatMessage[];
  pendingPatches: EditSummary[];
  editDetails: Record<number, EditDetail>;
  onRequestEditsIds?: (ids: number[]) => void;
  revertedIds: number[];
  onRevertEdits: (ids: number[]) => void;
  onApproveAll: () => void;
  onRejectAll: () => void;
  pendingCommand: string | null;
  onApproveCommand: () => void;
  onRejectCommand: () => void;
  codeFontSize?: number;
  lang?: Language;
}> = ({
  messages, pendingPatches, editDetails, onRequestEditsIds, revertedIds, onRevertEdits, onApproveAll, onRejectAll,
  pendingCommand, onApproveCommand, onRejectCommand, codeFontSize = 12, lang = 'en'
}) => {
  const t = translations[lang] || translations.en;
  const isFa = lang === 'fa';
  const scopeLabels: Record<ChangeScope, string> = {
    all: t.scopeAll,
    last: t.scopeLast,
    pending: t.scopePending
  };
  const [scope, setScope] = useState<ChangeScope>('all');
  const [scopeMenu, setScopeMenu] = useState(false);
  const [moreMenu, setMoreMenu] = useState(false);
  const scopeMount = useAnimatedMount(scopeMenu, 170);
  const moreMount = useAnimatedMount(moreMenu, 170);
  const [foldMode, setFoldMode] = useState<'auto' | 'open' | 'closed'>('auto');
  const [openFolds, setOpenFolds] = useState<Record<string, boolean>>({});
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);

  const [openFiles, setOpenFiles] = useState<Record<string, boolean>>({});
  const isFileOpen = (f: string) => Boolean(openFiles[f]);
  const toggleFile = (f: string) => setOpenFiles(prev => ({ ...prev, [f]: !prev[f] }));
  const scopeRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const revertedSet = useMemo(() => new Set(revertedIds), [revertedIds]);

  const { allEdits, lastEdits } = useMemo(() => {
    const all: ChangeEditRef[] = [];
    let last: ChangeEditRef[] = [];
    messages.forEach(m => {
      const refs = (m.edits || [])
        .filter(e => e.id != null)
        .map(e => ({ id: e.id as number, file: e.file, added: e.added || 0, deleted: e.deleted || 0 }));
      if (refs.length) { all.push(...refs); last = refs; }
    });
    return { allEdits: all, lastEdits: last };
  }, [messages]);

  const liveAll = useMemo(() => allEdits.filter(e => !revertedSet.has(e.id)), [allEdits, revertedSet]);
  const liveLast = useMemo(() => lastEdits.filter(e => !revertedSet.has(e.id)), [lastEdits, revertedSet]);
  const pendingRefs = useMemo<ChangeEditRef[]>(
    () => pendingPatches.filter(p => p.id != null).map(p => ({ id: p.id as number, file: p.file, added: p.added || 0, deleted: p.deleted || 0 })),
    [pendingPatches]
  );
  const scopeEdits = scope === 'pending' ? pendingRefs : scope === 'last' ? liveLast : liveAll;

  useEffect(() => {
    const missing = scopeEdits.filter(e => !editDetails[e.id]).map(e => e.id);
    if (missing.length && onRequestEditsIds) onRequestEditsIds(missing);
  }, [scope, scopeEdits, editDetails, onRequestEditsIds]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (scopeRef.current && !scopeRef.current.contains(e.target as Node)) setScopeMenu(false);
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setScopeMenu(false); setMoreMenu(false); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const totals = (list: ChangeEditRef[]) => list.reduce((acc, e) => ({ a: acc.a + e.added, d: acc.d + e.deleted }), { a: 0, d: 0 });
  const tAll = totals(liveAll);
  const tLast = totals(liveLast);
  const tPend = totals(pendingRefs);
  const tScope = totals(scopeEdits);
  const fileGroups = useMemo(() => {
    const map = new Map<string, ChangeEditRef[]>();
    for (const e of scopeEdits) {
      if (!map.has(e.file)) map.set(e.file, []);
      map.get(e.file)!.push(e);
    }
    return Array.from(map.entries());
  }, [scopeEdits]);

  const isFoldOpen = (key: string) => (foldMode === 'open' ? true : foldMode === 'closed' ? false : !!openFolds[key]);

  const lineRow = (it: DiffItem, key: string | number) => (
    <div key={key} style={{
      display: 'flex',
      background: it.kind === 'add' ? 'var(--diff-add)' : it.kind === 'del' ? 'var(--diff-del)' : 'transparent',
      borderLeft: it.kind === 'add' ? '3px solid var(--accent-green)' : it.kind === 'del' ? '3px solid var(--diff-del-text)' : '3px solid transparent'
    }}>
      <span style={{ width: 44, flexShrink: 0, textAlign: 'right', padding: '0 8px 0 0', color: 'var(--text-dim)', fontSize: 10.5, userSelect: 'none' }}>{it.num}</span>
      <span style={{ flex: 1, whiteSpace: 'pre-wrap', wordBreak: 'break-word', padding: '0 8px 0 4px', color: it.kind === 'add' ? 'var(--diff-add-text)' : it.kind === 'del' ? 'var(--diff-del-text)' : 'var(--text-muted)' }}>{it.text || ' '}</span>
    </div>
  );

  const scopeIcon = (s: ChangeScope) =>
    s === 'all' ? <FileText size={12} /> : s === 'last' ? <Diff size={12} /> : <RotateCw size={12} />;

  const scopeItem = (s: ChangeScope, label: string, tot: { a: number; d: number }) => (
    <div key={s} onClick={() => { setScope(s); setScopeMenu(false); }} className="dropdown-item" style={{ gap: 8, padding: '6px 8px' }}>
      <span style={{ color: 'var(--text-muted)', display: 'flex' }}>{scopeIcon(s)}</span>
      <span style={{ fontWeight: 600 }}>{label}</span>
      <span style={{ marginLeft: 'auto', display: 'flex', gap: 5, alignItems: 'center' }}>
        <span className="code-font" style={{ fontSize: 10.5, color: 'var(--diff-add-text)' }}>+{tot.a}</span>
        {tot.d > 0 && <span className="code-font" style={{ fontSize: 10.5, color: 'var(--diff-del-text)' }}>-{tot.d}</span>}
        {scope === s && <span style={{ color: 'var(--accent-green)', display: 'inline-flex' }}><MotionCheckMark size={11} /></span>}
      </span>
    </div>
  );

  const menuBox: React.CSSProperties = {
    position: 'absolute', top: '100%', left: 0, marginTop: 6,
    background: 'var(--bg-popover)', border: '1px solid var(--border-subtle)', borderRadius: 10,
    boxShadow: '0 12px 30px var(--shadow-heavy)', padding: 5, zIndex: 1200,
    display: 'flex', flexDirection: 'column', gap: 2
  };
  const menuItem: React.CSSProperties = { padding: '6px 9px', borderRadius: 6, cursor: 'pointer', fontSize: 12, color: 'var(--text-main)' };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', borderBottom: '1px solid var(--border-subtle)', flexShrink: 0 }}>
        <div style={{ position: 'relative' }} ref={scopeRef}>
          <button onClick={() => setScopeMenu(v => !v)} className="hover-bright" style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 7, color: 'var(--text-main)', fontSize: 11.5, padding: '4px 8px', cursor: 'pointer' }}>
            {scopeIcon(scope)}
            <span style={{ maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{scopeLabels[scope]}</span>
            <span className="code-font" style={{ fontSize: 10.5, color: 'var(--diff-add-text)' }}>+{tScope.a}</span>
            {tScope.d > 0 && <span className="code-font" style={{ fontSize: 10.5, color: 'var(--diff-del-text)' }}>-{tScope.d}</span>}
            <span className="mg-chevron-down" data-open={scopeMenu ? 'true' : 'false'}>
              <ChevronDown size={11} color="var(--text-dim)" />
            </span>
          </button>
          {scopeMount.mounted && (
            <div dir={isFa ? 'rtl' : 'ltr'} className="mg-popover" data-origin="top-start" data-state={scopeMount.visible ? 'open' : 'closed'} style={{ ...menuBox, width: 230 }}>
              {scopeItem('last', t.scopeLast, tLast)}
              {scopeItem('all', t.scopeAll, tAll)}
              {scopeItem('pending', t.scopePending, tPend)}
            </div>
          )}
        </div>
        <Tooltip content={t.gitNotConnected} position="bottom">
        <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text-dim)', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 7, padding: '4px 8px', opacity: 0.65, flexShrink: 0 }}>
          <GitBranch size={11} /> main
        </span>
        </Tooltip>
        <div style={{ position: 'relative' }} ref={moreRef}>
          <Tooltip content={t.viewOptionsTip} position="bottom" disabled={moreMenu}>
          <button onClick={() => setMoreMenu(v => !v)} className="mg-icon-btn" style={{ color: 'var(--text-dim)', padding: 4, borderRadius: 6 }}>
            <MoreHorizontal size={14} />
          </button>
          </Tooltip>
          {moreMount.mounted && (
            <div dir={isFa ? 'rtl' : 'ltr'} className="mg-popover" data-origin="top-start" data-state={moreMount.visible ? 'open' : 'closed'} style={{ ...menuBox, width: 185 }}>
              <div className="dropdown-item" style={menuItem} onClick={() => { setFoldMode('open'); setMoreMenu(false); }}>{t.expandAllHunks}</div>
              <div className="dropdown-item" style={menuItem} onClick={() => { setFoldMode('closed'); setMoreMenu(false); }}>{t.collapseAllHunks}</div>
              <div className="dropdown-item" style={menuItem} onClick={() => { setFoldMode('auto'); setOpenFolds({}); setMoreMenu(false); }}>{t.autoFoldDefault}</div>
            </div>
          )}
        </div>
        <div style={{ flex: 1 }} />
        {pendingRefs.length > 0 && (
          <button onClick={onRejectAll} className="hover-bright" style={{ background: 'transparent', border: '1px solid rgba(239,68,68,0.4)', color: 'var(--diff-del-text)', padding: '4px 10px', borderRadius: 7, cursor: 'pointer', fontSize: 11.5, fontWeight: 600, flexShrink: 0 }}>
            {t.rejectAll}
          </button>
        )}
        {selectedFiles.length > 0 ? (
          <button
            onClick={() => {
              const ids = scopeEdits.filter(e => selectedFiles.includes(e.file)).map(e => e.id);
              onRevertEdits(ids);
              setSelectedFiles([]);
            }}
            className="hover-bright mg-pop"
            style={{ background: '#ef4444', border: 'none', color: '#fff', padding: '4px 12px', borderRadius: 7, cursor: 'pointer', fontSize: 11.5, fontWeight: 700, flexShrink: 0 }}
          >
            {t.revertSelected(selectedFiles.length)}
          </button>
        ) : pendingRefs.length > 0 ? (
          <button onClick={onApproveAll} className="mg-btn-primary" style={{ background: 'var(--accent-green)', border: 'none', color: 'var(--on-accent)', padding: '4px 12px', borderRadius: 7, cursor: 'pointer', fontSize: 11.5, fontWeight: 700, flexShrink: 0 }}>
            {t.approveAll}
          </button>
        ) : (
          <button disabled style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', color: 'var(--text-dim)', padding: '4px 12px', borderRadius: 7, fontSize: 11.5, fontWeight: 600, cursor: 'default', flexShrink: 0 }}>
            {t.noPendingChangesBtn}
          </button>
        )}
      </div>

      <div style={{ flex: 1, overflowY: 'auto' }}>
        {pendingCommand && (
          <div dir={isFa ? 'rtl' : 'ltr'} className="mg-card-in" style={{
            margin: '12px 10px',
            padding: '12px 14px',
            background: 'rgba(245, 158, 11, 0.08)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            borderRadius: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 10
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Terminal size={14} color="var(--warn-text)" />
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--warn-text)' }}>
                {t.commandPendingLabel}
              </span>
            </div>
            <code className="code-font selectable-text" dir="ltr" style={{
              fontSize: 12,
              background: 'var(--bg-code)',
              padding: '8px 12px',
              borderRadius: 6,
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-main)',
              wordBreak: 'break-all',
              lineHeight: 1.6
            }}>
              $ {pendingCommand}
            </code>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={onApproveCommand}
                className="mg-btn-primary"
                style={{
                  flex: 1,
                  background: 'var(--accent-green)',
                  color: 'var(--on-accent)',
                  border: 'none',
                  borderRadius: 7,
                  padding: '8px 14px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
              >
                <Check size={13} /> {t.executeBtn}
              </button>
              <button
                onClick={onRejectCommand}
                className="hover-bright"
                style={{
                  flex: 1,
                  background: 'transparent',
                  color: 'var(--diff-del-text)',
                  border: '1px solid rgba(239, 68, 68, 0.4)',
                  borderRadius: 7,
                  padding: '8px 14px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
              >
                <X size={13} /> {t.rejectBtn}
              </button>
            </div>
          </div>
        )}

        {fileGroups.length === 0 ? (
          <div
            dir={isFa ? 'rtl' : 'ltr'}
            style={{
              padding: pendingCommand ? '16px 12px' : '40px 16px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              color: 'var(--text-dim)',
              fontSize: 12,
              textAlign: 'center'
            }}
          >
            {!pendingCommand && <Diff size={22} style={{ opacity: 0.3 }} />}
            <span>
              {scope === 'pending'
                ? t.emptyPendingChanges
                : scope === 'last'
                  ? t.emptyLastTurnChanges
                  : t.emptyAllChanges}
            </span>
          </div>
        ) : (
          fileGroups.map(([file, edits]) => {
            const added = edits.reduce((s, e) => s + e.added, 0);
            const deleted = edits.reduce((s, e) => s + e.deleted, 0);
            const ids = edits.map(e => e.id);
            const isSel = selectedFiles.includes(file);
            const isOpen = isFileOpen(file);
            return (
              <div key={file} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <div
                  onClick={() => toggleFile(file)}
                  className="hover-bright"
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', background: 'var(--bg-card)', position: 'sticky', top: 0, zIndex: 2, borderBottom: '1px solid var(--border-subtle)', cursor: 'pointer' }}
                >
                  <span dir="ltr" className="mg-chevron" data-open={isOpen ? 'true' : 'false'} style={{ color: 'var(--text-dim)', flexShrink: 0 }}>
                    <ChevronRight size={12} />
                  </span>
                  <span className="code-font" style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--warn-text)', background: 'rgba(250,204,21,0.12)', border: '1px solid rgba(250,204,21,0.25)', borderRadius: 4, padding: '1px 4px', flexShrink: 0 }}>{extBadge(file)}</span>
                  <span className="code-font selectable-text" style={{ fontSize: 11.5, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file}</span>
                  <span className="code-font" style={{ fontSize: 11, color: 'var(--diff-add-text)', flexShrink: 0 }}>+{added}</span>
                  {deleted > 0 && <span className="code-font" style={{ fontSize: 11, color: 'var(--diff-del-text)', flexShrink: 0 }}>-{deleted}</span>}
                  <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    {scope !== 'pending' && (
                      <>
                        <Tooltip content={t.revertFileTip} position="top">
                        <button className="mg-icon-btn" onClick={(e) => { e.stopPropagation(); onRevertEdits(ids); }} style={{ color: 'var(--text-dim)', padding: 3, borderRadius: 5 }}>
                          <RotateCcw size={12} />
                        </button>
                        </Tooltip>
                        <Tooltip content={t.selectBulkRevertTip} position="top">
                        <input
                          type="checkbox"
                          checked={isSel}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => setSelectedFiles(prev => (isSel ? prev.filter(f => f !== file) : [...prev, file]))}
                          style={{ width: 13, height: 13, accentColor: 'var(--accent-green)', cursor: 'pointer' }}
                        />
                        </Tooltip>
                      </>
                    )}
                  </span>
                </div>
                <CollapsibleBlock open={isOpen} durationMs={220}>
                  {edits.map(e => {
                    const d = editDetails[e.id];
                    if (!d) return <div key={e.id} style={{ padding: '6px 12px', fontSize: 11, color: 'var(--text-dim)' }}>{t.loadingDiff}</div>;
                    const segs = buildSegments(numberDiff(d.diff), file, e.id);
                    return (
                      <div key={e.id} className="code-font selectable-text" style={{ fontSize: Math.max(10, codeFontSize - 1), lineHeight: 1.6 }}>
                        {segs.length === 0 ? (
                          <div dir={isFa ? 'rtl' : 'ltr'} style={{ padding: '6px 12px', fontSize: 11, color: 'var(--text-dim)' }}>
                            {d.isNew ? t.emptyFileCreated : t.noLineChanges}
                          </div>
                        ) : segs.map((seg, si) =>
                          seg.type === 'fold' ? (
                            isFoldOpen(seg.key) ? (
                              <div key={seg.key} className="mg-tab-pane-fade">{seg.items.map((it, ii) => lineRow(it, ii))}</div>
                            ) : (
                              <Tooltip key={seg.key} content={t.expandHiddenLinesTip} position="top">
                              <button
                                onClick={() => setOpenFolds(prev => ({ ...prev, [seg.key]: true }))}
                                className="hover-bright"
                                style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', background: 'var(--bg-surface)', border: 'none', borderTop: '1px solid var(--border-subtle)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-dim)', fontSize: 10.5, padding: '3px 10px', cursor: 'pointer' }}
                              >
                                <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 0.7 }}>
                                  <ChevronDown size={9} style={{ transform: 'rotate(180deg)' }} />
                                  <ChevronDown size={9} />
                                </span>
                                <span>{t.unmodifiedLines(seg.count)}</span>
                              </button>
                              </Tooltip>
                            )
                          ) : (
                            <div key={si}>{seg.items.map((it, ii) => lineRow(it, ii))}</div>
                          )
                        )}
                        {d.truncated && (
                          <div dir={isFa ? 'rtl' : 'ltr'} style={{ padding: '4px 12px', fontSize: 10.5, color: 'var(--text-dim)', borderTop: '1px solid var(--border-subtle)' }}>
                            {t.diffTruncated}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  </CollapsibleBlock>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

function useCallbackSafe<T extends (...args: any[]) => any>(fn: T): T {
  const ref = useRef<T>(fn);
  ref.current = fn;
  return React.useCallback(((...args: any[]) => ref.current(...args)) as T, []);
}

interface TermLine { type: 'out' | 'err' | 'echo' | 'sys'; text?: string; cwd?: string; command?: string; }
const termLineColor = (text: string): string => {
  if (/^Mode\s+LastWriteTime/i.test(text)) return 'var(--term-head)';
  if (/^-{4,}(\s+-{4,})+\s*$/.test(text)) return 'var(--term-head)';
  if (/^d[-a-z]{2,}-/i.test(text)) return 'var(--term-dir)';
  return 'var(--text-main)';
};
const termIconBtn: React.CSSProperties = { color: 'var(--text-dim)', padding: 4, borderRadius: 5 };
const TermPrompt: React.FC<{ cwd: string; command?: string; caret?: boolean }> = ({ cwd, command, caret }) => (
  <span>
    <span style={{ color: 'var(--term-prompt)', fontWeight: 600 }}>PS {cwd}&gt; </span>
    <span style={{ color: 'var(--term-cmd)' }}>{command ?? ''}</span>
    {caret && <span className="term-block-caret" />}
  </span>
);
const LiveTerminalPanel: React.FC<{
  lines: TermLine[];
  cwd: string;
  onInput: (t: string) => void;
  onInterrupt: () => void;
  onRestart: () => void;
  codeFontSize?: number;
  lang?: Language;
}> = ({ lines, cwd, onInput, onInterrupt, onRestart, codeFontSize = 12, lang = 'en' }) => {
  const t = translations[lang] || translations.en;
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const scrollRef = useRef<HTMLDivElement>(null);

  const focusTerminal = () => {
    scrollRef.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      focusTerminal();
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [lines, input]);
  const submit = () => {
    onInput(input);
    if (input.trim()) setHistory(prev => [...prev.slice(-99), input]);
    setHistIdx(-1);
    setInput('');
  };
  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); submit(); return; }
    if (e.key === 'c' && e.ctrlKey) { e.preventDefault(); onInterrupt(); setInput(''); return; }
    if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); onInput('cls'); return; }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length) { const idx = histIdx === -1 ? history.length - 1 : Math.max(0, histIdx - 1); setHistIdx(idx); setInput(history[idx]); }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx !== -1) { const idx = histIdx + 1; if (idx >= history.length) { setHistIdx(-1); setInput(''); } else { setHistIdx(idx); setInput(history[idx]); } }
      return;
    }
    if (e.key === 'Backspace') { e.preventDefault(); setInput(p => p.slice(0, -1)); return; }
    if (e.key === 'Escape') { setInput(''); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); setInput(p => p + e.key); }
  };
  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const txt = e.clipboardData.getData('text').replace(/\r?\n/g, ' ');
    setInput(p => p + txt);
  };
  return (
    <div
      onClick={focusTerminal}
      style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--bg-editor)', cursor: 'text' }}
    >
      <div style={{ height: 34, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 10px', borderBottom: '1px solid var(--border-subtle)' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, minWidth: 0 }}>
          <Terminal size={12} style={{ flexShrink: 0, color: 'var(--accent-green)' }} /> powershell
          <span className="code-font" dir="ltr" style={{ color: 'var(--text-dim)', fontWeight: 400, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cwd}</span>
        </span>
        <span style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
          <Tooltip content={t.clearTerminalTip} position="bottom"><button className="mg-icon-btn" onClick={(e) => { e.stopPropagation(); onInput('cls'); focusTerminal(); }} style={termIconBtn}><Trash2 size={12} /></button></Tooltip>
          <Tooltip content={t.restartShellTip} position="bottom"><button className="mg-icon-btn" onClick={(e) => { e.stopPropagation(); onRestart(); focusTerminal(); }} style={termIconBtn}><RotateCw size={12} /></button></Tooltip>
        </span>
      </div>
      <div
        ref={scrollRef}
        tabIndex={0}
        autoFocus
        onKeyDown={handleKey}
        onPaste={handlePaste}
        className="code-font selectable-text"
        style={{ flex: 1, overflowY: 'auto', padding: '8px 12px', fontSize: codeFontSize, lineHeight: 1.7, outline: 'none', cursor: 'text' }}
      >
        {lines.map((l, i) => {
          if (l.type === 'echo') return <div key={i} style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}><TermPrompt cwd={l.cwd || ''} command={l.command} /></div>;
          if (l.type === 'sys') return <div key={i} style={{ color: 'var(--text-dim)', fontStyle: 'italic' }}>{l.text}</div>;
          return <div key={i} style={{ color: l.type === 'err' ? 'var(--diff-del-text)' : termLineColor(l.text || ''), whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{l.text || ' '}</div>;
        })}
        <div style={{ whiteSpace: 'pre-wrap' }}><TermPrompt cwd={cwd} command={input} caret /></div>
      </div>
    </div>
  );
};

export const InspectorDrawer: React.FC<InspectorDrawerProps> = ({
  tab, suspended = false, openTabs = [], onSelectTab, onCloseTab, onAddTab,
  pendingPatches, editDetails = {}, onRequestEditsIds, messages, revertedIds, onRevertEdits, fileTree, selectedFileName, selectedFileContent,
  onClose, onApprovePatch, onRejectPatch, onOpenFile,
  pendingCommand, onApproveCommand, onRejectCommand, lang = 'en',
  termLines, termCwd, onTerminalInput, onTerminalInterrupt, onTerminalRestart,
  theme = 'dark', codeFontSize = 12, codeWordWrap = false,
  repoName = 'Workspace', activeWorkspace = '', onRefreshFiles,
  fileMetaMap, onSaveFile, onCreateItem, onRenameItem, onDeleteItem
}) => {
  const [width, setWidth] = useState(440);
  const [isResizing, setIsResizing] = useState(false);
  const isOpen = Boolean(tab) && !suspended;
  const { mounted, visible } = useAnimatedMount(isOpen, 240);
  const [addMenuPos, setAddMenuPos] = useState<{ top: number; left: number } | null>(null);
  const lastMenuPosRef = useRef<{ top: number; left: number }>({ top: 46, left: 200 });
  if (addMenuPos) lastMenuPosRef.current = addMenuPos;

  const plusBtnRef = useRef<HTMLButtonElement>(null);
  const prevOpenRef = useRef(isOpen);
  const resizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const t = translations[lang] || translations.en;
  const panelTabs = getPanelTabs(t);

  const suspendBrowserDuringDrawerMotion = () => {
    if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
    embeddedBrowser.beginResize();
    resizeTimerRef.current = setTimeout(() => {
      embeddedBrowser.endResize();
      window.dispatchEvent(new Event('resize'));
    }, 270);
  };

  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      suspendBrowserDuringDrawerMotion();
    }
    prevOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (addMenuPos) {
      embeddedBrowser.beginResize();
      return;
    }
    const timer = setTimeout(() => {
      embeddedBrowser.endResize();
      window.dispatchEvent(new Event('resize'));
    }, 185);
    return () => clearTimeout(timer);
  }, [addMenuPos]);

  useEffect(() => {
    if (tab === 'changes' && pendingPatches.length && onRequestEditsIds) {
      const missing = pendingPatches.filter(p => p.id != null && !editDetails[p.id]).map(p => p.id);
      if (missing.length) onRequestEditsIds(missing);
    }
  }, [tab, pendingPatches, editDetails, onRequestEditsIds]);

  const startDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
    embeddedBrowser.beginResize();
    const onMove = (ev: MouseEvent) => {
      const w = window.innerWidth - ev.clientX;
      setWidth(Math.min(Math.max(w, 380), Math.round(window.innerWidth * 0.85)));
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      setIsResizing(false);
      embeddedBrowser.endResize();
      window.dispatchEvent(new Event('resize'));
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  useEffect(() => {
    if (tab !== 'browser' || !isOpen) {
      embeddedBrowser.hide();
    }
    return () => {
      embeddedBrowser.hide();
    };
  }, [tab, isOpen]);

  if (!mounted) return null;
  const currentTab = tab || (openTabs[openTabs.length - 1] ?? 'browser');
  const tabs: PanelKey[] = tab && !openTabs.includes(tab) ? [...openTabs, tab] : openTabs.length ? openTabs : [currentTab];

  return (
    <aside
      className={`mg-drawer-right ${isResizing ? 'is-resizing' : ''}`}
      data-state={visible ? 'open' : 'closed'}
      aria-hidden={!visible}
      style={{
        width: visible ? width : 0,
        minWidth: visible ? width : 0,
        opacity: visible ? 1 : 0,
        borderLeft: visible ? '1px solid var(--border-subtle)' : '0px solid transparent',
        background: 'var(--bg-topbar)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        position: 'relative'
      }}
    >
      <div className="mg-drawer-right-inner" style={{ width, minWidth: width }}>
        <Tooltip content={t.dragToResize} position="left"><div onMouseDown={startDrag} className="mg-resize-handle" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, cursor: 'col-resize', zIndex: 10 }} /></Tooltip>

        <div style={{ height: 40, borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 8px 0 10px', flexShrink: 0, gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2, flex: 1, minWidth: 0, overflow: 'hidden' }}>
            {tabs.map(k => {
              const def = panelTabs.find(p => p.key === k)!;
              const active = k === tab;
              return (
                <div
                  key={k}
                  onClick={() => onSelectTab(k)}
                  className="mg-tab-pill"
                  data-active={active ? 'true' : 'false'}
                  style={{ color: active ? 'var(--text-main)' : 'var(--text-muted)' }}
                >
                  {def.icon}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{def.label}</span>
                  <Tooltip content={t.closeTabTip} position="top">
                  <span
                    onClick={(e) => { e.stopPropagation(); onCloseTab(k); }}
                    className="mg-icon-btn"
                    style={{ color: 'var(--text-dim)', fontSize: 10, padding: '1px 3px', flexShrink: 0 }}
                  >✕</span>
                  </Tooltip>
                </div>
              );
            })}
            <Tooltip content={t.openPanelMenuTip} position="top" disabled={Boolean(addMenuPos)}>
            <button
              ref={plusBtnRef}
              onClick={(e) => {
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setAddMenuPos(cur => (cur ? null : { top: r.bottom + 6, left: Math.max(8, Math.min(r.left - 4, window.innerWidth - 292)) }));
              }}
              className="mg-plus-btn"
              data-open={Boolean(addMenuPos) ? 'true' : 'false'}
              style={{
                background: addMenuPos ? 'var(--bg-surface-hover)' : 'transparent',
                border: 'none',
                color: addMenuPos ? 'var(--text-main)' : 'var(--text-dim)',
                cursor: 'pointer', display: 'flex', padding: 4, borderRadius: 6, flexShrink: 0
              }}
            >
              <Plus size={13} />
            </button>
            </Tooltip>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
            <Tooltip content={width > 500 ? t.restorePanelWidthTip : t.expandPanelTip} position="top">
            <button
              onClick={() => {
                suspendBrowserDuringDrawerMotion();
                setWidth(w => w > 500 ? 440 : Math.round(window.innerWidth * 0.62));
              }}
              className="mg-icon-btn"
              style={{ color: 'var(--text-dim)', padding: 4 }}
            >
              {width > 500 ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
            </Tooltip>
            <Tooltip content={t.collapsePanelTip} position="top">
            <button onClick={onClose} className="mg-icon-btn" style={{ color: 'var(--accent-green)', padding: 4 }}>
              <PanelRight size={13} />
            </button>
            </Tooltip>
          </div>
        </div>

        <div className={currentTab === 'browser' ? 'mg-tab-pane-fade' : 'mg-tab-pane'} key={currentTab} style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {currentTab === 'changes' && (
            <ChangesPanel
              messages={messages}
              pendingPatches={pendingPatches}
              editDetails={editDetails}
              onRequestEditsIds={onRequestEditsIds}
              revertedIds={revertedIds}
              onRevertEdits={onRevertEdits}
              onApproveAll={onApprovePatch}
              onRejectAll={onRejectPatch}
              pendingCommand={pendingCommand}
              onApproveCommand={onApproveCommand}
              onRejectCommand={onRejectCommand}
              codeFontSize={codeFontSize}
              lang={lang}
            />
          )}
          {currentTab === 'browser' && <BrowserPanel active={isOpen && tab === 'browser'} lang={lang} />}
          {currentTab === 'terminal' && (
            <LiveTerminalPanel lines={termLines} cwd={termCwd} onInput={onTerminalInput} onInterrupt={onTerminalInterrupt} onRestart={onTerminalRestart} codeFontSize={codeFontSize} lang={lang} />
          )}
          {currentTab === 'files' && (
            <FilesPanel
              fileTree={fileTree}
              selectedFileName={selectedFileName}
              selectedFileContent={selectedFileContent}
              repoName={repoName}
              activeWorkspace={activeWorkspace}
              onOpenFile={onOpenFile}
              onRefreshFiles={onRefreshFiles}
              fileMetaMap={fileMetaMap}
              onSaveFile={onSaveFile}
              onCreateItem={onCreateItem}
              onRenameItem={onRenameItem}
              onDeleteItem={onDeleteItem}
              theme={theme}
              codeFontSize={codeFontSize}
              codeWordWrap={codeWordWrap}
              lang={lang}
            />
          )}
        </div>

        <PanelAddMenu
          open={Boolean(addMenuPos)}
          pos={addMenuPos || lastMenuPosRef.current}
          anchorRef={plusBtnRef}
          openTabs={openTabs}
          fileTree={fileTree}
          onAddTab={onAddTab}
          onOpenFile={onOpenFile}
          onOpenUrl={(q) => { onAddTab('browser'); embeddedBrowser.navigate(q); }}
          onClose={() => setAddMenuPos(null)}
          lang={lang}
        />
      </div>
    </aside>
  );
};
