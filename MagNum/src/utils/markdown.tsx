import React, { useContext } from 'react';
import { AgentIcon, EMOJI_TO_ICON, AgentIconKind } from './agentIcons';
import { FileNode } from '../types';
import { embeddedBrowser } from './embeddedBrowser';
import { showLinkPreview, hideLinkPreview } from '../components/shared/LinkPreview';

const CARET_SENTINEL = '\uE000';
const ESCAPE_RE = /[.*+?^${}()|[\]\\]/g;
const escapeRe = (s: string): string => s.replace(ESCAPE_RE, '\\$&');

const EMOJI_SPLIT_RE = new RegExp('(' + Object.keys(EMOJI_TO_ICON).map(escapeRe).join('|') + ')', 'g');
const SOURCE_EXT = 'js|jsx|ts|tsx|mjs|cjs|py|rs|go|java|kt|c|cpp|h|hpp|cs|rb|php|html|htm|css|scss|sass|less|json|jsonc|md|txt|yml|yaml|toml|xml|sql|sh|bat|ps1|exe|dll|zip|png|jpg|jpeg|webp|svg|pdf|lock';
const KNOWN_SOURCE_EXT_RE = new RegExp('\\.(?:' + SOURCE_EXT + ')$', 'i');
const INVALID_RE = /[\s|&;<>?$(){}[]]/;
const URL_RE = /^[a-z]+:\/\//i;
const LINE_SUFFIX_RE = /(?::\d+(?::\d+)?|#L\d+(?:-L?\d+)?)$/i;
const DOTSLASH_RE = /^\.\//;
const SLASHES_RE = /^\/+/;
const QUOTES_RE = /^['"]|['"]$/g;
const FENCE_RE = /(```[\s\S]*?```)/g;

export interface LinkHandlers {
  openInAppBrowser: (url: string) => void;
  openExternal: (url: string) => void;
}

export const FileResolverContext = React.createContext<((token: string) => string | null) | null>(null);
export const LinkOpenerContext = React.createContext<LinkHandlers | null>(null);

const DOT_CONFIG_FILES = new Set([
  '.env', '.gitignore', '.gitattributes', '.npmrc',
  '.prettierrc', '.eslintrc', '.babelrc', '.editorconfig', '.dockerignore'
]);

export function buildFileResolver(fileTree: FileNode[]): (token: string) => string | null {
  const allFiles: string[] = [];
  const exactMap = new Map<string, string>();
  const basenameMap = new Map<string, string[]>();
  const walk = (nodes: FileNode[]) => {
    for (const n of nodes || []) {
      if (n.isDir) {
        if (n.children) walk(n.children);
      } else if (n.relPath) {
        allFiles.push(n.relPath);
        exactMap.set(n.relPath.toLowerCase(), n.relPath);
        const base = n.name.toLowerCase();
        const arr = basenameMap.get(base);
        if (arr) arr.push(n.relPath);
        else basenameMap.set(base, [n.relPath]);
      }
    }
  };
  walk(fileTree);
  return (rawToken: string) => {
    if (!rawToken) return null;
    let candidate = rawToken.trim().replace(QUOTES_RE, '');
    if (!candidate || candidate.length > 260 || INVALID_RE.test(candidate)) return null;
    if (URL_RE.test(candidate)) return null;
    candidate = candidate.replace(LINE_SUFFIX_RE, '');
    const norm = candidate.split('\\').join('/').replace(DOTSLASH_RE, '').replace(SLASHES_RE, '');
    if (!norm) return null;
    if (norm.startsWith('.') && !norm.includes('/') && !DOT_CONFIG_FILES.has(norm.toLowerCase())) return null;
    const lower = norm.toLowerCase();
    const exact = exactMap.get(lower);
    if (exact) return exact;
    if (norm.includes('/')) {
      const suffix = '/' + lower;
      const suffixHit = allFiles.find(f => f.toLowerCase().endsWith(suffix));
      if (suffixHit) return suffixHit;
      if (KNOWN_SOURCE_EXT_RE.test(norm)) return norm;
      return null;
    }
    const baseHits = basenameMap.get(lower);
    if (baseHits && baseHits.length > 0) return baseHits[0];
    if (allFiles.length === 0 && KNOWN_SOURCE_EXT_RE.test(norm)) return norm;
    return null;
  };
}

function formatDisplayUrl(rawUrl: string, maxLen = 56): string {
  if (rawUrl.length <= maxLen) return rawUrl;
  try {
    const u = new URL(rawUrl);
    const full = u.origin + u.pathname + u.search + u.hash;
    if (full.length <= maxLen) return full;
    const minKeep = Math.min(full.length, Math.max(maxLen - 1, u.origin.length + 12));
    return full.slice(0, minKeep) + '…';
  } catch {
    return rawUrl.slice(0, maxLen - 1) + '…';
  }
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (u.protocol === 'http:' || u.protocol === 'https:') && Boolean(u.host);
  } catch {
    return false;
  }
}

function splitTrailingPunct(raw: string): string {
  let url = raw;
  while (url.length > 0) {
    const last = url[url.length - 1];
    if ('.,;:!?\'"'.includes(last)) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === ')') {
      const opens = (url.match(/\(/g) || []).length;
      const closes = (url.match(/\)/g) || []).length;
      if (closes > opens) {
        url = url.slice(0, -1);
        continue;
      }
    }
    if (last === ']') {
      const opens = (url.match(/\[/g) || []).length;
      const closes = (url.match(/\]/g) || []).length;
      if (closes > opens) {
        url = url.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return url;
}

function matchMarkdownLink(text: string, startIdx: number): { label: string; url: string; endIdx: number } | null {
  if (text[startIdx] !== '[') return null;
  let bracketDepth = 1;
  let i = startIdx + 1;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\n' || ch === '\r') return null;
    if (ch === '\\' && i + 1 < text.length) { i += 2; continue; }
    if (ch === '[') bracketDepth++;
    else if (ch === ']') {
      bracketDepth--;
      if (bracketDepth === 0) break;
    }
    i++;
  }
  if (bracketDepth !== 0 || text[i + 1] !== '(') return null;
  const label = text.slice(startIdx + 1, i);
  if (!label) return null;

  let j = i + 2;
  while (j < text.length && (text[j] === ' ' || text[j] === '\t')) j++;
  if (j >= text.length) return null;

  let url = '';
  let endIdx = -1;

  if (text[j] === '<') {
    const closeAngle = text.indexOf('>', j + 1);
    if (closeAngle === -1 || text.slice(j + 1, closeAngle).includes('\n')) return null;
    url = text.slice(j + 1, closeAngle).trim();
    let k = closeAngle + 1;
    while (k < text.length && (text[k] === ' ' || text[k] === '\t')) k++;
    if (text[k] !== ')') return null;
    endIdx = k + 1;
  } else {
    let parenDepth = 1;
    const urlStart = j;
    while (j < text.length) {
      const ch = text[j];
      if (ch === '\n' || ch === '\r' || ch === ' ' || ch === '\t') break;
      if (ch === '(') parenDepth++;
      else if (ch === ')') {
        parenDepth--;
        if (parenDepth === 0) {
          url = text.slice(urlStart, j);
          endIdx = j + 1;
          break;
        }
      }
      j++;
    }
    if (endIdx === -1) {
      url = text.slice(urlStart, j);
      let k = j;
      while (k < text.length && text[k] !== ')' && text[k] !== '\n' && text[k] !== '\r') k++;
      if (text[k] !== ')') return null;
      endIdx = k + 1;
    }
  }

  if (!isSafeHttpUrl(url)) return null;
  return { label, url, endIdx };
}

function matchBareUrl(text: string, startIdx: number): { url: string; endIdx: number } | null {
  const m = text.slice(startIdx).match(/^https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/i);
  if (!m) return null;
  const url = splitTrailingPunct(m[0]);
  if (!isSafeHttpUrl(url)) return null;
  return { url, endIdx: startIdx + url.length };
}

const LinkToken: React.FC<{ href: string; isBareUrl?: boolean; children: React.ReactNode }> = ({
  href,
  isBareUrl = false,
  children
}) => {
  const linkOps = useContext(LinkOpenerContext);

  const openInApp = () => {
    if (linkOps?.openInAppBrowser) {
      linkOps.openInAppBrowser(href);
    } else {
      embeddedBrowser.navigate(href).catch(() => {});
    }
  };

  const openExternal = () => {
    if (linkOps?.openExternal) {
      linkOps.openExternal(href);
    } else {
      import('@tauri-apps/plugin-opener')
        .then(m => m.openUrl(href))
        .catch(() => window.open(href, '_blank', 'noopener,noreferrer'));
    }
  };

  return (
    <a
      href={href}
      dir={isBareUrl ? 'ltr' : 'auto'}
      data-link-url={href}
      onMouseEnter={(e) => showLinkPreview(href, e.currentTarget)}
      onMouseLeave={() => hideLinkPreview(false)}
      onMouseDown={() => hideLinkPreview(true)}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        hideLinkPreview(true);
        if (e.ctrlKey || e.metaKey) openExternal();
        else openInApp();
      }}
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          e.stopPropagation();
          hideLinkPreview(true);
          openExternal();
        }
      }}
      style={{
        unicodeBidi: 'isolate',
        color: 'var(--accent-green)',
        textDecoration: 'underline',
        textUnderlineOffset: '3px',
        textDecorationColor: 'var(--border-active)',
        cursor: 'pointer',
        overflowWrap: 'anywhere',
        wordBreak: 'break-all'
      }}
    >
      {children}
    </a>
  );
};

