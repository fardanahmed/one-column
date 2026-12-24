// The text of a PDF as PDF.js gives it, in the order of the file: node pdfjs.mjs <file>
import { readFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const doc = await getDocument({ data: new Uint8Array(readFileSync(process.argv[2])), verbosity: 0 }).promise;
for (let i = 1; i <= doc.numPages; i++) {
  const { items } = await (await doc.getPage(i)).getTextContent();
  process.stdout.write(items.map(({ str, hasEOL }) => str + (hasEOL ? '\n' : '')).join('') + '\n');
}
