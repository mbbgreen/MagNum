export interface Attachment {
  id: string;
  name: string;
  size: number;
  type: string;
  base64?: string;
  url?: string;
  file?: string;
}

export interface EditSummary { id: number; file: string; added: number; deleted: number; status?: string; isNew?: boolean; }
export interface DiffLineData { type: 'add' | 'del' | 'ctx'; text: string; }
export interface EditDetail { id: number; file: string; status?: string; added: number; deleted: number; truncated?: boolean; isNew?: boolean; diff: DiffLineData[]; }

export interface ChatMessage {
  id: string;
  role: 'user' | 'agent';
  text: string;
  skill?: string;
  thought?: string;
  action?: string;
  isError?: boolean;
  timestamp?: string;
  ts?: number;
  attachments?: Attachment[];
  edits?: EditSummary[];
  files?: string[];
  file?: string;
  command?: string;
}

export interface FileNode {
  name: string;
  relPath: string;
  isDir: boolean;
  children?: FileNode[];
}

export type ModelProvider = 'deepseek' | 'gemini' | 'chatgpt' | 'zai';
export type ZaiThinkingLevel = 'low' | 'high' | 'max';

export interface SessionMeta {
  id: string;
  title: string;
  updatedAt: string;
  workspacePath?: string;
  provider?: ModelProvider;
}

export interface PatchProposal {
  file: string;
  search?: string;
  replace?: string;
}

export type RightPanelTab = 'changes' | 'browser' | 'terminal' | 'files' | null;

export interface BrowserViewState {
  url: string;
  title: string;
  isLoading: boolean;
  viewport?: { width: number; height: number };
  screenshot: string | null;
  textPreview?: string;
}

export interface AppSettings {
  // General & Startup & Notifications
  showTips: boolean;
  startupRestore: 'default' | 'clean';
  systemNotifications: boolean;
  warningNotifications: boolean;
  completionSound: boolean;

  // Appearance
  toolDensity: 'compact' | 'detailed';
  chatWidth: 'narrow' | 'default' | 'wide';
  codeWordWrap: boolean;
  reduceTransparency: boolean;
  uiZoom: number;
  codeFontSize: number;

  // Agents
  submitWithCtrlEnter: boolean;
  newMessageBehavior: 'queue' | 'interrupt';
  webSearchTool: boolean;
  autoAcceptWebSearch: boolean;
  readAccess: 'workspace' | 'system';
  fileDeletionProtection: boolean;
  externalFileProtection: boolean;
  commandAllowlist: string[];
  commandDenylist: string[];

  // Browser & Network
  browserProtection: boolean;
  openLocalLinks: boolean;
  httpMode: 'HTTP/2' | 'HTTP/1.1';
  proxyUrl: string;
  context7ApiKey: string;
  searxngUrl: string;

  // Code Intelligence
  indexForInstantGrep: boolean;
  respectGitignore: boolean;
}

export interface QueuedPrompt {
  id: string;
  text: string;
  attachments: Attachment[];
  skillId: string | null;
}

export interface FileContentMeta {
  isBinary?: boolean;
  isImage?: boolean;
  imageDataUrl?: string | null;
  error?: string;
}

