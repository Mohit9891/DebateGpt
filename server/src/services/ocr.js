import { createWorker } from 'tesseract.js';
import english from '@tesseract.js-data/eng';

export async function recoverScans(parser, pages) {
  const scans = pages.filter(page => page.text.length < 25);
  if (!scans.length) return;
  if (scans.length > 25) {
    throw Object.assign(new Error('OCR limit'), {
      publicMessage: 'More than 25 pages need OCR. Split the PDF into smaller files and upload again.',
    });
  }
  const info = await parser.getInfo({ parsePageInfo: true, partial: scans.map(p => p.num) });
  const worker = await createWorker('eng', 1, {
    langPath: english.langPath, gzip: true, cacheMethod: 'none',
  });
  try {
    for (const page of scans) {
      const size = info.pages.find(item => item.pageNumber === page.num);
      if (!size || !(size.width > 0 && size.height > 0)) throw new Error('Invalid page size');
      const image = await parser.getScreenshot({
        partial: [page.num], imageDataUrl: false, imageBuffer: true,
        scale: Math.min(1600 / size.width, 2200 / size.height),
      });
      const { data } = await worker.recognize(Buffer.from(image.pages[0].data));
      const text = data.text.replace(/\s+/g, ' ').trim();
      if (text.length > page.text.length) {
        page.text = text;
        page.ocr = true;
      }
    }
  } finally {
    await worker.terminate();
  }
}
