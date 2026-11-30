// Cache-busting for a site with no bundler. GitHub Pages sends `cache-control: max-age=600` on every file, so for ten minutes
// after a deploy a browser can run an OLD module next to a NEW one (for example a fresh index.html with a cached main.js), which
// can break the app. The build stamps every module, stylesheet and data URL with an id derived from the file contents, so each
// deploy is one consistent, uniquely-addressed set of files. Pure functions so they can be tested.
import crypto from 'node:crypto';

const withV = (spec, id) => (spec.includes('?') ? spec : `${spec}?v=${id}`);

/** Append ?v=id to relative .js specifiers in static `import/export ... from` and dynamic `import()` calls. */
export function bustModuleImports(source, id) {
  return source
    .replace(/(\bfrom\s*)(['"])(\.{1,2}\/[^'"\n]*?\.js)\2/g, (_, a, q, spec) => `${a}${q}${withV(spec, id)}${q}`)
    .replace(/(\bimport\s*\(\s*)(['"])(\.{1,2}\/[^'"\n]*?\.js)\2/g, (_, a, q, spec) => `${a}${q}${withV(spec, id)}${q}`)
    .replace(/(\bimport\s*)(['"])(\.{1,2}\/[^'"\n]*?\.js)\2/g, (_, a, q, spec) => `${a}${q}${withV(spec, id)}${q}`); // side-effect imports
}

/** Append ?v=id to local js/ and css/ asset references in src= and href= attributes. */
export function bustHtml(html, id) {
  return html.replace(/\b(src|href)=(["'])((?:js|css)\/[^"'?#]+\.(?:js|css))\2/g, (_, attr, q, url) => `${attr}=${q}${url}?v=${id}${q}`);
}

/** Stable short id from named byte buffers: changes whenever any input changes, independent of file order. */
export function buildId(entries) {
  const h = crypto.createHash('sha1');
  for (const { name, bytes } of [...entries].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    h.update(name);
    h.update('\0');
    h.update(bytes);
    h.update('\0');
  }
  return h.digest('hex').slice(0, 10);
}
