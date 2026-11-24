export const projectFileLimit = 25 * 1024 * 1024;
export function validateProjectFile(file: { name: string; size: number }) {
  if (file.size > projectFileLimit) throw new Error('Files must be 25 MB or smaller');
  if (!/\.(txt|md|pdf|docx)$/i.test(file.name)) throw new Error('Choose a TXT, Markdown, PDF or Word document');
}
export async function extractProjectFile(file: File) {
  validateProjectFile(file);
  if (/\.(txt|md)$/i.test(file.name)) return (await file.text()).slice(0, 100000);
  if (/\.docx$/i.test(file.name)) {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return result.value.slice(0, 100000);
  }
  const pdf = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const document = await task.promise;
  try {
    let text = '';
    for (let page = 1; page <= document.numPages && text.length < 100000; page++) {
      const content = await (await document.getPage(page)).getTextContent();
      text += content.items.map(item => 'str' in item ? item.str : '').join(' ') + '\n';
    }
    return text.slice(0, 100000).trim();
  } finally { await task.destroy(); }
}