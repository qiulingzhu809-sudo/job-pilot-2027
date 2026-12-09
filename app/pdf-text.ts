export async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    const pdf = await loading.promise;
    if (pdf.numPages > 30) throw new Error('请上传不超过30页的简历');
    const pages: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      let lastY: number | undefined;
      let text = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        const y = item.transform[5];
        if (lastY !== undefined && Math.abs(y - lastY) > 3) text += '\n';
        text += item.str + (item.hasEOL ? '\n' : ' ');
        lastY = y;
      }
      pages.push(text.trim());
    }
    const text = pages.join('\n\n');
    if (text.replace(/\s/g, '').length < 30) throw new Error('未提取到足够文字，可能是扫描件。请换文字版PDF，或粘贴简历文字后识别；当前未接入OCR。');
    if (text.length > 60000) throw new Error('简历内容过长，请使用精简版本');
    return text;
  } finally { await loading.destroy(); }
}
