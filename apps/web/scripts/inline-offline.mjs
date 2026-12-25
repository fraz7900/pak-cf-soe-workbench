// Folds the offline build's script, styles and public data into one HTML file.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}dist-offline/`;
const dataDir = `${root}public/data/`;

/** Replaces the one tag that matches; a build that changed shape must fail here. */
function replaceOnce(html, pattern, replacement) {
  const found = html.match(new RegExp(pattern, 'g')) ?? [];
  if (found.length !== 1) throw new Error(`Expected one match for ${pattern}, found ${found.length}`);
  return html.replace(pattern, replacement);
}

const asset = (path) => readFileSync(`${out}${path}`, 'utf-8');

let html = asset('index.html');
let script = '';
html = replaceOnce(html, /<script type="module" crossorigin src="\.\/([^"]+)"><\/script>/, (_, path) => {
  // Neither sequence may appear as it is inside a script element.
  script = asset(path).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '\\x3C!--');
  return '';
});
html = replaceOnce(html, /<link rel="stylesheet" crossorigin href="\.\/([^"]+)">/, (_, path) => {
  return `<style>${asset(path).replace(/<\/style/gi, '<\\/style')}</style>`;
});

const data = Object.fromEntries(
  readdirSync(dataDir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => [name, JSON.parse(readFileSync(`${dataDir}${name}`, 'utf-8'))]),
);
const hash = createHash('sha256').update(script).digest('base64');
const built = new Date().toLocaleDateString('en-CA');

html = replaceOnce(html, /script-src 'self';/, () => `script-src 'sha256-${hash}';`);
html = replaceOnce(html, /<\/head>/, () => `<meta name="offline-built" content="${built}" /></head>`);
html = replaceOnce(
  html,
  /<\/body>/,
  () =>
    `<script id="offline-data" type="application/json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>` +
    `<script type="module">${script}</script></body>`,
);

writeFileSync(`${out}cf-workbench-offline.html`, html);
console.log(`cf-workbench-offline.html: ${(Buffer.byteLength(html) / 1e6).toFixed(1)} MB, built ${built}`);
