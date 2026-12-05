"use client";

// Read a PDF in the browser with pdf.js (vendored in public/vendor/pdfjs, loaded only when a PDF is
// uploaded). Works on the static Netlify build too, because nothing is sent to a server here.
//  - Typed PDFs (offer letters exported from Word/HR systems): returns the text layer.
//  - Scanned PDFs (no text layer): returns each page as a JPEG so ILMU vision can read it.

const PDFJS_URL = "/vendor/pdfjs/pdf.min.js";
const WORKER_URL = "/vendor/pdfjs/pdf.worker.min.js";
const MAX_PAGES = 15;
const MAX_IMAGE_PAGES = 5;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PdfJs = any;
let lib: Promise<PdfJs> | null = null;

function loadPdfJs(): Promise<PdfJs> {
  if (!lib) {
    lib = import(/* webpackIgnore: true */ PDFJS_URL).then((m: PdfJs) => {
      m.GlobalWorkerOptions.workerSrc = WORKER_URL;
      return m;
    });
    lib.catch(() => {
      lib = null; // let the next upload try again
    });
  }
  return lib;
}

export type PdfReadResult =
  | { kind: "text"; text: string; pages: number }
  | { kind: "scanned"; images: string[]; pages: number }
  | { kind: "locked" }
  | { kind: "error" };

export async function readPdf(file: File): Promise<PdfReadResult> {
  try {
    const pdfjs = await loadPdfJs();
    const data = new Uint8Array(await file.arrayBuffer());
    const task = pdfjs.getDocument({ data, isEvalSupported: false });
    const done = () => void Promise.resolve(task.destroy?.()).catch(() => undefined);
    let doc: PdfJs;
    try {
      doc = await task.promise;
    } catch (e) {
      done();
      return (e as { name?: string })?.name === "PasswordException" ? { kind: "locked" } : { kind: "error" };
    }
    const pages = Math.min(doc.numPages, MAX_PAGES);
    const parts: string[] = [];
    for (let i = 1; i <= pages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      let line = "";
      for (const it of tc.items as { str?: string; hasEOL?: boolean }[]) {
        if (typeof it.str !== "string") continue;
        line += it.str;
        if (it.hasEOL) line += "\n";
        else if (it.str && !/\s$/.test(it.str)) line += " ";
      }
      parts.push(line.replace(/[ \t]+\n/g, "\n").replace(/[ \t]{2,}/g, " ").trim());
    }
    const text = parts.filter(Boolean).join("\n\n").trim();
    // Enough real text (a contract, or even a short payslip with amounts) means it's not a scan.
    const chars = text.replace(/\s/g, "").length;
    if (chars >= 150 || (chars >= 40 && /RM\s?\d|\d+\s*(?:hours|jam|days|hari)/i.test(text))) {
      done();
      return { kind: "text", text, pages: doc.numPages };
    }

    const images: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, MAX_IMAGE_PAGES); i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(2.5, 1600 / Math.max(base.width, base.height));
      const vp = page.getViewport({ scale });
      const c = document.createElement("canvas");
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      const ctx = c.getContext("2d");
      if (!ctx) break;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      images.push(c.toDataURL("image/jpeg", 0.85));
    }
    done();
    return images.length ? { kind: "scanned", images, pages: doc.numPages } : { kind: "error" };
  } catch {
    return { kind: "error" };
  }
}

export const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
