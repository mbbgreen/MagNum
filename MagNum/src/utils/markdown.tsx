import React, { useContext } from 'react';
import { AgentIcon, EMOJI_TO_ICON, AgentIconKind } from './agentIcons';
import { FileNode } from '../types';

const BS = String.fromCharCode(92);
const BT = String.fromCharCode(96);
const DL = String.fromCharCode(36);
const LB = String.fromCharCode(123);
const NL = String.fromCharCode(10);
const CARET_SENTINEL = String.fromCharCode(0xE000);

const ESCAPE_RE = new RegExp('[' + '.*+?^' + LB + '}' + DL + '()|' + BS + '[' + BS + ']' + BS + BS + ']', 'g');
const escapeRe = (s: string): string => s.replace(ESCAPE_RE, BS + '$&');

const EMOJI_SPLIT_RE = new RegExp('(' + Object.keys(EMOJI_TO_ICON).map(escapeRe).join('|') + ')', 'g');
const INLINE_SPLIT_RE = new RegExp('(' + BT + '[^' + BT + ']+' + BT + '|[*][*][^*]+[*][*]|' + CARET_SENTINEL + ')', 'g');
const SOURCE_EXT = 'js|jsx|ts|tsx|mjs|cjs|py|rs|go|java|kt|c|cpp|h|hpp|cs|rb|php|html|htm|css|scss|sass|less|json|jsonc|md|txt|yml|yaml|toml|xml|sql|sh|bat|ps1|exe|dll|zip|png|jpg|jpeg|webp|svg|pdf|lock';
const KNOWN_SOURCE_EXT_RE = new RegExp(BS + '.(?:' + SOURCE_EXT + ')$', 'i');
const INVALID_RE = new RegExp('[' + BS + 's|&;<>?' + DL + '(){' + '}' + BS + '[' + BS + ']' + ']');
const URL_RE = new RegExp('^[a-z]+:' + BS + '/' + BS + '/', 'i');
const LINE_SUFFIX_RE = new RegExp('(?::' + BS + 'd+(?::' + BS + 'd+)?|#L' + BS + 'd+(?:-L?' + BS + 'd+)?)$', 'i');
const DOTSLASH_RE = new RegExp('^' + BS + '.' + BS + '/');
const SLASHES_RE = new RegExp('^' + BS + '/+');
const QUOTES_RE = new RegExp('^[' + String.fromCharCode(39) + '"]|[' + String.fromCharCode(39) + '"]$', 'g');
const FENCE_RE = new RegExp('(' + BT + BT + BT + '[\\s\\S]*?' + BT + BT + BT + ')', 'g');

export const FileResolverContext = React.createContext<((token: string) => string | null) | null>(null);

const DOT_CONFIG_FILES = new Set(['.env', '.gitignore', '.gitattributes', '.npmrc', '.prettierrc', '.eslintrc', '.babelrc', '.editorconfig', '.dockerignore']);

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
 const norm = candidate.split(BS).join('/').replace(DOTSLASH_RE, '').replace(SLASHES_RE, '');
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

const InlineCodeToken: React.FC<{ text: string }> = ({ text }) => {
 const resolveFile = useContext(FileResolverContext);
 const resolvedPath = resolveFile ? resolveFile(text) : null;
 return (
 <code
 dir="ltr"
 data-file-path={resolvedPath || undefined}
 style={{ unicodeBidi: 'isolate', background: 'var(--bg-card)', padding: '2px 6px', borderRadius: '4px', fontSize: '12px', color: 'var(--code-text)', fontFamily: 'var(--font-mono, "JetBrains Mono", monospace)' }}
 >
 {text}
 </code>
 );
};

export function formatInline(text: string): React.ReactNode {
 if (!text) return null;
 const tokens = text.split(INLINE_SPLIT_RE);
 return tokens.map((token, i) => {
 if (token === CARET_SENTINEL) return <span key={i} className="streaming-caret" />;
 if (token.length >= 2 && token.charAt(0) === BT && token.charAt(token.length - 1) === BT) {
 return <InlineCodeToken key={i} text={token.slice(1, -1)} />;
 }
 if (token.length >= 4 && token.charAt(0) === '*' && token.charAt(1) === '*' && token.charAt(token.length - 1) === '*' && token.charAt(token.length - 2) === '*') {
 return <strong key={i} style={{ color: 'var(--text-main)', fontWeight: 700 }}>{token.slice(2, -2)}</strong>;
 }
 const parts = token.split(EMOJI_SPLIT_RE);
 if (parts.length === 1) return token;
 return parts.map((p, j) => {
 const kind = EMOJI_TO_ICON[p] as AgentIconKind | undefined;
 return kind ? <AgentIcon key={i + '-' + j} kind={kind} size={13} color="var(--accent-green)" style={{ margin: '0 3px' }} /> : p;
 });
 });
}

