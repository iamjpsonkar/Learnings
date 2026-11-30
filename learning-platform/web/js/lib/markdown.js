// Small, dependency-free Markdown renderer used both in the browser and in Node (build + tests).
// Safety model: everything is HTML-escaped; only a fixed allowlist of inline tags and a sanitised <img>
// pass through; link/image URLs are scheme-checked. Raw HTML blocks are not supported beyond <details>/<summary>.

const ALLOWED_TAGS = ['br', 'kbd', 'sub', 'sup', 'b', 'i', 'strong', 'em', 'u', 'mark', 'code'];
const SAFE_SCHEME = /^(https?:|mailto:|#|\/|\.{0,2}\/|[A-Za-z0-9_\-%.~@+]+(\/|$|\?|#))/;

export function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-') || 'section';
}

function isSafeUrl(url) {
  const u = url.trim();
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(u)) return /^(https?:|mailto:)/i.test(u);
  return SAFE_SCHEME.test(u) || u === '';
}

function parseAttrs(str) {
  const out = {};
  const re = /([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(str))) out[m[1].toLowerCase()] = m[2] !== undefined ? m[2] : m[3];
  return out;
}

export function renderInline(text, opts = {}) {
  const hold = [];
  const put = (html) => `\u0000${hold.push(html) - 1}\u0000`;
  let s = String(text);

  // code spans first so their content is never interpreted
  s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, __, code) => put(`<code>${escapeHtml(code.trim())}</code>`));

  // allowed raw tags (no attributes) and <img>
  s = s.replace(/<img\s+([^>]*?)\/?>/gi, (_, attrs) => {
    const a = parseAttrs(attrs);
    if (!a.src || !isSafeUrl(a.src)) return '';
    const src = opts.resolveImage ? opts.resolveImage(a.src) : a.src;
    if (!src) return '';
    const dims = ['width', 'height'].filter((k) => /^\d{1,4}%?$/.test(a[k] || '')).map((k) => ` ${k}="${a[k]}"`).join('');
    return put(`<img src="${escapeHtml(src)}" alt="${escapeHtml(a.alt || '')}"${dims} loading="lazy">`);
  });
  s = s.replace(new RegExp(`<(/?)(${ALLOWED_TAGS.join('|')})\\s*/?>`, 'gi'), (m, close, tag) => {
    tag = tag.toLowerCase();
    if (tag === 'br') return put('<br>');
    return put(`<${close}${tag}>`);
  });

  // autolinks <https://...>
  s = s.replace(/<((?:https?:\/\/|mailto:)[^\s>]+)>/g, (_, url) => put(anchor(url, escapeHtml(url), opts)));

  s = escapeHtml(s).replace(/&amp;(#?\w+);/g, '&$1;');

  // images then links; allow one level of nested [] in link text (e.g. [![badge](..)](..))
  s = s.replace(/!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\s*\)/g, (_, alt, src) => {
    const raw = decodeEntities(src);
    if (!isSafeUrl(raw)) return alt;
    const resolved = opts.resolveImage ? opts.resolveImage(raw) : raw;
    if (!resolved) return alt;
    return put(`<img src="${escapeHtml(resolved)}" alt="${alt}" loading="lazy">`);
  });
  s = s.replace(/\[((?:[^\[\]]|\[[^\]]*\])*)\]\(\s*([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\s*\)/g, (_, label, href) => {
    const raw = decodeEntities(href);
    if (!isSafeUrl(raw)) return label;
    return put(anchor(raw, renderEmphasis(label), opts));
  });
  // bare URLs
  s = s.replace(/(^|[\s(])((?:https?:\/\/)[^\s<)]+[^\s<).,;:!?])/g, (_, pre, url) => pre + put(anchor(decodeEntities(url), url, opts)));

  s = renderEmphasis(s);
  // restore (nested holds may reference earlier ones, so loop)
  for (let i = 0; i < 4 && /\u0000\d+\u0000/.test(s); i++) s = s.replace(/\u0000(\d+)\u0000/g, (_, n) => hold[+n]);
  return s;
}

