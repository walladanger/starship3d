import esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const proj = path.resolve(here, '..');

// --debug emits an unminified twin so a browser stack trace is readable
const debug = process.argv.includes('--debug');

const result = await esbuild.build({
  entryPoints: [path.join(here, 'src', 'main.js')],
  bundle: true,
  format: 'iife',
  target: ['chrome110'],
  minify: !debug,
  sourcemap: false,
  legalComments: 'none',
  write: false,
  logLevel: 'info',
  loader: { '.jpg': 'dataurl', '.png': 'dataurl' }, // earth textures inline — page runs from file://
});

const js = result.outputFiles[0].text;
const html = readFileSync(path.join(here, 'index.html'), 'utf8');

// NOTE: function replacer — string replacers expand `$&`/`$`` inside minified code.
const out = html.replace('<!--BUNDLE-->', () => `<script>\n${js}\n</script>`);

mkdirSync(path.join(here, 'dist'), { recursive: true });
const name = debug ? 'starship-viewer.debug.html' : 'starship-viewer.html';
writeFileSync(path.join(here, 'dist', name), out);
if (!debug) writeFileSync(path.join(proj, 'starship-viewer.html'), out);
console.log(`bundle: ${(js.length / 1024).toFixed(0)} kB -> dist/${name}`);
