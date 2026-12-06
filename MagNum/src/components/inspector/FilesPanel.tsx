import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  PanelRight,
  Pencil,
  RotateCw,
  Save,
  Search,
  Trash2,
  X
} from 'lucide-react';
import { FileNode, FileContentMeta } from '../../types';
import { getFileLanguage } from '../../utils/language';
import { Language, translations } from '../../i18n/translations';
import { CollapsibleBlock } from '../shared/CollapsibleBlock';

interface FilesPanelProps {
  fileTree: FileNode[];
  selectedFileName: string;
  selectedFileContent: string | null;
  fileMetaMap?: Record<string, FileContentMeta>;
  repoName: string;
  activeWorkspace?: string;
  onOpenFile: (filename: string) => void;
  onRefreshFiles?: () => void;
  onSaveFile?: (filename: string, content: string) => Promise<{ ok: boolean; error?: string }>;
  onCreateItem?: (filename: string, isDir: boolean) => Promise<{ ok: boolean; error?: string }>;
  onRenameItem?: (oldPath: string, newPath: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteItem?: (filename: string) => Promise<{ ok: boolean; error?: string }>;
  theme?: 'dark' | 'light';
  codeFontSize?: number;
  codeWordWrap?: boolean;
  lang?: Language;
}

let themesDefined = false;
function defineCursorThemes(monaco: any) {
  if (themesDefined || !monaco?.editor?.defineTheme) return;
  themesDefined = true;

  monaco.editor.defineTheme('magnum-cursor-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: '', foreground: 'e4e4e7' },
      { token: 'comment', foreground: '6a9955', fontStyle: 'italic' },
      { token: 'keyword', foreground: '569cd6' },
      { token: 'keyword.control', foreground: 'c586c0' },
      { token: 'keyword.operator', foreground: 'd4d4d4' },
      { token: 'storage', foreground: '569cd6' },
      { token: 'storage.type', foreground: '569cd6' },
      { token: 'string', foreground: 'ce9178' },
      { token: 'string.escape', foreground: 'd7ba7d' },
      { token: 'number', foreground: 'b5cea8' },
      { token: 'constant', foreground: '4fc1ff' },
      { token: 'type', foreground: '4ec9b0' },
      { token: 'type.identifier', foreground: '4ec9b0' },
      { token: 'entity.name.type', foreground: '4ec9b0' },
      { token: 'entity.name.function', foreground: 'dcdcaa' },
      { token: 'support.function', foreground: 'dcdcaa' },
      { token: 'variable', foreground: '9cdcfe' },
      { token: 'identifier', foreground: '9cdcfe' },
      { token: 'delimiter', foreground: 'd4d4d4' },
      { token: 'delimiter.bracket', foreground: 'ffd700' },
      { token: 'tag', foreground: '569cd6' },
      { token: 'attribute.name', foreground: '9cdcfe' },
      { token: 'attribute.value', foreground: 'ce9178' },
      { token: 'string.key.json', foreground: '9cdcfe' },
      { token: 'string.value.json', foreground: 'ce9178' }
    ],
    colors: {
      'editor.background': '#0d0f13',
      'editor.foreground': '#e4e4e7',
      'editorGutter.background': '#0d0f13',
      'editorLineNumber.foreground': '#4b5563',
      'editorLineNumber.activeForeground': '#d1d5db',
      'editor.lineHighlightBackground': '#161a22',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#10b98130',
      'editor.inactiveSelectionBackground': '#10b9811a',
      'editorIndentGuide.background1': '#ffffff0e',
      'editorIndentGuide.activeBackground1': '#ffffff24',
      'editorWidget.background': '#161922',
      'editorWidget.border': '#ffffff14',
      'scrollbar.shadow': '#00000000',
      'scrollbarSlider.background': '#ffffff18',
      'scrollbarSlider.hoverBackground': '#ffffff2e',
      'scrollbarSlider.activeBackground': '#ffffff40'
    }
  });

  monaco.editor.defineTheme('magnum-cursor-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: '', foreground: '1f2328' },
      { token: 'comment', foreground: '008000', fontStyle: 'italic' },
      { token: 'keyword', foreground: '0000ff' },
      { token: 'keyword.control', foreground: 'af00db' },
      { token: 'storage', foreground: '0000ff' },
      { token: 'string', foreground: 'a31515' },
      { token: 'number', foreground: '098658' },
      { token: 'constant', foreground: '0070c1' },
      { token: 'type', foreground: '267f99' },
      { token: 'type.identifier', foreground: '267f99' },
      { token: 'entity.name.function', foreground: '795e26' },
      { token: 'support.function', foreground: '795e26' },
      { token: 'variable', foreground: '001080' },
      { token: 'identifier', foreground: '001080' },
      { token: 'tag', foreground: '800000' },
      { token: 'attribute.name', foreground: 'e50000' },
      { token: 'attribute.value', foreground: '0000ff' },
      { token: 'string.key.json', foreground: '0451a5' },
      { token: 'string.value.json', foreground: 'a31515' }
    ],
    colors: {
      'editor.background': '#ffffff',
      'editor.foreground': '#1f2328',
      'editorGutter.background': '#ffffff',
      'editorLineNumber.foreground': '#9ca3af',
      'editorLineNumber.activeForeground': '#111827',
      'editor.lineHighlightBackground': '#f4f6f5',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#05966924',
      'editor.inactiveSelectionBackground': '#05966914',
      'editorIndentGuide.background1': '#0f171410',
      'editorIndentGuide.activeBackground1': '#0f171426',
      'editorWidget.background': '#ffffff',
      'editorWidget.border': '#0f17141a',
      'scrollbar.shadow': '#00000000',
      'scrollbarSlider.background': '#00000018',
      'scrollbarSlider.hoverBackground': '#0000002d',
      'scrollbarSlider.activeBackground': '#00000040'
    }
  });
}

