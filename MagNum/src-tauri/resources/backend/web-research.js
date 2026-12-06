'use strict';

let parseHTML = null;
let Readability = null;
let TurndownService = null;
let turndownGfm = null;
try { ({ parseHTML } = require('linkedom')); } catch {}
try { ({ Readability } = require('@mozilla/readability')); } catch {}
try { TurndownService = require('turndown'); } catch {}
try { ({ gfm: turndownGfm } = require('turndown-plugin-gfm')); } catch {}

let UndiciProxyAgent = null;
let undiciFetch = null;
try { ({ ProxyAgent: UndiciProxyAgent, fetch: undiciFetch } = require('undici')); } catch {}

const OFFICIAL_DOMAIN_RE = /(?:^|\.)(docs\.|developer\.mozilla\.org|react\.dev|nextjs\.org|tauri\.app|v2\.tauri\.app|vuejs\.org|svelte\.dev|typescriptlang\.org|nodejs\.org|python\.org|doc\.rust-lang\.org|docs\.rs|crates\.io|npmjs\.com|pypi\.org|github\.com|raw\.githubusercontent\.com|stackoverflow\.com|vite\.dev|tailwindcss\.com)/i;
const SPAM_DOMAIN_RE = /(?:^|\.)(pinterest\.|quora\.com|facebook\.com|instagram\.com|tiktok\.com|linkedin\.com)/i;

const CACHE_TTL_MS = 20 * 60 * 1000;
const UA_LIST = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'
];

function pickUa() {
  return UA_LIST[Math.floor(Math.random() * UA_LIST.length)];
}

function isAllowedHttpUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (u.hostname === '169.254.169.254' || u.hostname === '0.0.0.0') return false;
    return true;
  } catch {
    return false;
  }
}

function decodeDdgRedirect(href) {
  if (!href) return '';
  let raw = String(href).trim();
  if (raw.startsWith('//')) raw = 'https:' + raw;
  try {
    const u = new URL(raw, 'https://duckduckgo.com');
    const uddg = u.searchParams.get('uddg');
    if (uddg) return uddg;
    if (/duckduckgo\.com\/y\.js/i.test(raw)) return '';
    return u.toString();
  } catch {
    return raw.startsWith('http') ? raw : '';
  }
}

function stripHtmlBasic(html) {
  return String(html || '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, '')
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, '')
    .replace(/<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/gi, (_, c) => `\n\`\`\`\n${c.replace(/<[^>]+>/g, '')}\n\`\`\`\n`)
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, t) => `\n${'#'.repeat(Number(n))} ${t.replace(/<[^>]+>/g, '').trim()}\n`)
    .replace(/<(?:p|div|li|tr|br)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function htmlToCleanMarkdown(html, url) {
  if (!html || typeof html !== 'string') return { title: '', markdown: '' };

  if (parseHTML && Readability) {
    try {
      const { document } = parseHTML(html);
      let article = null;
      try {
        const reader = new Readability(document, { charThreshold: 120 });
        article = reader.parse();
      } catch {}

      const title = (article && article.title) || (document.querySelector('title')?.textContent || '').trim();
      const targetHtml = (article && article.content)
        || document.querySelector('main, article, [role="main"], .markdown-body, .prose')?.innerHTML
        || document.body?.innerHTML
        || html;

      if (TurndownService) {
        const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
        if (turndownGfm) td.use(turndownGfm);
        td.remove(['script', 'style', 'noscript', 'svg', 'nav', 'footer', 'aside']);
        const md = td.turndown(targetHtml).replace(/\n{3,}/g, '\n\n').trim();
        return { title, markdown: md };
      }
      return { title, markdown: stripHtmlBasic(targetHtml) };
    } catch {}
  }

  const tm = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return { title: tm ? tm[1].replace(/\s+/g, ' ').trim() : '', markdown: stripHtmlBasic(html) };
}

function pickRelevantExcerpt(markdown, query, maxChars = 3500) {
  const lines = String(markdown || '').split('\n');
  if (markdown.length <= maxChars) return markdown;
  const terms = String(query || '').toLowerCase().split(/\s+/).filter(w => w.length >= 3);
  if (!terms.length) return markdown.slice(0, maxChars) + '\n... [truncated]';

  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < lines.length; i++) {
    const win = lines.slice(i, i + 25).join('\n').toLowerCase();
    let score = 0;
    for (const t of terms) if (win.includes(t)) score++;
    if (score > bestScore) { bestScore = score; bestIdx = i; }
  }
  const start = Math.max(0, bestIdx - 3);
  return lines.slice(start, start + 80).join('\n').slice(0, maxChars);
}

