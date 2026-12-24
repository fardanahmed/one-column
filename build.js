// Copies the site and the two libraries it uses into dist/. There is nothing to compile.
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
cpSync('site', 'dist', { recursive: true });
mkdirSync('dist/vendor');
for (const file of ['pdf.min.mjs', 'pdf.worker.min.mjs']) cpSync(`node_modules/pdfjs-dist/build/${file}`, `dist/vendor/${file}`);
for (const set of ['latin', 'latin-ext']) {
  for (const weight of [400, 700]) {
    const file = `carlito-${set}-${weight}-normal.woff2`;
    cpSync(`node_modules/@fontsource/carlito/files/${file}`, `dist/vendor/${file}`);
  }
}
cpSync('node_modules/pdfjs-dist/LICENSE', 'dist/vendor/LICENSE-pdfjs.txt');
cpSync('node_modules/@fontsource/carlito/LICENSE', 'dist/vendor/LICENSE-carlito.txt');