const badgeStyle = (color: string, size = 9): React.CSSProperties => ({
  width: 16,
  height: 15,
  flexShrink: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontFamily: "'JetBrains Mono', Consolas, monospace",
  fontSize: size,
  fontWeight: 800,
  letterSpacing: -0.4,
  color,
  lineHeight: 1,
  userSelect: 'none'
});

const FileTypeIcon: React.FC<{ filename: string; theme?: 'dark' | 'light' }> = ({ filename, theme = 'dark' }) => {
  const base = (filename.split(/[\\/]/).pop() || '').toLowerCase();
  const ext = base.includes('.') ? base.split('.').pop() || '' : '';
  const isLight = theme === 'light';

  if (base === '.env' || base.startsWith('.env.')) {
    return <span style={badgeStyle(isLight ? '#a16207' : '#facc15', 8.5)}>ENV</span>;
  }
  if (base === '.gitignore' || base === '.gitattributes') {
    return <span style={badgeStyle('#f97316', 9)}>GIT</span>;
  }

  switch (ext) {
    case 'js':
    case 'mjs':
    case 'cjs':
      return <span style={badgeStyle(isLight ? '#b45309' : '#facc15', 9.5)}>JS</span>;
    case 'jsx':
      return <span style={badgeStyle(isLight ? '#0284c7' : '#38bdf8', 8)}>JSX</span>;
    case 'ts':
    case 'mts':
    case 'cts':
      return <span style={badgeStyle(isLight ? '#2563eb' : '#60a5fa', 9.5)}>TS</span>;
    case 'tsx':
      return <span style={badgeStyle(isLight ? '#0891b2' : '#22d3ee', 8)}>TSX</span>;
    case 'json':
    case 'jsonc':
      return <span style={badgeStyle(isLight ? '#b45309' : '#fbbf24', 10)}>{'{}'}</span>;
    case 'css':
    case 'scss':
    case 'sass':
    case 'less':
      return <span style={badgeStyle(isLight ? '#0284c7' : '#38bdf8', 11)}>#</span>;
    case 'html':
    case 'htm':
      return <span style={badgeStyle(isLight ? '#ea580c' : '#fb923c', 9.5)}>{'<>' }</span>;
    case 'rs':
      return <span style={badgeStyle(isLight ? '#c2410c' : '#f97316', 9)}>RS</span>;
    case 'go':
      return <span style={badgeStyle(isLight ? '#0891b2' : '#22d3ee', 9)}>GO</span>;
    case 'py':
      return (
        <svg width="14" height="14" viewBox="0 0 16 16" style={{ flexShrink: 0 }} aria-hidden="true">
          <path d="M8 1.5c-2.5 0-2.3 1.1-2.3 1.1v1.2h2.4v.4H4.6S2.5 4 2.5 6.8s1.8 2.7 1.8 2.7h1.1V8.2s-.1-1.8 1.8-1.8h2.5s1.6 0 1.6-1.6V2.9s.2-1.4-3.3-1.4zm-1.2.8a.45.45 0 110 .9.45.45 0 010-.9z" fill="#3b82f6" />
          <path d="M8 14.5c2.5 0 2.3-1.1 2.3-1.1v-1.2H7.9v-.4h3.5s2.1.2 2.1-2.6-1.8-2.7-1.8-2.7h-1.1v1.3s.1 1.8-1.8 1.8H6.3s-1.6 0-1.6 1.6v1.9s-.2 1.4 3.3 1.4zm1.2-.8a.45.45 0 110-.9.45.45 0 010 .9z" fill="#eab308" />
        </svg>
      );
    case 'md':
    case 'mdx':
      return <span style={badgeStyle(isLight ? '#475569' : '#94a3b8', 9)}>MD</span>;
    case 'yml':
    case 'yaml':
    case 'toml':
      return <span style={badgeStyle(isLight ? '#db2777' : '#f472b6', 10)}>!</span>;
    case 'sql':
      return <span style={badgeStyle(isLight ? '#d97706' : '#fbbf24', 8.5)}>SQL</span>;
    case 'sh':
    case 'ps1':
    case 'bat':
    case 'cmd':
      return <span style={badgeStyle(isLight ? '#059669' : '#34d399', 9.5)}>&gt;_</span>;
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'gif':
    case 'webp':
    case 'svg':
    case 'ico':
    case 'bmp':
      return <ImageIcon size={13} color={isLight ? '#7c3aed' : '#c084fc'} style={{ flexShrink: 0, width: 16 }} />;
    default:
      return <FileText size={13} color="var(--text-dim)" style={{ flexShrink: 0, width: 16 }} />;
  }
};

const CollapseFoldersIcon: React.FC = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 12l4-3.5L12 12" />
    <path d="M4 4l4 3.5L12 4" />
  </svg>
);

const WordWrapIcon: React.FC = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 4h12" />
    <path d="M2 8h9a2.5 2.5 0 010 5H8" />
    <path d="M9.5 11.2L7.7 13l1.8 1.8" />
    <path d="M2 12h3" />
  </svg>
);

