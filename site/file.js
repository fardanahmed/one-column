/** What is in a file, by its bytes. The name can say anything. */
export function contentOf(bytes, calledPdf) {
  const start = String.fromCharCode(...bytes.subarray(0, 1024));
  if (!start) return { problem: 'This file is empty.' };
  if (start.includes('%PDF-')) return { pdf: true };
  if (/^(PK\x03\x04|\xD0\xCF\x11\xE0|\{\\rtf)/.test(start)) {
    return { problem: 'This is a Word file or something like it. Save it as a PDF first, then open the PDF here.' };
  }
  if (/^(\xFF\xD8\xFF|\x89PNG|GIF8|RIFF|....ftyp)/s.test(start)) return { problem: 'This is a picture. Software does not read what is in it.' };
  if (calledPdf) return { problem: 'This is not a PDF, whatever its name says. Download or save it again.' };
  const wide = { '\xFF\xFE': 'utf-16le', '\xFE\xFF': 'utf-16be' }[start.slice(0, 2)];
  if (!wide && start.includes('\0')) return { problem: 'This is not a PDF and not a text file.' };
  if (bytes.length > 200_000) return { problem: 'This text is too long for a resume.' };
  try {
    return { text: new TextDecoder(wide ?? 'utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes) }; // An old Windows editor.
  }
}