const InlineCodeToken: React.FC<{ text: string }> = ({ text }) => {
  const resolveFile = useContext(FileResolverContext);
  const linkOps = useContext(LinkOpenerContext);
  const trimmed = text.trim();
  const resolvedPath = resolveFile ? resolveFile(text) : null;
  const isUrl = !resolvedPath && isSafeHttpUrl(trimmed);

  if (isUrl) {
    return (
      <a
        href={trimmed}
        dir="ltr"
        data-link-url={trimmed}
        onMouseEnter={(e) => showLinkPreview(trimmed, e.currentTarget)}
        onMouseLeave={() => hideLinkPreview(false)}
        onMouseDown={() => hideLinkPreview(true)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          hideLinkPreview(true);
          if (e.ctrlKey || e.metaKey) {
            if (linkOps?.openExternal) linkOps.openExternal(trimmed);
          } else if (linkOps?.openInAppBrowser) {
            linkOps.openInAppBrowser(trimmed);
          } else {
            embeddedBrowser.navigate(trimmed).catch(() => {});
          }
        }}
        onAuxClick={(e) => {
          if (e.button === 1) {
            e.preventDefault();
            e.stopPropagation();
            hideLinkPreview(true);
            linkOps?.openExternal(trimmed);
          }
        }}
        style={{
          unicodeBidi: 'isolate',
          background: 'var(--bg-card)',
          padding: '2px 6px',
          borderRadius: '4px',
          fontSize: 'var(--code-font-size, 12px)',
          color: 'var(--accent-green)',
          textDecoration: 'underline',
          textUnderlineOffset: '3px',
          textDecorationColor: 'var(--border-active)',
          cursor: 'pointer',
          overflowWrap: 'anywhere',
          wordBreak: 'break-all',
          fontFamily: 'var(--font-mono, "JetBrains Mono", monospace)'
        }}
      >
        {formatDisplayUrl(trimmed)}
      </a>
    );
  }

  return (
    <code
      dir="ltr"
      data-file-path={resolvedPath || undefined}
      style={{
        unicodeBidi: 'isolate',
        background: 'var(--bg-card)',
        padding: '2px 6px',
        borderRadius: '4px',
        fontSize: 'var(--code-font-size, 12px)',
        color: 'var(--code-text)',
        overflowWrap: 'anywhere',
        wordBreak: 'break-word',
        fontFamily: 'var(--font-mono, "JetBrains Mono", monospace)'
      }}
    >
      {text}
    </code>
  );
};

