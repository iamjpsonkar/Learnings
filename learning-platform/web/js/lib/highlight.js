// Tiny regex-based syntax highlighter. Not a parser: it classifies comments, strings, numbers, keywords,
// builtins and function-call names, which is enough for readable code in lessons. Output is HTML-escaped.
import { escapeHtml } from './markdown.js';

const KW = {
  python: 'and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case',
  javascript: 'async await break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield',
  java: 'abstract boolean break case catch class const continue default do else enum extends final finally for if implements import instanceof interface new package private protected public return static super switch this throw throws try void volatile while',
  bash: 'if then else elif fi for while until do done case esac in function select time export local readonly return exit set unset source alias',
  sql: 'select from where group by order having limit offset insert into values update set delete create alter drop table index view database schema primary key foreign references unique check default not null and or in is like ilike between join inner left right outer full cross on as distinct union all case when then else end exists with returning begin commit rollback transaction constraint cascade asc desc',
  dockerfile: 'from run cmd label expose env add copy entrypoint volume user workdir arg onbuild stopsignal healthcheck shell as',
  hcl: 'resource variable output provider module data locals terraform for in if else dynamic lifecycle depends_on count for_each',
  nginx: 'server location upstream listen server_name root index proxy_pass return rewrite include events http worker_processes error_log access_log ssl_certificate ssl_certificate_key try_files add_header proxy_set_header',
  yaml: '', json: 'true false null', css: '', html: '', ini: '', jsx: 'async await break case catch class const continue default else export extends finally for from function if import in let new of return static super switch this throw try typeof var while yield',
};
const BUILTINS = {
  python: 'True False None self cls print len range int str float bool list dict set tuple enumerate zip map filter sorted sum min max abs open isinstance super type object Exception ValueError TypeError KeyError',
  javascript: 'true false null undefined console document window Math JSON Promise Array Object String Number Boolean Map Set Date Error require module exports process',
  bash: 'echo cd ls cat grep sed awk curl docker kubectl git sudo chmod chown mkdir rm cp mv tar ssh scp systemctl apt yum pip npm node python python3 helm terraform ansible aws gcloud az',
  sql: 'count sum avg min max coalesce nullif now current_date current_timestamp upper lower length substring cast int integer serial bigint text varchar boolean date timestamp numeric',
  java: 'true false null String Integer System List Map',
};
const COMMENT = { python: /#.*/y, bash: /#.*/y, yaml: /#.*/y, hcl: /(#|\/\/).*/y, dockerfile: /#.*/y, nginx: /#.*/y, ini: /[#;].*/y, sql: /--.*/y, javascript: /\/\/.*/y, java: /\/\/.*/y, jsx: /\/\/.*/y, css: /\/\*[\s\S]*?\*\//y, html: /<!--[\s\S]*?-->/y, json: null, text: null };
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//y;

const ALIAS = { py: 'python', js: 'javascript', node: 'javascript', ts: 'javascript', typescript: 'javascript', sh: 'bash', shell: 'bash', zsh: 'bash', console: 'bash', yml: 'yaml', tf: 'hcl', terraform: 'hcl', docker: 'dockerfile', conf: 'nginx', psql: 'sql', pgsql: 'sql', postgresql: 'sql', htm: 'html', xml: 'html', jinja: 'html', jinja2: 'html' };

const sets = {};
function setOf(map, lang) {
  const key = `${lang}:${map === KW ? 'k' : 'b'}`;
  if (!sets[key]) sets[key] = new Set((map[lang] || '').split(/\s+/).filter(Boolean));
  return sets[key];
}

export function normalizeLang(lang) {
  const l = String(lang || '').toLowerCase();
  return ALIAS[l] || l;
}

export function highlight(code, langIn) {
  const lang = normalizeLang(langIn);
  if (!lang || lang === 'text' || lang === 'plain') return escapeHtml(code);
  if (lang === 'html') return highlightHtml(code);
  const kw = setOf(KW, lang);
  const bi = setOf(BUILTINS, lang);
  const ci = lang === 'sql' || lang === 'dockerfile';
  const cm = COMMENT[lang];
  const out = [];
  let i = 0;
  const n = code.length;
  const wordRe = /[A-Za-z_][\w-]*/y;
  const numRe = /\b\d+(\.\d+)?([eE][+-]?\d+)?\b/y;
  while (i < n) {
    const ch = code[i];
    if (cm) { cm.lastIndex = i; const m = cm.exec(code); if (m && m.index === i && (lang !== 'sql' || true)) { out.push(span('c', m[0])); i += m[0].length; continue; } }
    if (['javascript', 'java', 'hcl', 'nginx', 'jsx', 'css'].includes(lang) && ch === '/' && code[i + 1] === '*') {
      BLOCK_COMMENT.lastIndex = i; const m = BLOCK_COMMENT.exec(code); if (m) { out.push(span('c', m[0])); i += m[0].length; continue; }
    }
    if (ch === '"' || ch === "'" || (ch === '`' && (lang === 'javascript' || lang === 'jsx'))) {
      let j = i + 1;
      const triple = lang === 'python' && code.startsWith(ch.repeat(3), i);
      if (triple) {
        const end = code.indexOf(ch.repeat(3), i + 3);
        j = end === -1 ? n : end + 3;
      } else {
        while (j < n && code[j] !== ch && code[j] !== '\n') { if (code[j] === '\\') j++; j++; }
        j = Math.min(n, j + 1);
      }
      out.push(span('s', code.slice(i, j)));
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch) && !/[\w]/.test(code[i - 1] || ' ')) {
      numRe.lastIndex = i; const m = numRe.exec(code); if (m) { out.push(span('n', m[0])); i += m[0].length; continue; }
    }
    if (/[A-Za-z_]/.test(ch)) {
      wordRe.lastIndex = i; const m = wordRe.exec(code);
      const w = m[0];
      const key = ci ? w.toLowerCase() : w;
      let cls = '';
      if (kw.has(key)) cls = 'k';
      else if (bi.has(w)) cls = 'b';
      else if (lang === 'yaml' && /^\s*:/.test(code.slice(i + w.length, i + w.length + 2)) ) cls = 'a';
      else if (lang === 'json') cls = '';
      else if (code[i + w.length] === '(' && lang !== 'sql') cls = 'f';
      out.push(cls ? span(cls, w) : escapeHtml(w));
      i += w.length;
      continue;
    }
    if ((lang === 'bash') && ch === '$' && /[A-Za-z_{(]/.test(code[i + 1] || '')) {
      const m = /\$(\{[^}]*\}|\([^)]*\)|[A-Za-z_]\w*)/y; m.lastIndex = i; const r = m.exec(code);
      if (r) { out.push(span('b', r[0])); i += r[0].length; continue; }
    }
    if (lang === 'bash' && ch === '-' && /[A-Za-z-]/.test(code[i + 1] || '') && /[\s]/.test(code[i - 1] || ' ')) {
      const m = /--?[A-Za-z][\w-]*/y; m.lastIndex = i; const r = m.exec(code);
      if (r) { out.push(span('o', r[0])); i += r[0].length; continue; }
    }
    out.push(escapeHtml(ch));
    i++;
  }
  let html = out.join('');
  if (lang === 'json' || lang === 'yaml') html = html.replace(/(<span class="tok-s">(?:&quot;[^<]*?&quot;|'[^<]*?')<\/span>)(\s*:)/g, (_, k, c) => k.replace('tok-s', 'tok-a') + c);
  return html;
}

function span(cls, text, escaped = false) {
  return `<span class="tok-${cls}">${escaped ? text : escapeHtml(text)}</span>`;
}

function highlightHtml(code) {
  const re = /<!--[\s\S]*?-->|<\/?[A-Za-z][^>]*>|\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g;
  let last = 0;
  let out = '';
  let m;
  while ((m = re.exec(code))) {
    out += escapeHtml(code.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('<!--')) out += span('c', t);
    else if (t.startsWith('{{') || t.startsWith('{%')) out += span('b', t);
    else {
      const mm = t.match(/^<(\/?)([A-Za-z][\w-]*)([\s\S]*?)(\/?)>$/);
      const attrs = escapeHtml(mm[3]).replace(/([\w:-]+)(=)(&quot;[\s\S]*?&quot;|'[^']*')/g, (_, a, eq, v) => `${span('a', a, true)}${eq}${span('s', v, true)}`);
      out += `${escapeHtml('<' + mm[1])}${span('k', mm[2])}${attrs}${escapeHtml(mm[4] + '>')}`;
    }
    last = m.index + t.length;
  }
  return out + escapeHtml(code.slice(last));
}