function renderMarkdownTable(tableLines: string[], key: number | string) {
 const rawTableLines = tableLines.map(l => l.trim()).filter(l => l.charAt(0) === '|' && l.charAt(l.length - 1) === '|');
 const cleanRows = rawTableLines.map(l => l.slice(1, -1).split('|').map(c => c.trim()));
 if (cleanRows.length < 2) return null;
 const headers = cleanRows[0];
 const dataRows = cleanRows.slice(2);
 return (
 <div key={key} style={{ margin: '14px 0', overflowX: 'auto' }}>
 <table data-markdown-table={rawTableLines.join(NL)} style={{ width: '100%', borderCollapse: 'collapse', background: 'var(--bg-table)', border: '1px solid var(--border-subtle)', borderRadius: '8px', fontSize: '12.5px', overflow: 'hidden' }}>
 <thead>
 <tr style={{ background: 'var(--bg-table-head)', borderBottom: '1px solid var(--border-subtle)' }}>
 {headers.map((h, hIdx) => (
 <th key={hIdx} style={{ padding: '8px 12px', textAlign: 'inherit', fontWeight: 700, color: 'var(--text-main)' }}>{formatInline(h)}</th>
 ))}
 </tr>
 </thead>
 <tbody>
 {dataRows.map((row, rIdx) => (
 <tr key={rIdx} style={{ borderBottom: rIdx < dataRows.length - 1 ? '1px solid var(--border-subtle)' : 'none' }}>
 {row.map((cell, cIdx) => (
 <td key={cIdx} style={{ padding: '8px 12px', color: 'var(--text-muted)', lineHeight: '1.6' }}>{formatInline(cell)}</td>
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
 <div dir="auto" style={{ lineHeight: '1.75', fontSize: '13px', color: 'var(--text-main)' }}>
 {parts.map((part, idx) => {
 if (part.length >= 6 && part.startsWith(BT + BT + BT) && part.endsWith(BT + BT + BT)) {
 const lines = part.slice(3, -3).trim().split(NL);
 const firstLine = lines[0].trim();
 const isLang = firstLine.length > 0 && /^[a-zA-Z0-9_-]+$/.test(firstLine);
 const lang = isLang ? firstLine : '';
 const codeBody = lang ? lines.slice(1).join(NL) : lines.join(NL);
 const codeLines = codeBody.split(NL);
 const MAX = 200;
 const displayCode = codeLines.length > MAX
 ? codeLines.slice(0, MAX).join(NL) + NL + NL + '... (' + (codeLines.length - MAX) + ' more lines hidden)'
 : codeBody;
 return (
 <div key={idx} dir="ltr" style={{ margin: '12px 0', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border-subtle)', background: 'var(--bg-code)' }}>
 {lang && (
 <div style={{ padding: '4px 10px', background: 'rgba(255, 255, 255, 0.04)', fontSize: '11px', color: 'var(--text-dim)', borderBottom: '1px solid var(--border-subtle)' }}><span>{lang}</span></div>
 )}
 <pre style={{ margin: 0, padding: '10px 12px', fontSize: '12px', overflowX: 'auto', color: 'var(--code-text)', fontFamily: 'var(--font-mono, "JetBrains Mono", monospace)' }}>{displayCode}</pre>
 </div>
 );
 }
 const paragraphs = part.split(NL + NL);
 return paragraphs.map((para, pIdx) => {
 const lines = para.split(NL);
 const isTable = lines.length >= 2 && lines[0].trim().charAt(0) === '|' && lines[1].trim().indexOf('---') >= 0;
 if (isTable) return renderMarkdownTable(lines, idx + '-' + pIdx);
 return (
 <div key={idx + '-' + pIdx} style={{ marginBottom: pIdx < paragraphs.length - 1 ? '12px' : '0' }}>
 {lines.map((line, lIdx) => {
 const trimmed = line.trim();
 if (trimmed.startsWith('### ')) return <h4 key={lIdx} style={{ fontSize: '14px', fontWeight: 700, margin: '14px 0 6px', color: 'var(--text-main)' }}>{formatInline(trimmed.slice(4))}</h4>;
 if (trimmed.startsWith('## ')) return <h3 key={lIdx} style={{ fontSize: '15px', fontWeight: 700, margin: '16px 0 8px', color: 'var(--text-main)' }}>{formatInline(trimmed.slice(3))}</h3>;
 if (trimmed.startsWith('# ')) return <h2 key={lIdx} style={{ fontSize: '17px', fontWeight: 800, margin: '18px 0 8px', color: 'var(--text-main)' }}>{formatInline(trimmed.slice(2))}</h2>;
 if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
 return (
 <div key={lIdx} style={{ display: 'flex', gap: '8px', margin: '4px 0', alignItems: 'flex-start' }}>
 <span style={{ color: 'var(--accent-green)', lineHeight: '1.75' }}>{String.fromCharCode(8226)}</span>
 <span style={{ flex: 1 }}>{formatInline(trimmed.slice(2))}</span>
 </div>
 );
 }
 return <div key={lIdx}>{formatInline(line)}</div>;
 })}
 </div>
 );
 });
 })}
 </div>
 );
}