function renderPlainWithEmojis(plain: string, keyPrefix: string): React.ReactNode {
  if (!plain) return null;
  const parts = plain.split(EMOJI_SPLIT_RE);
  if (parts.length === 1) return plain;
  return parts.map((p, j) => {
    const kind = EMOJI_TO_ICON[p] as AgentIconKind | undefined;
    return kind
      ? <AgentIcon key={`${keyPrefix}-${j}`} kind={kind} size={13} color="var(--accent-green)" style={{ margin: '0 3px' }} />
      : p;
  });
}

export function formatInline(text: string, depth = 0): React.ReactNode {
  if (!text) return null;
  const out: React.ReactNode[] = [];
  let plain = '';
  let keyIdx = 0;

  const flushPlain = () => {
    if (!plain) return;
    out.push(
      <React.Fragment key={`p-${keyIdx++}`}>
        {renderPlainWithEmojis(plain, `e-${keyIdx}`)}
      </React.Fragment>
    );
    plain = '';
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    if (ch === CARET_SENTINEL) {
      flushPlain();
      out.push(<span key={`c-${keyIdx++}`} className="streaming-caret" />);
      i++;
      continue;
    }

    if (ch === '`') {
      const close = text.indexOf('`', i + 1);
      if (close > i + 1) {
        flushPlain();
        out.push(<InlineCodeToken key={`ic-${keyIdx++}`} text={text.slice(i + 1, close)} />);
        i = close + 1;
        continue;
      }
    }

    if (depth < 2 && ch === '*' && text[i + 1] === '*') {
      const close = text.indexOf('**', i + 2);
      if (close > i + 2) {
        flushPlain();
        out.push(
          <strong key={`b-${keyIdx++}`} style={{ color: 'var(--text-main)', fontWeight: 700 }}>
            {formatInline(text.slice(i + 2, close), depth + 1)}
          </strong>
        );
        i = close + 2;
        continue;
      }
    }

    if (ch === '[') {
      const mdLink = matchMarkdownLink(text, i);
      if (mdLink) {
      flushPlain();
      const labelTrimmed = mdLink.label.trim();
      const labelIsUrl = isSafeHttpUrl(labelTrimmed);
      out.push(
        <LinkToken key={`ml-${keyIdx++}`} href={mdLink.url} isBareUrl={labelIsUrl}>
          {labelIsUrl ? formatDisplayUrl(labelTrimmed) : formatInline(mdLink.label, depth + 1)}
        </LinkToken>
      );
      i = mdLink.endIdx;
      continue;
      }
    }

    if (ch === '<') {
      const angle = text.slice(i).match(/^<(https?:\/\/[^\s<>]+)>/i);
      if (angle && isSafeHttpUrl(angle[1])) {
        flushPlain();
        out.push(
          <LinkToken key={`al-${keyIdx++}`} href={angle[1]} isBareUrl>
            {formatDisplayUrl(angle[1])}
          </LinkToken>
        );
        i += angle[0].length;
        continue;
      }
    }

    if ((ch === 'h' || ch === 'H') && /^https?:\/\//i.test(text.slice(i, i + 8))) {
      const bare = matchBareUrl(text, i);
      if (bare) {
        flushPlain();
        out.push(
          <LinkToken key={`bu-${keyIdx++}`} href={bare.url} isBareUrl>
            {formatDisplayUrl(bare.url)}
          </LinkToken>
        );
        i = bare.endIdx;
        continue;
      }
    }

    plain += ch;
    i++;
  }

  flushPlain();
  return out;
}

