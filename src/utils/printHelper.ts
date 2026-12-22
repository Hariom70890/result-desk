import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

export type PrintOrientation = 'portrait' | 'landscape';
export type PrintPageSize = 'A4' | 'A3';

export interface PrintPreviewRequest {
  title: string;
  sheetCount: number;
  orientation: PrintOrientation;
  pageSize: PrintPageSize;
  previewHtml: string;
}

type PrintPreviewHandler = (req: PrintPreviewRequest) => void;

let previewHandler: PrintPreviewHandler | null = null;
const PRINT_IFRAME_ID = 'isolated-print-frame';

export function registerPrintPreviewHandler(handler: PrintPreviewHandler | null): void {
  previewHandler = handler;
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1500);
}

function collectActiveStylesHtml(): string {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = sheet.cssRules;
      if (rules) {
        parts.push(
          Array.from(rules)
            .map((r) => r.cssText)
            .join('\n'),
        );
      }
    } catch {
      if (sheet.href) {
        parts.push(`@import url("${sheet.href}");`);
      }
    }
  }
  return parts.join('\n');
}

function sanitizeFilename(title: string, ext: 'html' | 'pdf'): string {
  const clean = title.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return `${clean || 'Result_Print'}.${ext}`;
}

export function getPrintSheetElements(explicitElements?: HTMLElement[]): HTMLElement[] {
  if (explicitElements && explicitElements.length > 0) {
    return explicitElements;
  }
  const list = Array.from(document.querySelectorAll('.print-sheet')).filter(
    (el): el is HTMLElement => el instanceof HTMLElement,
  );
  return list;
}

export function detectPrintOrientation(elements: HTMLElement[]): PrintOrientation {
  for (const el of elements) {
    const declared = el.getAttribute('data-print-orientation');
    if (declared === 'landscape') return 'landscape';
    if (declared === 'portrait') return 'portrait';
  }
  for (const el of elements) {
    const table = el.querySelector('table');
    if (table && table.scrollWidth > 860) return 'landscape';
    if (el.scrollWidth > 900) return 'landscape';
  }
  return 'portrait';
}

export function detectPrintPageSize(
  elements: HTMLElement[],
  explicitPageSize?: PrintPageSize,
): PrintPageSize {
  if (explicitPageSize === 'A3' || explicitPageSize === 'A4') {
    return explicitPageSize;
  }
  for (const el of elements) {
    const declared = el.getAttribute('data-print-size')?.toUpperCase();
    if (declared === 'A3') return 'A3';
    if (declared === 'A4') return 'A4';
  }
  return 'A4';
}

function convertFormControlsToStaticText(origRoot: HTMLElement, cloneRoot: HTMLElement): void {
  const origControls = origRoot.querySelectorAll('input, select, textarea');
  const cloneControls = cloneRoot.querySelectorAll('input, select, textarea');

  origControls.forEach((orig, idx) => {
    const target = cloneControls[idx];
    if (!target || !target.parentNode) return;

    if (orig instanceof HTMLInputElement) {
      if (orig.type === 'checkbox' || orig.type === 'radio') {
        const mark = document.createElement('span');
        mark.textContent = orig.checked ? '✓' : '—';
        mark.className = 'font-mono font-semibold text-slate-900';
        target.parentNode.replaceChild(mark, target);
        return;
      }
      if (orig.type === 'hidden') {
        target.parentNode.removeChild(target);
        return;
      }
      const span = document.createElement('span');
      const rawVal = orig.value.trim();
      span.textContent = rawVal || '—';
      const isRight = orig.classList.contains('text-right');
      const isCenter = orig.classList.contains('text-center');
      const isMono = orig.classList.contains('font-mono');
      const classes = [
        'inline-block',
        'whitespace-nowrap',
        isMono ? 'font-mono' : '',
        isRight ? 'text-right w-full' : isCenter ? 'text-center w-full' : '',
        rawVal ? 'text-slate-900' : 'text-slate-400',
      ]
        .filter(Boolean)
        .join(' ');
      span.className = classes;
      target.parentNode.replaceChild(span, target);
      return;
    }

    if (orig instanceof HTMLSelectElement) {
      const span = document.createElement('span');
      const selectedOpt = orig.options[orig.selectedIndex];
      const text = selectedOpt ? selectedOpt.text.trim() : orig.value.trim();
      span.textContent = text || '—';
      const classes = [
        'inline-block',
        orig.classList.contains('font-mono') ? 'font-mono' : '',
        orig.classList.contains('font-semibold') ? 'font-semibold' : '',
        orig.value === 'A'
          ? 'text-red-700'
          : orig.value === 'P'
            ? 'text-emerald-800'
            : text && text !== '—'
              ? 'text-slate-900'
              : 'text-slate-400',
      ]
        .filter(Boolean)
        .join(' ');
      span.className = classes;
      target.parentNode.replaceChild(span, target);
      return;
    }

    if (orig instanceof HTMLTextAreaElement) {
      const div = document.createElement('div');
      div.textContent = orig.value.trim() || '—';
      div.className = 'whitespace-pre-wrap text-slate-900';
      target.parentNode.replaceChild(div, target);
    }
  });
}

