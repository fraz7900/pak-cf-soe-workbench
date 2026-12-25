/** PDF.js worker served from the site itself (`connect-src 'self'`). */
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Guarded so Node/Vitest environments without a browser worker context remain safe.
if (typeof pdfWorkerUrl === 'string' && pdfWorkerUrl.length > 0 && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}