class WebResearchEngine {
  constructor(options = {}) {
    this.settings = {};
    this.browserFallback = typeof options.browserFallback === 'function' ? options.browserFallback : null;
    this.searchCache = new Map();
    this.pageCache = new Map();
    this._proxyAgent = null;
    this._proxyUrlCached = '';
  }

  setSettings(s = {}) {
    this.settings = { ...this.settings, ...s };
  }

  setBrowserFallback(fn) {
    this.browserFallback = typeof fn === 'function' ? fn : null;
  }

  _getDispatcher() {
    const pUrl = String(this.settings.proxyUrl || process.env.MAGNUM_PROXY_URL || '').trim();
    if (!pUrl || !UndiciProxyAgent) return undefined;
    if (pUrl !== this._proxyUrlCached) {
      this._proxyUrlCached = pUrl;
      try { this._proxyAgent = new UndiciProxyAgent(pUrl); } catch { this._proxyAgent = null; }
    }
    return this._proxyAgent || undefined;
  }

  async _httpGet(url, { headers = {}, timeoutMs = 10000 } = {}) {
    const dispatcher = this._getDispatcher();
    const doFetch = (dispatcher && undiciFetch) ? undiciFetch : fetch;
    const opts = {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': pickUa(),
        'Accept-Language': 'en-US,en;q=0.9',
        ...headers
      }
    };
    if (dispatcher && undiciFetch) opts.dispatcher = dispatcher;
    return await doFetch(url, opts);
  }

  _pruneCache(map, max = 40) {
    const now = Date.now();
    for (const [k, v] of map) {
      if (now - v.ts > CACHE_TTL_MS) map.delete(k);
    }
    while (map.size > max) {
      const firstKey = map.keys().next().value;
      map.delete(firstKey);
    }
  }

  async _searchContext7(query, library, language) {
    try {
      const u = new URL('https://context7.com/api/v3/search');
      u.searchParams.set('query', query);
      u.searchParams.set('type', 'json');
      if (library) u.searchParams.set('library', library);
      if (language) u.searchParams.set('language', language);
      const headers = { Accept: 'application/json' };
      const apiKey = String(this.settings.context7ApiKey || '').trim();
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const res = await this._httpGet(u.toString(), { headers, timeoutMs: 6500 });
      if (res.status === 404 || !res.ok) return [];
      const data = await res.json();
      const snippets = [];

      for (const s of (data.codeSnippets || [])) {
        const code = (s.codeList || []).slice(0, 2).map(c =>
          '```' + (c.language || '') + '\n' + String(c.code || '').slice(0, 1400) + '\n```'
        ).join('\n');
        snippets.push({
          rank: s.rank ?? 999,
          library: s.libraryId || '',
          title: s.codeTitle || '',
          url: s.pageId && /^https?:\/\//i.test(s.pageId) ? s.pageId : '',
          text: [s.codeDescription, code].filter(Boolean).join('\n')
        });
      }
      for (const s of (data.infoSnippets || [])) {
        snippets.push({
          rank: s.rank ?? 999,
          library: s.libraryId || '',
          title: s.breadcrumb || s.title || '',
          url: s.pageId && /^https?:\/\//i.test(s.pageId) ? s.pageId : '',
          text: String(s.content || '').slice(0, 1400)
        });
      }
      snippets.sort((a, b) => a.rank - b.rank);
      return snippets.slice(0, 5);
    } catch {
      return [];
    }
  }

  async _searchDdgHtml(query) {
    const parseHtmlResults = (html, isLite = false) => {
      const out = [];
      if (parseHTML) {
        const { document } = parseHTML(html);
        if (!isLite) {
          for (const card of Array.from(document.querySelectorAll('.result'))) {
            const a = card.querySelector('.result__a');
            if (!a) continue;
            const url = decodeDdgRedirect(a.getAttribute('href'));
            if (!url || !isAllowedHttpUrl(url)) continue;
            const snip = card.querySelector('.result__snippet');
            out.push({
              title: (a.textContent || '').trim(),
              url,
              snippet: (snip?.textContent || '').trim(),
              engine: 'duckduckgo'
            });
          }
        } else {
          for (const a of Array.from(document.querySelectorAll('a.result-link'))) {
            const url = decodeDdgRedirect(a.getAttribute('href'));
            if (!url || !isAllowedHttpUrl(url)) continue;
            const snip = a.closest('tr')?.nextElementSibling?.querySelector('.result-snippet');
            out.push({
              title: (a.textContent || '').trim(),
              url,
              snippet: (snip?.textContent || '').trim(),
              engine: 'duckduckgo-lite'
            });
          }
        }
        return out;
      }
      const re = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      let m;
      while ((m = re.exec(html)) !== null && out.length < 10) {
        const url = decodeDdgRedirect(m[1]);
        if (url && isAllowedHttpUrl(url)) {
          out.push({ title: m[2].replace(/<[^>]+>/g, '').trim(), url, snippet: '', engine: 'duckduckgo' });
        }
      }
      return out;
    };

    try {
      const res = await this._httpGet(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, { timeoutMs: 7000 });
      if (res.ok && res.status === 200) {
        const list = parseHtmlResults(await res.text(), false);
        if (list.length) return list;
      }
    } catch {}

    try {
      const res = await this._httpGet(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`, { timeoutMs: 7000 });
      if (res.ok && res.status === 200) {
        return parseHtmlResults(await res.text(), true);
      }
    } catch {}
    return [];
  }

  async _searchContextDev(query) {
    try {
      const res = await this._httpGet(`https://s.context.dev/${encodeURIComponent(query)}`, {
        headers: { Accept: 'application/json' },
        timeoutMs: 7000
      });
      if (!res.ok) return [];
      const data = await res.json();
      const arr = Array.isArray(data) ? data : (data.results || data.data || []);
      return arr
        .filter(r => r && r.url && isAllowedHttpUrl(r.url))
        .map(r => ({
          title: String(r.title || r.url).trim(),
          url: String(r.url).trim(),
          snippet: String(r.description || r.snippet || '').trim(),
          engine: 'context.dev'
        }));
    } catch {
      return [];
    }
  }

  async _searchSearxng(query) {
    const base = String(this.settings.searxngUrl || '').trim().replace(/\/+$/, '');
    if (!base || !isAllowedHttpUrl(base)) return [];
    try {
      const res = await this._httpGet(`${base}/search?q=${encodeURIComponent(query)}&format=json`, {
        headers: { Accept: 'application/json' },
        timeoutMs: 7000
      });
      if (!res.ok) return [];
      const data = await res.json();
      return (data.results || [])
        .filter(r => r && r.url && isAllowedHttpUrl(r.url))
        .map(r => ({
          title: String(r.title || r.url).trim(),
          url: String(r.url).trim(),
          snippet: String(r.content || '').trim(),
          engine: 'searxng'
        }));
    } catch {
      return [];
    }
  }

  async _searchStackOverflow(query) {
    if (!/(error|exception|failed|cannot|undefined|typescript|react|rust|tauri|node|python|css|sql|npm|cargo|stack)/i.test(query)) {
      return [];
    }
    try {
      const u = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&pagesize=4&q=${encodeURIComponent(query)}`;
      const res = await this._httpGet(u, { headers: { Accept: 'application/json' }, timeoutMs: 5500 });
      if (!res.ok) return [];
      const data = await res.json();
      return (data.items || [])
        .filter(it => it && it.link)
        .map(it => ({
          title: `[SO${it.is_answered ? ' ✓' : ''}] ${it.title}`,
          url: it.link,
          snippet: `Score: ${it.score} | Tags: ${(it.tags || []).join(', ')}`,
          engine: 'stackoverflow'
        }));
    } catch {
      return [];
    }
  }

  async search({ query, library = '', language = '', fetch_top = 2 }) {
    const q = String(query || '').trim();
    if (!q) return { error: 'Empty search query.' };

    const topCount = Math.min(3, Math.max(0, Number(fetch_top ?? 2)));
    const cacheKey = `${q}||${library}||${language}||${topCount}`;
    const cached = this.searchCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return cached.value;
    }

    const [docsSnippets, ddgRes, soRes, searxRes] = await Promise.all([
      this._searchContext7(q, library, language),
      this._searchDdgHtml(q),
      this._searchStackOverflow(q),
      this._searchSearxng(q)
    ]);

    let webList = [...searxRes, ...ddgRes, ...soRes];
    if (webList.length < 3) {
      const ctxRes = await this._searchContextDev(q);
      webList.push(...ctxRes);
    }

    // Deduplicate and prioritize official docs over SEO farms
    const seen = new Set();
    const ranked = [];
    for (const r of webList) {
      const normUrl = r.url.split('#')[0];
      if (seen.has(normUrl) || SPAM_DOMAIN_RE.test(normUrl)) continue;
      seen.add(normUrl);
      const score = OFFICIAL_DOMAIN_RE.test(normUrl) ? 10 : 1;
      ranked.push({ ...r, _score: score });
    }
    ranked.sort((a, b) => b._score - a._score);
    const topLinks = ranked.slice(0, 8).map(({ _score, ...rest }) => rest);

    // Deep research: auto-fetch top N web pages in parallel inside the same tool call
    const deepPages = [];
    if (topCount > 0 && topLinks.length > 0) {
      const toFetch = topLinks.slice(0, topCount);
      const fetched = await Promise.all(toFetch.map(item =>
        this.fetchPage({ url: item.url, start_line: 1, end_line: 200, query: q }).catch(() => null)
      ));
      for (const f of fetched) {
        if (f && !f.error && f.markdown) {
          deepPages.push({
            url: f.url,
            title: f.title,
            source: f.source,
            excerpt: pickRelevantExcerpt(f.markdown, q, 3200)
          });
        }
      }
    }

    const sourcesUsed = Array.from(new Set([
      ...(docsSnippets.length ? ['context7'] : []),
      ...topLinks.map(l => l.engine)
    ]));

    const result = {
      query: q,
      sourcesUsed,
      officialDocs: docsSnippets,
      webResults: topLinks,
      deepPages
    };
    this.searchCache.set(cacheKey, { ts: Date.now(), value: result });
    this._pruneCache(this.searchCache, 50);
    return result;
  }

  async _fetchViaJina(url) {
    try {
      const res = await this._httpGet(`https://r.jina.ai/${url}`, {
        headers: { Accept: 'text/plain' },
        timeoutMs: 12000
      });
      if (!res.ok) return null;
      const text = (await res.text()).trim();
      if (text.length < 100) return null;
      return { title: '', markdown: text, source: 'r.jina.ai' };
    } catch {
      return null;
    }
  }

  async _fetchViaContextDev(url) {
    try {
      const res = await this._httpGet(`https://r.context.dev/${url}`, {
        headers: { Accept: 'text/markdown, text/plain' },
        timeoutMs: 12000
      });
      if (!res.ok) return null;
      const text = (await res.text()).trim();
      if (text.length < 100) return null;
      return { title: '', markdown: text, source: 'r.context.dev' };
    } catch {
      return null;
    }
  }

  async fetchPage({ url, start_line = 1, end_line = 150, query = '', discover_llms = false }) {
    const rawUrl = String(url || '').trim();
    if (!isAllowedHttpUrl(rawUrl)) {
      return { error: `Invalid or disallowed URL: "${rawUrl}"` };
    }

    let targetUrl = rawUrl;
    if (discover_llms) {
      const u = new URL(rawUrl);
      targetUrl = `${u.origin}/llms.txt`;
    }

    let cached = this.pageCache.get(targetUrl);
    if (!cached || Date.now() - cached.ts >= CACHE_TTL_MS) {
      let title = '';
      let markdown = '';
      let source = 'direct';

      // 1. Try direct HTTP fetch (prefers markdown if server supports Accept: text/markdown)
      try {
        const res = await this._httpGet(targetUrl, {
          headers: { Accept: 'text/markdown, text/plain;q=0.9, text/html;q=0.8' },
          timeoutMs: 9000
        });
        if (res.ok) {
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          const body = await res.text();
          const looksLikeHtml = /^\s*<!doctype|^\s*<html/i.test(body);
          if (!looksLikeHtml && (ct.includes('markdown') || ct.includes('text/plain') || targetUrl.endsWith('.md') || targetUrl.endsWith('llms.txt'))) {
            markdown = body.trim();
            source = 'markdown-native';
          } else if (body && !(discover_llms && looksLikeHtml)) {
            const parsed = htmlToCleanMarkdown(body, targetUrl);
            title = parsed.title;
            markdown = parsed.markdown;
            source = 'readability';
          }
        }
      } catch {}

      // 2. If empty/SPA shell or blocked -> free JS-rendering Markdown proxies (Jina -> Context.dev -> Playwright)
      const looksEmptyOrBlocked = markdown.length < 220 || /enable javascript|checking your browser|just a moment/i.test(markdown.slice(0, 400));
      if (looksEmptyOrBlocked && !discover_llms) {
        const jina = await this._fetchViaJina(targetUrl);
        if (jina && jina.markdown.length > markdown.length) {
          markdown = jina.markdown;
          source = jina.source;
        } else {
          const cdev = await this._fetchViaContextDev(targetUrl);
          if (cdev && cdev.markdown.length > markdown.length) {
            markdown = cdev.markdown;
            source = cdev.source;
          } else if (this.browserFallback) {
            const bf = await this.browserFallback(targetUrl).catch(() => null);
            if (bf && bf.html) {
              const parsed = htmlToCleanMarkdown(bf.html, bf.url || targetUrl);
              if (parsed.markdown.length > markdown.length) {
                title = bf.title || parsed.title;
                markdown = parsed.markdown;
                source = 'headless-browser';
              }
            }
          }
        }
      }

      if (discover_llms && !markdown && targetUrl !== rawUrl) {
        return this.fetchPage({ url: rawUrl, start_line, end_line, query, discover_llms: false });
      }

      if (!markdown) {
        return { error: `Could not extract readable content from ${targetUrl}` };
      }

      cached = { ts: Date.now(), title, markdown, source, url: targetUrl };
      this.pageCache.set(targetUrl, cached);
      this._pruneCache(this.pageCache, 40);
    }

    let lines = cached.markdown.split('\n');
    const qFilter = String(query || '').trim().toLowerCase();
    if (qFilter) {
      const terms = qFilter.split(/\s+/).filter(Boolean);
      const matched = [];
      for (let i = 0; i < lines.length; i++) {
        const low = lines[i].toLowerCase();
        if (terms.some(t => low.includes(t))) {
          const from = Math.max(0, i - 2);
          const to = Math.min(lines.length, i + 8);
          for (let k = from; k < to; k++) matched.push(`${k + 1} | ${lines[k]}`);
          matched.push('---');
          i = to - 1;
        }
        if (matched.length >= 250) break;
      }
      return {
        url: cached.url,
        title: cached.title,
        source: cached.source,
        markdown: cached.markdown,
        totalLines: lines.length,
        startLine: 1,
        endLine: lines.length,
        filteredLines: matched.join('\n') || `No lines matched "${query}".`
      };
    }

    const s = Math.max(1, Number(start_line) || 1);
    const e = Math.min(lines.length, Math.max(s, Number(end_line) || (s + 149)));
    const slice = [];
    for (let i = s; i <= e; i++) slice.push(`${i} | ${lines[i - 1]}`);

    return {
      url: cached.url,
      title: cached.title,
      source: cached.source,
      markdown: cached.markdown,
      totalLines: lines.length,
      startLine: s,
      endLine: e,
      windowText: slice.join('\n')
    };
  }
}

module.exports = WebResearchEngine;
