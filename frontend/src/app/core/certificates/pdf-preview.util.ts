/**
 * Renders the first page of a PDF (File or ArrayBuffer) to a compact JPEG data URL
 * using pdfjs-dist so organizers can edit/preview PDF templates directly in the canvas.
 */
export async function renderPdfFirstPageToImage(
  source: File | ArrayBuffer | Uint8Array,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const bytes =
    source instanceof File
      ? new Uint8Array(await source.arrayBuffer())
      : source instanceof Uint8Array
        ? source
        : new Uint8Array(source);

  const [pdfjs, workerModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.mjs'),
  ]);
  (globalThis as Record<string, unknown>)['pdfjsWorker'] = workerModule;

  const loadingTask = pdfjs.getDocument({ data: bytes });
  const pdf = await loadingTask.promise;
  if (pdf.numPages < 1) {
    throw new Error('The PDF file contains no pages.');
  }

  const page = await pdf.getPage(1);
  const baseViewport = page.getViewport({ scale: 1 });
  const targetWidth = 1400;
  const renderScale = Math.min(3, Math.max(1.25, targetWidth / Math.max(1, baseViewport.width)));
  const viewport = page.getViewport({ scale: renderScale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Could not initialize canvas for PDF rendering.');
  }

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: context, canvas, viewport }).promise;
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);

  return {
    dataUrl,
    width: Math.round(baseViewport.width),
    height: Math.round(baseViewport.height),
  };
}
