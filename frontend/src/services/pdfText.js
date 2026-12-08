/**
 * Reads the text of a PDF in the browser, as printed lines: one array of cells per line, top to
 * bottom, each line's cells left to right. The file never leaves the computer for this.
 *
 * The PDF library is large, so it is downloaded only when a file is actually read.
 */
export const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_PAGES = 20;

export async function readPdfLines(file) {
  const [pdfjs, { default: workerUrl }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  try {
    const lines = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n += 1) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      // Pieces of text at (nearly) the same height are one printed line.
      const rows = [];
      for (const item of content.items) {
        if (!item.str || !item.str.trim()) continue;
        const y = item.transform[5];
        let row = rows.find((r) => Math.abs(r.y - y) <= 2);
        if (!row) rows.push((row = { y, cells: [] }));
        row.cells.push({ x: item.transform[4], text: item.str });
      }
      rows.sort((a, b) => b.y - a.y); // PDF heights grow upward
      for (const row of rows) lines.push(row.cells.sort((a, b) => a.x - b.x).map((cell) => cell.text));
    }
    return lines;
  } finally {
    doc.destroy();
  }
}