function unclipNodeForPrint(root: HTMLElement): void {
  const nodes = [root, ...Array.from(root.querySelectorAll('*'))];
  for (const node of nodes) {
    if (!(node instanceof HTMLElement)) continue;
    if (node.classList.contains('no-print')) continue;

    // Clear Tailwind scroll/clipping constraints so every row & column renders
    const cls = node.className;
    if (typeof cls === 'string') {
      if (
        cls.includes('overflow-') ||
        cls.includes('max-h-') ||
        cls.includes('sticky')
      ) {
        node.style.overflow = 'visible';
        node.style.maxHeight = 'none';
        node.style.height = 'auto';
        if (cls.includes('sticky')) {
          node.style.position = 'static';
        }
      }
    }
  }
  root.style.margin = '0';
  root.style.maxWidth = 'none';
  root.style.width = '100%';
  root.style.boxShadow = 'none';
}

function clonePrintSheet(el: HTMLElement): HTMLElement {
  const clone = el.cloneNode(true) as HTMLElement;
  convertFormControlsToStaticText(el, clone);
  clone.querySelectorAll('.print-only').forEach((node) => {
    if (node instanceof HTMLElement) {
      node.style.display = 'block';
    }
  });
  clone.querySelectorAll('.no-print, button[type="submit"], button[type="button"]').forEach((node) => {
    node.remove();
  });
  clone.classList.remove('print-break-after');
  unclipNodeForPrint(clone);
  return clone;
}