function renderMarkdownTable(tableLines: string[], key: number | string) {
  const rawTableLines = tableLines.map(l => l.trim()).filter(l => l.startsWith('|') && l.endsWith('|'));
  const cleanRows = rawTableLines.map(l => l.slice(1, -1).split('|').map(c => c.trim()));
  if (cleanRows.length < 2) return null;
  const headers = cleanRows[0];
  const dataRows = cleanRows.slice(2);
  return (
    <div key={key} style={{ margin: '14px 0', overflowX: 'auto', maxWidth: '100%' }}>
      <table
        data-markdown-table={rawTableLines.join('\n')}
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          background: 'var(--bg-table)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '8px',
          fontSize: '12.5px',
          overflow: 'hidden'
        }}
      >
        <thead>
          <tr style={{ background: 'var(--bg-table-head)', borderBottom: '1px solid var(--border-subtle)' }}>
            {headers.map((h, hIdx) => (
              <th key={hIdx} style={{ padding: '8px 12px', textAlign: 'inherit', fontWeight: 700, color: 'var(--text-main)' }}>
                {formatInline(h)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dataRows.map((row, rIdx) => (
            <tr key={rIdx} style={{ borderBottom: rIdx < dataRows.length - 1 ? '1px solid var(--border-subtle)' : 'none' }}>
              {row.map((cell, cIdx) => (
                <td key={cIdx} style={{ padding: '8px 12px', color: 'var(--text-muted)', lineHeight: '1.6', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                  {formatInline(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MarkdownRenderer({ content }: { content: string }) {
  if (!content) return null;
  const parts = content.split(FENCE_RE);
  return (
    <div
      dir="auto"
      style={{
        lineHeight: '1.75',
        fontSize: '13px',
        color: 'var(--text-main)',
        minWidth: 0,
        maxWidth: '100%',
        overflowWrap: 'anywhere',
        wordBreak: 'break-word'
      }}
    >
      {parts.map((part, idx) => {
        if (part.length >= 6 && part.startsWith('```') && part.endsWith('```')) {
          const lines = part.slice(3, -3).trim().split('\n');
          const firstLine = lines[0].trim();
          const isLang = firstLine.length > 0 && /^[a-zA-Z0-9_-]+$/.test(firstLine);
          const lang = isLang ? firstLine : '';
          const codeBody = lang ? lines.slice(1).join('\n') : lines.join('\n');
          const codeLines = codeBody.split('\n');
          const MAX = 200;
          const displayCode = codeLines.length > MAX
            ? codeLines.slice(0, MAX).join('\n') + '\n\n... (' + (codeLines.length - MAX) + ' more lines hidden)'
            : codeBody;
          return (
            <div key={idx} dir="ltr" style={{ margin: '12px 0', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border-subtle)', background: 'var(--bg-code)', maxWidth: '100%', minWidth: 0 }}>
              {lang && (
                <div style={{ padding: '4px 10px', background: 'rgba(255, 255, 255, 0.04)', fontSize: '11px', color: 'var(--text-dim)', borderBottom: '1px solid var(--border-subtle)' }}>
                  <span>{lang}</span>
                </div>
              )}
              <pre style={{ margin: 0, padding: '10px 12px', fontSize: 'var(--code-font-size, 12px)', whiteSpace: 'var(--code-white-space, pre)' as any, overflowX: 'auto', color: 'var(--code-text)', fontFamily: 'var(--font-mono, "JetBrains Mono", monospace)' }}>
                {displayCode}
              </pre>
            </div>
          );
        }

        const paragraphs = part.split('\n\n');
        return paragraphs.map((para, pIdx) => {
          const lines = para.split('\n');
          const isTable = lines.length >= 2 && lines[0].trim().startsWith('|') && lines[1].trim().includes('---');
          if (isTable) return renderMarkdownTable(lines, `${idx}-${pIdx}`);
          return (
            <div key={`${idx}-${pIdx}`} style={{ marginBottom: pIdx < paragraphs.length - 1 ? '12px' : '0', minWidth: 0 }}>
              {lines.map((line, lIdx) => {
                const trimmed = line.trim();
                if (trimmed.startsWith('### ')) {
                  return <h4 key={lIdx} style={{ fontSize: '14px', fontWeight: 700, margin: '14px 0 6px', color: 'var(--text-main)', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{formatInline(trimmed.slice(4))}</h4>;
                }
                if (trimmed.startsWith('## ')) {
                  return <h3 key={lIdx} style={{ fontSize: '15px', fontWeight: 700, margin: '16px 0 8px', color: 'var(--text-main)', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{formatInline(trimmed.slice(3))}</h3>;
                }
                if (trimmed.startsWith('# ')) {
                  return <h2 key={lIdx} style={{ fontSize: '17px', fontWeight: 800, margin: '18px 0 8px', color: 'var(--text-main)', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{formatInline(trimmed.slice(2))}</h2>;
                }
                if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                  return (
                    <div key={lIdx} style={{ display: 'flex', gap: '8px', margin: '4px 0', alignItems: 'flex-start', minWidth: 0, maxWidth: '100%' }}>
                      <span style={{ color: 'var(--accent-green)', lineHeight: '1.75', flexShrink: 0 }}>{String.fromCharCode(8226)}</span>
                      <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{formatInline(trimmed.slice(2))}</span>
                    </div>
                  );
                }
                return <div key={lIdx} style={{ minWidth: 0, overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{formatInline(line)}</div>;
              })}
            </div>
          );
        });
      })}
    </div>
  );
}