function decodeEntities(s) {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
}

function renderEmphasis(s) {
  return s
    .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w])__([^_\n]+?)__(?!\w)/g, '$1<strong>$2</strong>')
    .replace(/(^|[^\w*])\*([^*\s][^*\n]*?)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_([^_\s][^_\n]*?)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~([^~\n]+?)~~/g, '<del>$1</del>');
}

function anchor(href, labelHtml, opts) {
  let h = href;
  let external = /^https?:/i.test(h);
  if (opts.resolveLink) {
    const r = opts.resolveLink(h);
    if (r === null) return labelHtml;
    if (r && typeof r === 'object') { h = r.href; external = !!r.external; }
  }
  const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
  return `<a href="${escapeHtml(h)}"${attrs}>${labelHtml}</a>`;
}

const reFence = /^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)[^`]*$/;
const reHeading = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const reHr = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const reUl = /^(\s*)([-*+])\s+(.*)$/;
const reOl = /^(\s*)(\d{1,9})[.)]\s+(.*)$/;
const reTableSep = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

function splitRow(line) {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') { cur += '|'; i++; } else if (t[i] === '|') { cells.push(cur.trim()); cur = ''; } else cur += t[i];
  }
  cells.push(cur.trim());
  return cells;
}

export function renderMarkdown(src, opts = {}) {
  const lines = String(src).replace(/\r\n?/g, '\n').split('\n');
  const ids = new Map();
  const out = [];
  const inline = (t) => renderInline(t, opts);
  const nextId = (text) => {
    const base = slugify(text);
    const n = ids.get(base) || 0;
    ids.set(base, n + 1);
    return n ? `${base}-${n}` : base;
  };

  const parseBlocks = (ls) => {
    const html = [];
    let i = 0;
    while (i < ls.length) {
      const line = ls[i];
      if (!line.trim()) { i++; continue; }

      let m = line.match(reFence);
      if (m) {
        const fence = m[1];
        const lang = (m[2] || '').toLowerCase();
        const body = [];
        i++;
        while (i < ls.length && !(ls[i].trim().startsWith(fence[0].repeat(fence.length)) && ls[i].trim().replace(new RegExp(`^\\${fence[0]}+`), '') === '')) body.push(ls[i++]);
        i++;
        const code = body.join('\n');
        const inner = opts.highlight ? opts.highlight(code, lang) : escapeHtml(code);
        html.push(`<pre class="code" data-lang="${escapeHtml(lang)}"><code>${inner}</code></pre>`);
        continue;
      }
      m = line.match(reHeading);
      if (m) {
        const level = m[1].length;
        const text = m[2];
        const id = opts.headingIds === false ? null : nextId(text);
        if (opts.toc && level <= 4) opts.toc.push({ level, text: text.replace(/[`*_]/g, ''), id });
        html.push(`<h${level}${id ? ` id="${escapeHtml(id)}"` : ''}>${inline(text)}</h${level}>`);
        i++;
        continue;
      }
      if (reHr.test(line)) { html.push('<hr>'); i++; continue; }

      if (/^\s*<\/?details[^>]*>\s*$/i.test(line)) { html.push(/<\//.test(line) ? '</details>' : '<details>'); i++; continue; }
      if (/^\s*<summary>[\s\S]*<\/summary>\s*$/i.test(line)) { html.push(`<summary>${inline(line.replace(/<\/?summary>/gi, ''))}</summary>`); i++; continue; }
      if (/^\s*<!--/.test(line)) { while (i < ls.length && !/-->/.test(ls[i])) i++; i++; continue; }

      if (/^\s{0,3}>/.test(line)) {
        const q = [];
        while (i < ls.length && /^\s{0,3}>/.test(ls[i])) q.push(ls[i++].replace(/^\s{0,3}>\s?/, ''));
        html.push(`<blockquote>${parseBlocks(q).join('')}</blockquote>`);
        continue;
      }
      if (line.includes('|') && i + 1 < ls.length && reTableSep.test(ls[i + 1]) && ls[i + 1].includes('-')) {
        const head = splitRow(line);
        i += 2;
        const rows = [];
        while (i < ls.length && ls[i].trim() && ls[i].includes('|')) rows.push(splitRow(ls[i++]));
        const th = head.map((c) => `<th>${inline(c)}</th>`).join('');
        const tb = rows.map((r) => `<tr>${head.map((_, k) => `<td>${inline(r[k] || '')}</td>`).join('')}</tr>`).join('');
        html.push(`<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`);
        continue;
      }
      if (reUl.test(line) || reOl.test(line)) {
        const res = parseList(ls, i, inline, parseBlocks);
        html.push(res.html);
        i = res.next;
        continue;
      }
      // paragraph
      const para = [line];
      i++;
      while (i < ls.length && ls[i].trim() && !reFence.test(ls[i]) && !reHeading.test(ls[i]) && !reHr.test(ls[i]) && !/^\s{0,3}>/.test(ls[i]) && !reUl.test(ls[i]) && !reOl.test(ls[i]) && !/^\s*<\/?(details|summary)/i.test(ls[i]) && !(ls[i].includes('|') && ls[i + 1] && reTableSep.test(ls[i + 1]) && ls[i + 1].includes('-'))) para.push(ls[i++]);
      html.push(`<p>${inline(para.map((p) => p.trim()).join('\n')).replace(/\n/g, ' ')}</p>`);
    }
    return html;
  };

  out.push(...parseBlocks(lines));
  return out.join('\n');
}

