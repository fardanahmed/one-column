// Copies the site and the two libraries it uses into dist/. There is nothing to compile.
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
cpSync('site', 'dist', { recursive: true });
mkdirSync('dist/vendor');
// The legacy build brings what older browsers lack. The other one stops in them.
for (const file of ['pdf.min.mjs', 'pdf.worker.min.mjs']) cpSync(`node_modules/pdfjs-dist/legacy/build/${file}`, `dist/vendor/${file}`);
const decoders = ['jbig2_nowasm_fallback.js', 'openjpeg_nowasm_fallback.js'];
const licenses = ['LICENSE_JBIG2', 'LICENSE_OPENJPEG', 'LICENSE_PDFJS_JBIG2', 'LICENSE_PDFJS_OPENJPEG'];
for (const file of [...decoders, ...licenses]) cpSync(`node_modules/pdfjs-dist/wasm/${file}`, `dist/vendor/${file}`);
cpSync('node_modules/pdfjs-dist/cmaps', 'dist/vendor/cmaps', { recursive: true });
for (const set of ['latin', 'latin-ext']) {
  for (const weight of [400, 700]) {
    const file = `carlito-${set}-${weight}-normal.woff2`;
    cpSync(`node_modules/@fontsource/carlito/files/${file}`, `dist/vendor/${file}`);
  }
}
cpSync('node_modules/pdfjs-dist/LICENSE', 'dist/vendor/LICENSE-pdfjs.txt');
cpSync('node_modules/@fontsource/carlito/LICENSE', 'dist/vendor/LICENSE-carlito.txt');