function sortNodes(nodes: FileNode[]): FileNode[] {
  return [...nodes].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
}

function filterTree(nodes: FileNode[], query: string): FileNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const out: FileNode[] = [];
  for (const n of nodes) {
    if (n.isDir) {
      const children = filterTree(n.children || [], q);
      if (n.name.toLowerCase().includes(q) || children.length > 0) {
        out.push({ ...n, children });
      }
    } else if (n.name.toLowerCase().includes(q) || n.relPath.toLowerCase().includes(q)) {
      out.push(n);
    }
  }
  return out;
}

import { Tooltip } from '../shared/Tooltip';

const ExplorerNode: React.FC<{
  node: FileNode;
  depth: number;
  selected: string;
  expandedDirs: Record<string, boolean>;
  forceExpand: boolean;
  onToggleDir: (relPath: string) => void;
  onOpen: (relPath: string) => void;
  onContextMenu: (e: React.MouseEvent, node: FileNode) => void;
  theme?: 'dark' | 'light';
}> = ({ node, depth, selected, expandedDirs, forceExpand, onToggleDir, onOpen, onContextMenu, theme }) => {
  const isOpen = node.isDir ? (forceExpand || Boolean(expandedDirs[node.relPath])) : false;
  const isSelected = !node.isDir && selected === node.relPath;
  const sortedChildren = useMemo(
    () => (node.isDir && node.children ? sortNodes(node.children) : []),
    [node.isDir, node.children]
  );

  return (
    <div style={{ position: 'relative' }}>
      <Tooltip content={node.relPath} position="left">
      <div
        onClick={() => (node.isDir ? onToggleDir(node.relPath) : onOpen(node.relPath))}
        onContextMenu={(e) => onContextMenu(e, node)}
        className="hover-bright"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          height: 24,
          paddingLeft: 8 + depth * 12,
          paddingRight: 8,
          borderRadius: 5,
          margin: '0 4px',
          cursor: 'pointer',
          fontSize: 12,
          color: isSelected ? 'var(--text-main)' : node.isDir ? 'var(--text-main)' : 'var(--text-muted)',
          fontWeight: isSelected ? 600 : 400,
          background: isSelected ? 'var(--accent-green-dim)' : 'transparent',
          boxShadow: isSelected ? 'inset 2px 0 0 var(--accent-green)' : 'none',
          transition: 'background-color 0.14s ease, color 0.14s ease'
        }}
      >
        {node.isDir ? (
          <>
            <span
              className="mg-chevron"
              data-open={isOpen ? 'true' : 'false'}
              style={{ color: 'var(--text-dim)', width: 12, flexShrink: 0 }}
            >
              <ChevronRight size={12} />
            </span>
            {isOpen ? (
              <FolderOpen size={13} color="var(--accent-green)" style={{ flexShrink: 0, opacity: 0.85 }} />
            ) : (
              <Folder size={13} color="var(--text-dim)" style={{ flexShrink: 0 }} />
            )}
          </>
        ) : (
          <>
            <span style={{ width: 6, flexShrink: 0 }} />
            <FileTypeIcon filename={node.name} theme={theme} />
          </>
        )}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
          {node.name}
        </span>
      </div>
      </Tooltip>

      {node.isDir && (
        <CollapsibleBlock open={isOpen} durationMs={180}>
          <div style={{ position: 'relative' }}>
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 17 + depth * 12,
                top: 0,
                bottom: 0,
                width: 1,
                background: 'var(--border-subtle)',
                pointerEvents: 'none'
              }}
            />
            {sortedChildren.map((c) => (
              <ExplorerNode
                key={c.relPath}
                node={c}
                depth={depth + 1}
                selected={selected}
                expandedDirs={expandedDirs}
                forceExpand={forceExpand}
                onToggleDir={onToggleDir}
                onOpen={onOpen}
                onContextMenu={onContextMenu}
                theme={theme}
              />
            ))}
          </div>
        </CollapsibleBlock>
      )}
    </div>
  );
};

