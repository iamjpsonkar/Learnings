// Question-format rules shared by the content validator (Node) and the in-browser AI quiz (untrusted model output).
// Pure functions with no DOM or Node APIs, so both environments can import them.
export const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
export const LANGS = ['python', 'javascript', 'bash', 'yaml', 'json', 'sql', 'dockerfile', 'nginx', 'html', 'css', 'hcl', 'text', 'java', 'ini', 'jsx'];
export const isStr = (v, min = 1) => typeof v === 'string' && v.trim().length >= min;
const isArr = (v) => Array.isArray(v);

export function validateQuestion(q, where, E, W) {
  if (!ID_RE.test(q.id || '')) E(`${where}: bad id "${q.id}"`);
  if (!['mcq', 'multi', 'tf', 'short'].includes(q.type)) { E(`${where}: bad type "${q.type}"`); return; }
  if (!['concept', 'code', 'debug', 'scenario'].includes(q.kind)) E(`${where}: bad kind "${q.kind}"`);
  if (![1, 2, 3].includes(q.difficulty)) E(`${where}: difficulty must be 1, 2 or 3`);
  if (!isStr(q.prompt, 8)) E(`${where}: prompt too short`);
  if (!isStr(q.explain, 8)) E(`${where}: needs explain`);
  if (!isStr(q.hint)) W(`${where}: no hint`);
  if ((q.kind === 'code' || q.kind === 'debug') && !(q.code && isStr(q.code.code) && LANGS.includes(q.code.lang))) E(`${where}: kind ${q.kind} requires code {lang, code}`);
  if (q.type === 'mcq' || q.type === 'multi') {
    if (!isArr(q.options) || q.options.length < 3 || q.options.length > 5) { E(`${where}: options must have 3-5 entries`); return; }
    if (new Set(q.options).size !== q.options.length) E(`${where}: duplicate options`);
    if (q.options.some((o) => /all of the above|none of the above/i.test(o))) W(`${where}: avoid "all/none of the above"`);
    const n = q.options.length;
    if (q.type === 'mcq') {
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= n) E(`${where}: mcq answer must be a valid option index`);
    } else if (!isArr(q.answer) || q.answer.length < 2 || q.answer.some((a) => !Number.isInteger(a) || a < 0 || a >= n) || new Set(q.answer).size !== q.answer.length) {
      E(`${where}: multi answer must be >= 2 distinct valid indexes`);
    } else if (q.answer.length === n) W(`${where}: multi answer selects every option`);
    const correct = new Set(q.type === 'mcq' ? [q.answer] : q.answer || []);
    for (const k of Object.keys(q.wrong || {})) {
      if (!/^\d+$/.test(k) || +k >= n) E(`${where}: wrong key "${k}" invalid`);
      else if (correct.has(+k)) E(`${where}: wrong["${k}"] explains a correct option`);
    }
    const missing = q.options.map((_, i) => i).filter((i) => !correct.has(i) && !(q.wrong && isStr(q.wrong[String(i)])));
    if (missing.length) W(`${where}: no wrong-answer explanation for option(s) ${missing.join(',')}`);
  } else if (q.type === 'tf') {
    if (typeof q.answer !== 'boolean') E(`${where}: tf answer must be boolean`);
  } else if (q.type === 'short') {
    if (!isArr(q.accept) || q.accept.length === 0 || q.accept.some((a) => !isStr(a) || a !== a.toLowerCase())) E(`${where}: short needs non-empty lower-case accept[]`);
    if (!isStr(q.modelAnswer)) E(`${where}: short needs modelAnswer`);
  }
}