export function buildPrintableDocumentHtml(
  title: string,
  options?: {
    autoPrint?: boolean;
    includeToolbar?: boolean;
    elements?: HTMLElement[];
    pageSize?: PrintPageSize;
  },
): {
  docHtml: string;
  sheetCount: number;
  orientation: PrintOrientation;
  pageSize: PrintPageSize;
} {
  const autoPrint = options?.autoPrint ?? false;
  const includeToolbar = options?.includeToolbar ?? false;
  const elements = getPrintSheetElements(options?.elements);
  const orientation = detectPrintOrientation(elements);
  const pageSize = detectPrintPageSize(elements, options?.pageSize);

  const bodyFragment =
    elements.length > 0
      ? elements
          .map((el, idx) => {
            const cloned = clonePrintSheet(el);
            const breakClass = idx < elements.length - 1 ? ' print-sheet-break' : '';
            return `<section class="print-sheet-wrapper${breakClass}">${cloned.outerHTML}</section>`;
          })
          .join('')
      : '<p style="padding:24px;font-family:sans-serif;color:#475569;text-align:center;">No printable data found for this view.</p>';

  const styles = collectActiveStylesHtml();
  const safeTitle = title.replace(/[<>&"']/g, '');

  const docHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle}</title>
  <style>
    ${styles}
    html, body {
      background: #ffffff !important;
      color: #0f172a !important;
      margin: 0 !important;
      padding: 12px !important;
      height: auto !important;
      min-height: 0 !important;
      width: 100% !important;
      overflow: visible !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .no-print { display: none !important; }
    .print-only { display: block !important; }
    .overflow-hidden,
    .overflow-x-auto,
    .overflow-y-auto,
    .overflow-auto,
    [class*="max-h-"] {
      overflow: visible !important;
      max-height: none !important;
      height: auto !important;
    }
    .sticky { position: static !important; }
    .print-sheet {
      width: 100% !important;
      max-width: none !important;
      margin: 0 !important;
      box-shadow: none !important;
      overflow: visible !important;
    }
    .print-sheet-wrapper {
      display: block;
      width: 100%;
    }
    .print-sheet-break {
      margin-bottom: 24px;
      padding-bottom: 24px;
      border-bottom: 2px dashed #cbd5e1;
      page-break-after: always;
      break-after: page;
    }
    table {
      width: 100% !important;
      border-collapse: collapse !important;
    }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    .a3-brc-sheet {
      padding: 0 !important;
      border: none !important;
    }
    .a3-brc-sheet .min-w-\\[1440px\\] {
      min-width: 0 !important;
      width: 100% !important;
    }
    .a3-main-table th,
    .a3-main-table td {
      border-color: #0f172a !important;
      border-width: 0.75px !important;
    }
    .progress-card-a4 {
      display: flex !important;
      flex-direction: column !important;
      justify-content: space-between !important;
      box-sizing: border-box !important;
      border: 2px solid #0f172a !important;
      border-radius: 0 !important;
      padding: 4.5mm 5mm !important;
      background: #ffffff !important;
      height: 282mm !important;
      min-height: 282mm !important;
      max-height: 282mm !important;
      overflow: hidden !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .a4-full-sheet {
      display: flex !important;
      flex-direction: column !important;
      box-sizing: border-box !important;
      border: 2px solid #0f172a !important;
      border-radius: 0 !important;
      padding: 1.8mm !important;
      background: #ffffff !important;
      min-height: 280mm !important;
      height: 280mm !important;
      overflow: hidden !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .a4-full-sheet-inner {
      display: flex !important;
      flex-direction: column !important;
      flex: 1 1 auto !important;
      border: 1px solid #334155 !important;
      padding: 4.5mm 5.5mm !important;
      box-sizing: border-box !important;
      overflow: hidden !important;
    }
    @media print {
      @page { size: ${pageSize} ${orientation}; margin: ${pageSize === 'A3' ? '6mm' : '5mm'}; }
      html, body { padding: 0 !important; margin: 0 !important; }
      .print-toolbar { display: none !important; }
      .print-sheet-break {
        margin-bottom: 0 !important;
        padding-bottom: 0 !important;
        border-bottom: none !important;
        page-break-after: always !important;
        break-after: page !important;
      }
      .print-sheet {
        break-inside: auto;
      }
      .progress-card-a4 {
        height: 282mm !important;
        min-height: 282mm !important;
        max-height: 282mm !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
        margin: 0 !important;
      }
      .a4-full-sheet {
        min-height: 280mm !important;
        height: 280mm !important;
        max-height: 280mm !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
        margin: 0 !important;
      }
    }
  </style>
</head>
<body>
  ${
    includeToolbar
      ? `<div class="print-toolbar" style="margin-bottom:14px;padding:10px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;display:flex;align-items:center;justify-content:space-between;font-family:sans-serif;font-size:12px;">
    <span><strong>${safeTitle}</strong> (${elements.length} ${elements.length === 1 ? 'sheet' : 'sheets'} · ${pageSize} ${orientation})</span>
    <button onclick="window.print()" style="background:#065f46;color:#fff;border:none;border-radius:6px;padding:7px 14px;font-weight:600;cursor:pointer;">Print / Save PDF (${pageSize})</button>
  </div>`
      : ''
  }
  ${bodyFragment}
    <script>
    window.addEventListener("load", function () {
      var limit = 280 * 96 / 25.4; // 280mm in px
      var body = document.body;
      var bodyCss = body.style.cssText;
      body.style.setProperty("width", "200mm", "important");
      body.style.setProperty("padding", "0", "important");

      function set(el, prop, value) {
        el.style.setProperty(prop, value, "important");
      }

      document.querySelectorAll(".progress-card-a4, .a4-full-sheet").forEach(function (card) {
        if (card.getAttribute("data-print-orientation") === "landscape") return;
        var inner = card.querySelector(".a4-full-sheet-inner");
        var cardCss = card.style.cssText;
        var innerCss = inner ? inner.style.cssText : "";

        set(card, "height", "auto");
        set(card, "min-height", "0");
        set(card, "max-height", "none");
        set(card, "overflow", "visible");
        if (inner) {
          set(inner, "overflow", "visible");
          set(inner, "flex-shrink", "0");
        }

        var h = card.scrollHeight + 4; // include border
        if (h > limit) {
          set(card, "height", h + "px");
          set(card, "zoom", String(limit / h));
        } else {
          card.style.cssText = cardCss;
          if (inner) inner.style.cssText = innerCss;
        }
      });

      body.style.cssText = bodyCss;
    });
  </script>
  ${autoPrint ? '<script>window.addEventListener("load", function(){ setTimeout(function(){ window.print(); }, 200); });</script>' : ''}
</body>
</html>`;

  return { docHtml, sheetCount: elements.length, orientation, pageSize };
}

export function downloadPrintableHtml(
  title = 'School_Result_Print',
  elements?: HTMLElement[],
  pageSize?: PrintPageSize,
): string {
  const { docHtml } = buildPrintableDocumentHtml(title, {
    autoPrint: false,
    includeToolbar: true,
    elements,
    pageSize,
  });
  const filename = sanitizeFilename(title, 'html');
  const blob = new Blob([docHtml], { type: 'text/html;charset=utf-8' });
  downloadBlobFile(blob, filename);
  return filename;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode sheet image for PDF export.'));
    img.src = src;
  });
}

export async function exportPrintSheetsToPdf(
  title = 'School_Result_Sheet',
  explicitElements?: HTMLElement[],
  explicitPageSize?: PrintPageSize,
): Promise<string> {
  const elements = getPrintSheetElements(explicitElements);
  if (elements.length === 0) {
    throw new Error('No printable sheet is currently visible on this screen.');
  }

  const defaultOrientation = detectPrintOrientation(elements);
  const defaultPageSize = detectPrintPageSize(elements, explicitPageSize);
  const stagingRoot = document.createElement('div');
  stagingRoot.setAttribute('aria-hidden', 'true');
  stagingRoot.style.position = 'fixed';
  stagingRoot.style.left = '-20000px';
  stagingRoot.style.top = '0';
  stagingRoot.style.background = '#ffffff';
  stagingRoot.style.zIndex = '-1';
  stagingRoot.style.pointerEvents = 'none';
  document.body.appendChild(stagingRoot);

  let pdf: jsPDF | null = null;

  try {
    for (let i = 0; i < elements.length; i++) {
      const origEl = elements[i];
      const declaredOrient = origEl.getAttribute('data-print-orientation');
      const sheetOrient: PrintOrientation =
        declaredOrient === 'landscape' || declaredOrient === 'portrait'
          ? declaredOrient
          : defaultOrientation;
      const declaredSize = origEl.getAttribute('data-print-size')?.toUpperCase();
      const sheetSize: PrintPageSize =
        explicitPageSize === 'A3' || explicitPageSize === 'A4'
          ? explicitPageSize
          : declaredSize === 'A3' || declaredSize === 'A4'
            ? (declaredSize as PrintPageSize)
            : defaultPageSize;

      const isA3 = sheetSize === 'A3';
      const baseTargetWidth = isA3
        ? sheetOrient === 'landscape'
          ? 1587
          : 1122
        : sheetOrient === 'landscape'
          ? 1122
          : 794;
      const cloned = clonePrintSheet(origEl);

      const isA4FullPortrait =
        !isA3 &&
        sheetOrient === 'portrait' &&
        (cloned.classList.contains('progress-card-a4') ||
          cloned.classList.contains('a4-full-sheet'));

      const pageW = isA3
        ? sheetOrient === 'landscape'
          ? 420
          : 297
        : sheetOrient === 'landscape'
          ? 297
          : 210;
      const pageH = isA3
        ? sheetOrient === 'landscape'
          ? 297
          : 420
        : sheetOrient === 'landscape'
          ? 210
          : 297;
      const margin = isA3 ? 6 : isA4FullPortrait ? 5 : 8;
      let usableW = pageW - margin * 2;
      let usableH = pageH - margin * 2;

      // Measure natural unclipped width so wide tables never crop horizontally
      stagingRoot.innerHTML = '';
      stagingRoot.style.width = `${baseTargetWidth}px`;
      stagingRoot.appendChild(cloned);

      // Wrap with 3px white bleed so all 4 outer borders (top/right/bottom/left) never clip in PDF capture
      const bleed = isA4FullPortrait ? 3 : 0;

      if (isA4FullPortrait) {
        const targetSheetH =
          Math.floor((baseTargetWidth + bleed * 2) * (usableH / usableW)) - bleed * 2 - 2;
        cloned.style.boxSizing = 'border-box';
        cloned.style.width = `${baseTargetWidth}px`;
        cloned.style.minHeight = `${targetSheetH}px`;
        cloned.style.border = '2px solid #0f172a';
        cloned.style.borderRadius = '0';
        cloned.style.display = 'flex';
        cloned.style.flexDirection = 'column';
        cloned.style.justifyContent = 'space-between';
        cloned.style.margin = '0';
      }

      const widestTableWidth = Array.from(cloned.querySelectorAll('table')).reduce(
        (max, t) => Math.max(max, t.scrollWidth),
        0,
      );
      const naturalW = Math.max(
        baseTargetWidth,
        cloned.scrollWidth,
        widestTableWidth > 0 ? widestTableWidth + 24 : 0,
      );
      if (naturalW > baseTargetWidth) {
        stagingRoot.style.width = `${naturalW}px`;
      }

      const innerW = Math.max(naturalW, cloned.scrollWidth, cloned.offsetWidth);
      const innerH = Math.max(cloned.scrollHeight, cloned.offsetHeight, 300);
      const captureHost = document.createElement('div');
      captureHost.style.background = '#ffffff';
      captureHost.style.boxSizing = 'border-box';
      captureHost.style.padding = `${bleed}px`;
      captureHost.style.width = `${innerW + bleed * 2}px`;
      captureHost.style.height = `${innerH + bleed * 2}px`;
      captureHost.style.overflow = 'visible';
      stagingRoot.innerHTML = '';
      stagingRoot.style.width = `${innerW + bleed * 2}px`;
      captureHost.appendChild(cloned);
      stagingRoot.appendChild(captureHost);

      const captureW = innerW + bleed * 2;
      const captureH = innerH + bleed * 2;

      const isLandscape = sheetOrient === 'landscape' || ( !isA3 && !isA4FullPortrait && captureW > 940 );
      if (isLandscape && sheetOrient !== 'landscape') {
        usableW = 297 - margin * 2;  // only A4 can reach here
        usableH = 210 - margin * 2;
      }
      const orientCode: 'p' | 'l' = isLandscape ? 'l' : 'p';
      const pdfFormat = isA3 ? 'a3' : 'a4';

      const dataUrl = await toPng(captureHost, {
        backgroundColor: '#ffffff',
        pixelRatio: isA3 ? 1.8 : 2,
        skipFonts: true,
        cacheBust: true,
        width: captureW,
        height: captureH,
        style: {
          overflow: 'visible',
          maxHeight: 'none',
          maxWidth: 'none',
          width: `${captureW}px`,
          height: `${captureH}px`,
          margin: '0',
        },
      });

      const img = await loadImage(dataUrl);
      const renderedHeightMm = (img.height * usableW) / img.width;

      if (!pdf) {
        pdf = new jsPDF({ orientation: orientCode, unit: 'mm', format: pdfFormat });
      } else {
        pdf.addPage(pdfFormat, orientCode);
      }

      if (renderedHeightMm <= usableH) {
        pdf.addImage(dataUrl, 'PNG', margin, margin, usableW, renderedHeightMm, undefined, 'FAST');
      } else {
        // Slice tall images cleanly into non-overlapping pages of the selected paper size
        const sliceHeightPx = Math.max(100, Math.floor((usableH / renderedHeightMm) * img.height));
        const sliceCanvas = document.createElement('canvas');
        const ctx = sliceCanvas.getContext('2d');
        if (!ctx) {
          throw new Error('Could not initialize canvas for multi-page PDF slicing.');
        }

        let yPx = 0;
        let sliceIndex = 0;
        while (yPx < img.height) {
          const currentSlicePx = Math.min(sliceHeightPx, img.height - yPx);
          sliceCanvas.width = img.width;
          sliceCanvas.height = currentSlicePx;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(
            img,
            0,
            yPx,
            img.width,
            currentSlicePx,
            0,
            0,
            img.width,
            currentSlicePx,
          );
          const sliceMmH = (currentSlicePx * usableW) / img.width;
          if (sliceIndex > 0) {
            pdf.addPage(pdfFormat, orientCode);
          }
          pdf.addImage(
            sliceCanvas.toDataURL('image/png'),
            'PNG',
            margin,
            margin,
            usableW,
            sliceMmH,
            undefined,
            'FAST',
          );
          yPx += currentSlicePx;
          sliceIndex += 1;
        }
      }
    }
  } finally {
    stagingRoot.remove();
  }

  const filename = sanitizeFilename(title, 'pdf');
  pdf?.save(filename);
  return filename;
}

function printViaIsolatedIframe(
  docHtml: string,
  pageSize: PrintPageSize,
  onBlocked: () => void,
): void {
  const existing = document.getElementById(PRINT_IFRAME_ID);
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = PRINT_IFRAME_ID;
  iframe.title = 'Isolated Print Frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-20000px';
  iframe.style.top = '0';
  iframe.style.width = pageSize === 'A3' ? '1587px' : '1122px';
  iframe.style.height = '800px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';

  let handled = false;
  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.remove();
    }, 1000);
  };

  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) {
      if (!handled) {
        handled = true;
        onBlocked();
      }
      cleanup();
      return;
    }

    let beforePrintFired = false;
    const onBeforePrint = () => {
      beforePrintFired = true;
    };
    const onAfterPrint = () => {
      cleanup();
    };

    try {
      win.addEventListener('beforeprint', onBeforePrint, { once: true });
      win.addEventListener('afterprint', onAfterPrint, { once: true });
    } catch {
      // Ignore listener errors in restricted frames
    }

    window.setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        if (!handled) {
          handled = true;
          onBlocked();
        }
        cleanup();
        return;
      }

      window.setTimeout(() => {
        if (!beforePrintFired && !handled) {
          handled = true;
          onBlocked();
          cleanup();
        }
      }, 280);
    }, 80);
  };

  iframe.srcdoc = docHtml;
  document.body.appendChild(iframe);
}

export function triggerPrint(
  title = 'School_Result_Print',
  explicitElements?: HTMLElement[],
  explicitPageSize?: PrintPageSize,
): void {
  const { docHtml, sheetCount, orientation, pageSize } = buildPrintableDocumentHtml(title, {
    autoPrint: false,
    includeToolbar: false,
    elements: explicitElements,
    pageSize: explicitPageSize,
  });

  const openModalFallback = () => {
    if (previewHandler) {
      previewHandler({ title, sheetCount, orientation, pageSize, previewHtml: docHtml });
    }
  };

  printViaIsolatedIframe(docHtml, pageSize, openModalFallback);
}

export function openPrintPreview(
  title = 'School_Result_Print',
  explicitElements?: HTMLElement[],
  explicitPageSize?: PrintPageSize,
): void {
  if (previewHandler) {
    const { docHtml, sheetCount, orientation, pageSize } = buildPrintableDocumentHtml(title, {
      autoPrint: false,
      includeToolbar: false,
      elements: explicitElements,
      pageSize: explicitPageSize,
    });
    previewHandler({ title, sheetCount, orientation, pageSize, previewHtml: docHtml });
    return;
  }
  triggerPrint(title, explicitElements, explicitPageSize);
}