export const FilesPanel: React.FC<FilesPanelProps> = ({
  fileTree,
  selectedFileName,
  selectedFileContent,
  fileMetaMap,
  repoName,
  activeWorkspace = '',
  onOpenFile,
  onRefreshFiles,
  onSaveFile,
  onCreateItem,
  onRenameItem,
  onDeleteItem,
  theme = 'dark',
  codeFontSize = 12,
  codeWordWrap = false,
  lang = 'en'
}) => {
  const t = translations[lang];
  const isFa = lang === 'fa';

  const [openFiles, setOpenFiles] = useState<string[]>(() => (selectedFileName ? [selectedFileName] : []));
  const [activeFile, setActiveFile] = useState<string>(selectedFileName || '');
  const [fileCache, setFileCache] = useState<Record<string, string>>(() =>
    selectedFileName && selectedFileContent !== null ? { [selectedFileName]: selectedFileContent } : {}
  );
  const [history, setHistory] = useState<string[]>(() => (selectedFileName ? [selectedFileName] : []));
  const [histIdx, setHistIdx] = useState<number>(selectedFileName ? 0 : -1);

  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});
  const [showExplorer, setShowExplorer] = useState(true);
  const [showFilter, setShowFilter] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [wrapOverride, setWrapOverride] = useState(codeWordWrap);
  const [copied, setCopied] = useState(false);
  const [explorerWidth, setExplorerWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('magnum_files_explorer_w'));
    return Number.isFinite(saved) && saved >= 140 && saved <= 340 ? saved : 205;
  });

  const filterInputRef = useRef<HTMLInputElement>(null);
  const prevWorkspaceRef = useRef(activeWorkspace);

  useEffect(() => {
    setWrapOverride(codeWordWrap);
  }, [codeWordWrap]);

  useEffect(() => {
    if (prevWorkspaceRef.current !== activeWorkspace) {
      prevWorkspaceRef.current = activeWorkspace;
      setOpenFiles([]);
      setActiveFile('');
      setFileCache({});
      setHistory([]);
      setHistIdx(-1);
      setExpandedDirs({});
      setFilterQuery('');
    }
  }, [activeWorkspace]);

  const expandAncestors = (filePath: string) => {
    const parts = filePath.split(/[\\/]/).filter(Boolean);
    if (parts.length <= 1) return;
    setExpandedDirs((prev) => {
      const next = { ...prev };
      let acc = '';
      for (let i = 0; i < parts.length - 1; i++) {
        acc = acc ? `${acc}/${parts[i]}` : parts[i];
        next[acc] = true;
      }
      return next;
    });
  };

  useEffect(() => {
    if (!selectedFileName) return;
    setOpenFiles((prev) => (prev.includes(selectedFileName) ? prev : [...prev, selectedFileName]));
    setActiveFile(selectedFileName);
    expandAncestors(selectedFileName);
    if (selectedFileContent !== null) {
      setFileCache((prev) => ({ ...prev, [selectedFileName]: selectedFileContent }));
    }
    setHistory((prev) => {
      if (prev[histIdx] === selectedFileName) return prev;
      const sliced = prev.slice(0, histIdx + 1);
      if (sliced[sliced.length - 1] === selectedFileName) return sliced;
      const next = [...sliced, selectedFileName].slice(-40);
      setHistIdx(next.length - 1);
      return next;
    });
  }, [selectedFileName, selectedFileContent]);

  const [draftContent, setDraftContent] = useState<Record<string, string>>({});
  const [savedContent, setSavedContent] = useState<Record<string, string>>({});
  const [autoSave, setAutoSave] = useState<boolean>(() => localStorage.getItem('magnum_files_autosave') === '1');
  const [cursorPos, setCursorPos] = useState<{ line: number; column: number }>({ line: 1, column: 1 });
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; target: string; isDir: boolean } | null>(null);
  const editorRef = useRef<any>(null);
  const saveActiveRef = useRef<() => void>(() => {});

  useEffect(() => { localStorage.setItem('magnum_files_autosave', autoSave ? '1' : '0'); }, [autoSave]);

  useEffect(() => {
    if (!selectedFileName || selectedFileContent === null) return;
    setFileCache(prev => ({ ...prev, [selectedFileName]: selectedFileContent }));
    setSavedContent(prev => ({ ...prev, [selectedFileName]: selectedFileContent }));
    setDraftContent(prev => {
      if (prev[selectedFileName] === undefined) return prev;
      if (prev[selectedFileName] === selectedFileContent) {
        const next = { ...prev };
        delete next[selectedFileName];
        return next;
      }
      return prev;
    });
  }, [selectedFileName, selectedFileContent]);

  useEffect(() => {
    const onExternal = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      if (!d.filename || typeof d.content !== 'string') return;
      setFileCache(prev => ({ ...prev, [d.filename]: d.content }));
      setSavedContent(prev => ({ ...prev, [d.filename]: d.content }));
      setDraftContent(prev => {
        if (prev[d.filename] === undefined) return prev;
        const next = { ...prev };
        delete next[d.filename];
        return next;
      });
    };
    const onDirtyRefresh = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      if (!d.filename) return;
      setDraftContent(prev => {
        if (prev[d.filename] === undefined) return prev;
        const next = { ...prev };
        delete next[d.filename];
        return next;
      });
    };
    const remap = (k: string, oldPath: string, newPath: string) =>
      k === oldPath ? newPath : k.startsWith(oldPath + '/') ? newPath + k.slice(oldPath.length) : k;
    const onRenamed = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      const oldPath: string = d.oldPath || '';
      const newPath: string = d.newPath || '';
      if (!oldPath || !newPath) return;
      setOpenFiles(prev => prev.map(p => remap(p, oldPath, newPath)));
      setActiveFile(prev => remap(prev, oldPath, newPath));
      setFileCache(prev => { const n: Record<string, string> = {}; for (const k of Object.keys(prev)) n[remap(k, oldPath, newPath)] = prev[k]; return n; });
      setDraftContent(prev => { const n: Record<string, string> = {}; for (const k of Object.keys(prev)) n[remap(k, oldPath, newPath)] = prev[k]; return n; });
      setSavedContent(prev => { const n: Record<string, string> = {}; for (const k of Object.keys(prev)) n[remap(k, oldPath, newPath)] = prev[k]; return n; });
    };
    const onDeleted = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      const f: string = d.filename || '';
      if (!f) return;
      setOpenFiles(prev => prev.filter(p => p !== f && !p.startsWith(f + '/')));
      setActiveFile(prev => (prev === f || prev.startsWith(f + '/') ? '' : prev));
      setFileCache(prev => { const n = { ...prev }; delete n[f]; return n; });
      setDraftContent(prev => { const n = { ...prev }; delete n[f]; return n; });
      setSavedContent(prev => { const n = { ...prev }; delete n[f]; return n; });
    };
    window.addEventListener('magnum:file-external-update', onExternal as EventListener);
    window.addEventListener('magnum:file-dirty-refresh', onDirtyRefresh as EventListener);
    window.addEventListener('magnum:workspace-item-renamed', onRenamed as EventListener);
    window.addEventListener('magnum:workspace-item-deleted', onDeleted as EventListener);
    return () => {
      window.removeEventListener('magnum:file-external-update', onExternal as EventListener);
      window.removeEventListener('magnum:file-dirty-refresh', onDirtyRefresh as EventListener);
      window.removeEventListener('magnum:workspace-item-renamed', onRenamed as EventListener);
      window.removeEventListener('magnum:workspace-item-deleted', onDeleted as EventListener);
    };
  }, []);

  const saveActive = useCallback(async () => {
    if (!activeFile || !onSaveFile) return;
    if (draftContent[activeFile] === undefined) return;
    const content = draftContent[activeFile];
    const res = await onSaveFile(activeFile, content);
    if (res && res.ok) {
      setSavedContent(prev => ({ ...prev, [activeFile]: content }));
      setDraftContent(prev => {
        if (prev[activeFile] === content) {
          const next = { ...prev };
          delete next[activeFile];
          return next;
        }
        return prev;
      });
    }
  }, [activeFile, draftContent, onSaveFile]);

  useEffect(() => { saveActiveRef.current = saveActive; }, [saveActive]);

  useEffect(() => {
    if (!autoSave || !activeFile) return;
    if (draftContent[activeFile] === undefined) return;
    const t = setTimeout(() => { saveActiveRef.current(); }, 1200);
    return () => clearTimeout(t);
  }, [autoSave, activeFile, draftContent]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        saveActiveRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('click', close); window.removeEventListener('keydown', onKey); };
  }, [ctxMenu]);

  const handleNewItem = async (isDir: boolean) => {
    if (!onCreateItem) return;
    const promptText = isDir
      ? (isFa ? 'نام و مسیر پوشه جدید (مثلاً src/components):' : 'New folder path (e.g. src/components):')
      : (isFa ? 'نام و مسیر فایل جدید (مثلاً src/new.ts):' : 'New file path (e.g. src/new.ts):');
    const name = window.prompt(promptText, '');
    if (!name) return;
    const res = await onCreateItem(name, isDir);
    if (res && res.ok) onRefreshFiles?.();
    else if (res && res.error) window.alert(res.error);
  };

  const handleRename = async (target: string) => {
    if (!onRenameItem) return;
    const name = window.prompt(isFa ? 'نام یا مسیر جدید:' : 'New name/path:', target);
    if (!name || name === target) return;
    const res = await onRenameItem(target, name);
    if (res && res.ok) onRefreshFiles?.();
    else if (res && res.error) window.alert(res.error);
  };

  const handleDelete = async (target: string) => {
    if (!onDeleteItem) return;
    if (!window.confirm(isFa ? `آیا از حذف «${target}» مطمئن هستید؟` : `Delete "${target}"?`)) return;
    const res = await onDeleteItem(target);
    if (res && res.ok) onRefreshFiles?.();
    else if (res && res.error) window.alert(res.error);
  };

  const openCtxMenu = (e: React.MouseEvent, node: FileNode) => {
    e.preventDefault();
    e.stopPropagation();
    setCtxMenu({ x: e.clientX, y: e.clientY, target: node.relPath, isDir: node.isDir });
  };

  const openFileItem = (relPath: string, pushHistory = true) => {
    setOpenFiles((prev) => (prev.includes(relPath) ? prev : [...prev, relPath]));
    setActiveFile(relPath);
    expandAncestors(relPath);
    if (pushHistory) {
      setHistory((prev) => {
        if (prev[histIdx] === relPath) return prev;
        const next = [...prev.slice(0, histIdx + 1), relPath].slice(-40);
        setHistIdx(next.length - 1);
        return next;
      });
    }
    onOpenFile(relPath);
  };

  const closeFileTab = (relPath: string) => {
    setOpenFiles((prev) => {
      const idx = prev.indexOf(relPath);
      const next = prev.filter((p) => p !== relPath);
      if (activeFile === relPath) {
        const fallback = next[Math.min(idx, next.length - 1)] || '';
        setActiveFile(fallback);
        if (fallback) onOpenFile(fallback);
      }
      return next;
    });
  };

  const goBack = () => {
    if (histIdx <= 0) return;
    const nextIdx = histIdx - 1;
    const target = history[nextIdx];
    setHistIdx(nextIdx);
    if (target) openFileItem(target, false);
  };

  const goForward = () => {
    if (histIdx >= history.length - 1) return;
    const nextIdx = histIdx + 1;
    const target = history[nextIdx];
    setHistIdx(nextIdx);
    if (target) openFileItem(target, false);
  };

  const startResizeExplorer = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = explorerWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(340, Math.max(145, startW + (startX - ev.clientX)));
      setExplorerWidth(next);
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      setExplorerWidth((w) => {
        localStorage.setItem('magnum_files_explorer_w', String(w));
        return w;
      });
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const displayTree = useMemo(
    () => sortNodes(filterTree(fileTree, filterQuery)),
    [fileTree, filterQuery]
  );

  const currentMeta: FileContentMeta = activeFile ? (fileMetaMap?.[activeFile] || {}) : {};
  const isImage = Boolean(currentMeta.isImage);
  const isBinary = Boolean(currentMeta.isBinary);
  const canEdit = Boolean(activeFile) && !isImage && !isBinary;
  const isDirty = Boolean(
    activeFile &&
    draftContent[activeFile] !== undefined &&
    draftContent[activeFile] !== savedContent[activeFile]
  );
  const baseEditorValue = activeFile
    ? (activeFile === selectedFileName && selectedFileContent !== null
        ? selectedFileContent
        : (fileCache[activeFile] ?? ''))
    : '';
  const editorValue = activeFile && draftContent[activeFile] !== undefined
    ? draftContent[activeFile]
    : baseEditorValue;

  const breadcrumbs = activeFile ? activeFile.split(/[\\/]/).filter(Boolean) : [];

  const handleCopy = () => {
    if (!activeFile) return;
    navigator.clipboard.writeText(editorValue).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const tinyBtn: React.CSSProperties = {
    color: 'var(--text-dim)',
    padding: 4,
    borderRadius: 5,
    width: 24,
    height: 24
  };

  return (
    <div dir="ltr" style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0, background: theme === 'light' ? '#ffffff' : '#0d0f13' }}>
      {/* Left/Main Editor Column */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Open File Tabs Strip */}
        {openFiles.length > 0 && (
          <div
            style={{
              height: 34,
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 3,
              padding: '0 8px',
              background: 'var(--bg-primary)',
              borderBottom: '1px solid var(--border-subtle)',
              overflowX: 'auto',
              overflowY: 'hidden'
            }}
          >
            {openFiles.map((fp) => {
              const name = fp.split(/[\\/]/).filter(Boolean).pop() || fp;
              const isAct = fp === activeFile;
              return (
                <Tooltip key={fp} content={fp} position="bottom">
                <div
                  onClick={() => openFileItem(fp)}
                  onAuxClick={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      closeFileTab(fp);
                    }
                  }}
                  className="hover-bright"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    height: 25,
                    padding: '0 7px 0 8px',
                    borderRadius: 6,
                    cursor: 'pointer',
                    fontSize: 11.5,
                    flexShrink: 0,
                    maxWidth: 180,
                    background: isAct ? (theme === 'light' ? '#ffffff' : '#161a22') : 'transparent',
                    border: isAct ? '1px solid var(--border-subtle)' : '1px solid transparent',
                    color: isAct ? 'var(--text-main)' : 'var(--text-muted)',
                    fontWeight: isAct ? 600 : 400
                  }}
                >
                  <FileTypeIcon filename={name} theme={theme} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeFileTab(fp);
                    }}
                    className="mg-icon-btn"
                    style={{ width: 16, height: 16, padding: 0, color: 'var(--text-dim)', borderRadius: 4, flexShrink: 0 }}
                  >
                    <X size={10} />
                  </button>
                </div>
                </Tooltip>
              );
            })}
          </div>
        )}

        {/* Cursor-style Breadcrumb & Toolbar Bar */}
        <div
          style={{
            height: 30,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '0 8px',
            borderBottom: '1px solid var(--border-subtle)',
            background: theme === 'light' ? '#ffffff' : '#0d0f13'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 3, minWidth: 0, flex: 1 }}>
            <Tooltip content={t.navBackTip} position="bottom" disabled={histIdx <= 0}>
            <button
              type="button"
              onClick={goBack}
              disabled={histIdx <= 0}
              className="mg-icon-btn"
              style={{ ...tinyBtn, opacity: histIdx <= 0 ? 0.3 : 1, cursor: histIdx <= 0 ? 'default' : 'pointer' }}
            >
              <ArrowLeft size={12} />
            </button>
            </Tooltip>
            <Tooltip content={t.navForwardTip} position="bottom" disabled={histIdx >= history.length - 1}>
            <button
              type="button"
              onClick={goForward}
              disabled={histIdx >= history.length - 1}
              className="mg-icon-btn"
              style={{ ...tinyBtn, opacity: histIdx >= history.length - 1 ? 0.3 : 1, cursor: histIdx >= history.length - 1 ? 'default' : 'pointer' }}
            >
              <ArrowRight size={12} />
            </button>
            </Tooltip>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, overflow: 'hidden', marginLeft: 4 }}>
              {breadcrumbs.length > 0 ? (
                breadcrumbs.map((seg, i) => {
                  const isLast = i === breadcrumbs.length - 1;
                  return (
                    <React.Fragment key={`${seg}-${i}`}>
                      {i > 0 && <ChevronRight size={11} color="var(--text-dim)" style={{ flexShrink: 0 }} />}
                      <span
                        style={{
                          fontSize: 11.5,
                          color: isLast ? 'var(--text-main)' : 'var(--text-dim)',
                          fontWeight: isLast ? 600 : 400,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {seg}
                      </span>
                    </React.Fragment>
                  );
                })
              ) : (
                <span style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>{repoName}</span>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
            {activeFile && (
              <>
                <Tooltip content={copied ? t.copiedTip : t.copyFileTip} position="bottom">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="mg-icon-btn"
                  style={{ ...tinyBtn, color: copied ? 'var(--accent-green)' : 'var(--text-dim)' }}
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                </button>
                </Tooltip>
                <Tooltip content={t.toggleWordWrapTip} position="bottom">
                <button
                  type="button"
                  onClick={() => setWrapOverride((w) => !w)}
                  className="mg-icon-btn"
                  style={{
                    ...tinyBtn,
                    color: wrapOverride ? 'var(--accent-green)' : 'var(--text-dim)',
                    background: wrapOverride ? 'var(--accent-green-dim)' : 'transparent'
                  }}
                >
                  <WordWrapIcon />
                </button>
                </Tooltip>
              </>
            )}
            <Tooltip content={t.toggleExplorerTip} position="bottom">
            <button
              type="button"
              onClick={() => setShowExplorer((v) => !v)}
              className="mg-icon-btn"
              style={{
                ...tinyBtn,
                color: showExplorer ? 'var(--accent-green)' : 'var(--text-dim)'
              }}
            >
              <PanelRight size={13} />
            </button>
            </Tooltip>
          </div>
        </div>

        {/* Monaco Code Editor or Clean Empty State */}
        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          {activeFile ? (
            isImage && currentMeta.imageDataUrl ? (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: theme === 'light' ? '#f7f7f7' : '#0d0f13', overflow: 'auto', padding: 16 }}>
                <img src={currentMeta.imageDataUrl} alt={activeFile} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
              </div>
            ) : isBinary ? (
              <div dir={isFa ? 'rtl' : 'ltr'} style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24, color: 'var(--text-dim)', textAlign: 'center' }}>
                <FileText size={28} style={{ opacity: 0.35 }} />
                <span style={{ fontSize: 12, fontWeight: 500 }}>{isFa ? 'این فایل باینری است و قابل نمایش نیست.' : 'This file is binary and cannot be displayed.'}</span>
                {currentMeta.error && <span style={{ fontSize: 11 }}>{currentMeta.error}</span>}
              </div>
            ) : (
              <Editor
                height="100%"
                beforeMount={defineCursorThemes}
                theme={theme === 'light' ? 'magnum-cursor-light' : 'magnum-cursor-dark'}
                path={activeFile}
                language={getFileLanguage(activeFile)}
                value={editorValue}
                keepCurrentModel={true}
                onMount={(editor, monaco) => {
                  editorRef.current = editor;
                  editor.onDidChangeCursorPosition((e: any) => {
                    setCursorPos({ line: e.position.lineNumber, column: e.position.column });
                  });
                  try {
                    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveActiveRef.current());
                  } catch {}
                }}
                onChange={(val) => {
                  if (!activeFile) return;
                  const next = val ?? '';
                  setDraftContent(prev => {
                    if (next === baseEditorValue) {
                      const n = { ...prev };
                      delete n[activeFile];
                      return n;
                    }
                    return { ...prev, [activeFile]: next };
                  });
                }}
                options={{
                  readOnly: !canEdit,
                  minimap: { enabled: false },
                  fontSize: codeFontSize,
                  lineHeight: Math.round(codeFontSize * 1.62),
                  wordWrap: wrapOverride ? 'on' : 'off',
                  fontFamily: "'JetBrains Mono', Consolas, monospace",
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  padding: { top: 10, bottom: 18 },
                  lineNumbersMinChars: 4,
                  renderLineHighlight: 'line',
                  overviewRulerBorder: false,
                  hideCursorInOverviewRuler: true,
                  smoothScrolling: true,
                  guides: { indentation: true, bracketPairs: true },
                  bracketPairColorization: { enabled: true },
                  scrollbar: {
                    verticalScrollbarSize: 8,
                    horizontalScrollbarSize: 8,
                    useShadows: false
                  }
                }}
              />
            )
          ) : (
            <div
              dir={isFa ? 'rtl' : 'ltr'}
              style={{
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                padding: 24,
                color: 'var(--text-dim)',
                textAlign: 'center'
              }}
            >
              <FileText size={28} style={{ opacity: 0.35 }} />
              <span style={{ fontSize: 12, fontWeight: 500 }}>{t.selectFilePrompt}</span>
            </div>
          )}
        </div>

        <div dir="ltr" style={{ height: 24, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '0 8px', borderTop: '1px solid var(--border-subtle)', background: theme === 'light' ? '#fafafa' : '#0b0d11', fontSize: 10.5, color: 'var(--text-dim)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span>{activeFile ? `Ln ${cursorPos.line}, Col ${cursorPos.column}` : '—'}</span>
            {isDirty && <span style={{ color: 'var(--accent-green)', fontWeight: 600 }}>● {isFa ? 'تغییر یافته' : 'Modified'}</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {onSaveFile && (
              <>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input type="checkbox" checked={autoSave} onChange={(e) => setAutoSave(e.target.checked)} style={{ margin: 0 }} />
                  <span>{isFa ? 'ذخیره خودکار' : 'Auto Save'}</span>
                </label>
                <Tooltip content={t.saveFileBtn} shortcut="Ctrl+S" position="top" disabled={!isDirty || !canEdit}>
                <button
                  type="button"
                  onClick={() => saveActiveRef.current()}
                  disabled={!isDirty || !canEdit}
                  className="mg-icon-btn"
                  style={{ ...tinyBtn, width: 'auto', padding: '0 6px', opacity: (!isDirty || !canEdit) ? 0.4 : 1, color: isDirty ? 'var(--accent-green)' : 'var(--text-dim)' }}
                >
                  <Save size={11} />
                </button>
                </Tooltip>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Right-Side Cursor-style File Explorer */}
      {showExplorer && (
        <div
          style={{
            width: explorerWidth,
            minWidth: 145,
            maxWidth: '48%',
            flexShrink: 0,
            borderLeft: '1px solid var(--border-subtle)',
            background: 'var(--bg-primary)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            position: 'relative'
          }}
        >
          <Tooltip content={t.dragToResize} position="left">
          <div
            onMouseDown={startResizeExplorer}
            className="mg-resize-handle"
            style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, cursor: 'col-resize', zIndex: 5 }}
          />
          </Tooltip>

          {/* Explorer Header */}
          <div
            style={{
              height: 34,
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
              padding: '0 8px 0 10px',
              borderBottom: '1px solid var(--border-subtle)'
            }}
          >
            <Tooltip content={activeWorkspace || repoName} position="bottom">
            <span
              dir="auto"
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color: 'var(--text-main)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                minWidth: 0
              }}
            >
              {repoName}
            </span>
            </Tooltip>

            <div style={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
              {onCreateItem && (
                <>
                  <Tooltip content={isFa ? 'فایل جدید' : 'New File'} position="bottom">
                  <button
                    type="button"
                    onClick={() => handleNewItem(false)}
                    className="mg-icon-btn"
                    style={tinyBtn}
                  >
                    <FilePlus size={12} />
                  </button>
                  </Tooltip>
                  <Tooltip content={isFa ? 'پوشهٔ جدید' : 'New Folder'} position="bottom">
                  <button
                    type="button"
                    onClick={() => handleNewItem(true)}
                    className="mg-icon-btn"
                    style={tinyBtn}
                  >
                    <FolderPlus size={12} />
                  </button>
                  </Tooltip>
                </>
              )}
              <Tooltip content={t.filterFilesTip} position="bottom">
              <button
                type="button"
                onClick={() => {
                  setShowFilter((v) => {
                    const next = !v;
                    if (next) setTimeout(() => filterInputRef.current?.focus(), 20);
                    else setFilterQuery('');
                    return next;
                  });
                }}
                className="mg-icon-btn"
                style={{
                  ...tinyBtn,
                  color: showFilter || filterQuery ? 'var(--accent-green)' : 'var(--text-dim)'
                }}
              >
                <Search size={12} />
              </button>
              </Tooltip>
              {onRefreshFiles && (
                <Tooltip content={t.refreshTreeTip} position="bottom">
                <button
                  type="button"
                  onClick={onRefreshFiles}
                  className="mg-icon-btn"
                  style={tinyBtn}
                >
                  <RotateCw size={11.5} />
                </button>
                </Tooltip>
              )}
              <Tooltip content={t.collapseFoldersTip} position="bottom">
              <button
                type="button"
                onClick={() => setExpandedDirs({})}
                className="mg-icon-btn"
                style={tinyBtn}
              >
                <CollapseFoldersIcon />
              </button>
              </Tooltip>
            </div>
          </div>

          {showFilter && (
            <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--border-subtle)', flexShrink: 0 }}>
              <div
                className="mg-search-box"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 6,
                  padding: '3px 7px'
                }}
              >
                <Search size={11} color="var(--text-dim)" />
                <input
                  ref={filterInputRef}
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setFilterQuery('');
                      setShowFilter(false);
                    }
                  }}
                  placeholder={t.filterFilesPlaceholder}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    background: 'transparent',
                    border: 'none',
                    outline: 'none',
                    color: 'var(--text-main)',
                    fontSize: 11.5
                  }}
                />
                {filterQuery && (
                  <button
                    type="button"
                    onClick={() => setFilterQuery('')}
                    className="mg-icon-btn"
                    style={{ width: 15, height: 15, padding: 0, color: 'var(--text-dim)' }}
                  >
                    <X size={10} />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Explorer Tree */}
          <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '5px 0 12px' }}>
            {displayTree.length === 0 ? (
              <div
                dir={isFa ? 'rtl' : 'ltr'}
                style={{ padding: '16px 12px', fontSize: 11, color: 'var(--text-dim)', textAlign: 'center' }}
              >
                {filterQuery ? t.noMatchingFiles : t.emptyDirectory}
              </div>
            ) : (
              displayTree.map((n) => (
                <ExplorerNode
                  key={n.relPath}
                  node={n}
                  depth={0}
                  selected={activeFile}
                  expandedDirs={expandedDirs}
                  forceExpand={Boolean(filterQuery.trim())}
                  onToggleDir={(rp) => setExpandedDirs((prev) => ({ ...prev, [rp]: !prev[rp] }))}
                  onOpen={(rp) => openFileItem(rp)}
                  onContextMenu={(e, n) => openCtxMenu(e, n)}
                  theme={theme}
                />
              ))
            )}
          </div>
        </div>
      )}

      {ctxMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: ctxMenu.y,
            left: ctxMenu.x,
            zIndex: 9999,
            minWidth: 150,
            background: theme === 'light' ? '#ffffff' : '#161922',
            border: '1px solid var(--border-subtle)',
            borderRadius: 6,
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
            padding: 4,
            display: 'flex',
            flexDirection: 'column',
            gap: 1
          }}
        >
          {onRenameItem && (
            <button
              type="button"
              onClick={() => { const t = ctxMenu.target; setCtxMenu(null); handleRename(t); }}
              style={{ textAlign: 'left', padding: '6px 8px', borderRadius: 4, fontSize: 11.5, color: 'var(--text-main)', background: 'transparent', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Pencil size={11} /> {isFa ? 'تغییر نام' : 'Rename'}
            </button>
          )}
          {onDeleteItem && (
            <button
              type="button"
              onClick={() => { const t = ctxMenu.target; setCtxMenu(null); handleDelete(t); }}
              style={{ textAlign: 'left', padding: '6px 8px', borderRadius: 4, fontSize: 11.5, color: '#ef4444', background: 'transparent', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Trash2 size={11} /> {isFa ? 'حذف' : 'Delete'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
