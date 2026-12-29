// Loads the PDF and Excel readers only when a file is chosen, so the app itself opens fast.
import { readStatement } from '../shared/files.js';

let pdf = null;
async function pdfjs() {
  if (!pdf) {
    const [lib, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
    lib.GlobalWorkerOptions.workerSrc = worker.default; pdf = lib;
  }
  return pdf;
}
const loadXlsx = () => import('@e965/xlsx');

export async function readFile(file, password) {
  if (file.size > 40e6) throw new Error('That file is over 40 MB. Download a shorter period from your bank.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  return readStatement(bytes, file.name, password, { pdfjs: isPdf ? await pdfjs() : null, loadXlsx });
}