function parseList(ls, start, inline, parseBlocks) {
  const first = ls[start];
  const ordered = reOl.test(first) && !reUl.test(first);
  const baseIndent = (first.match(/^(\s*)/)[1] || '').replace(/\t/g, '    ').length;
  const items = [];
  let i = start;
  while (i < ls.length) {
    const line = ls[i];
    const mu = line.match(reUl);
    const mo = line.match(reOl);
    const m = ordered ? mo : mu;
    const indent = ((m && m[1]) || '').replace(/\t/g, '    ').length;
    if (!m || indent !== baseIndent) {
      if (!line.trim()) {
        // blank line: continue only if next non-blank is an indented continuation or sibling
        let j = i + 1;
        while (j < ls.length && !ls[j].trim()) j++;
        if (j >= ls.length) break;
        const ind = ls[j].match(/^(\s*)/)[1].replace(/\t/g, '    ').length;
        const sib = (ordered ? reOl : reUl).test(ls[j]) && ind === baseIndent;
        if (ind > baseIndent || sib) { items.length && items[items.length - 1].lines.push(''); i++; continue; }
        break;
      }
      const ind = line.match(/^(\s*)/)[1].replace(/\t/g, '    ').length;
      if (ind > baseIndent && items.length) { items[items.length - 1].lines.push(line.slice(Math.min(ind, baseIndent + 2))); i++; continue; }
      if (ind > baseIndent === false && !m && items.length && !reUl.test(line) && !reOl.test(line) && !/^\s{0,3}(#|>|```|~~~)/.test(line)) { items[items.length - 1].lines.push(line.trim()); i++; continue; }
      break;
    }
    items.push({ lines: [m[3]] });
    i++;
  }
  const tag = ordered ? 'ol' : 'ul';
  const lis = items.map((it) => {
    let text = it.lines[0];
    let cls = '';
    const task = text.match(/^\[([ xX])\]\s+(.*)$/);
    if (task) { text = task[2]; cls = task[1] === ' ' ? ' class="task"' : ' class="task done"'; }
    const rest = it.lines.slice(1);
    const nested = rest.length ? parseBlocks(rest) : [];
    return `<li${cls}>${inline(text)}${nested.join('')}</li>`;
  });
  return { html: `<${tag}>${lis.join('')}</${tag}>`, next: i };
}
