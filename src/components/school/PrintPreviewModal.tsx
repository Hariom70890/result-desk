import { useRef, useState } from 'react';
import { Download, FileDown, Printer, X } from 'lucide-react';
import {
  downloadPrintableHtml,
  exportPrintSheetsToPdf,
  type PrintPreviewRequest,
} from '../../utils/printHelper';

interface PrintPreviewModalProps {
  request: PrintPreviewRequest | null;
  onClose: () => void;
}

export function PrintPreviewModal({ request, onClose }: PrintPreviewModalProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!request) return null;

  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    setError(null);
    setNotice(null);
    try {
      const filename = await exportPrintSheetsToPdf(request.title, undefined, request.pageSize);
      setNotice(`Downloaded ${filename} (${request.pageSize} ${request.orientation})`);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} Try "Save Print Sheet (.html)" instead.`
          : 'Could not generate PDF. Use "Save Print Sheet (.html)" to print in a browser tab.',
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleSaveHtml = () => {
    setError(null);
    const filename = downloadPrintableHtml(request.title, undefined, request.pageSize);
    setNotice(`Downloaded ${filename} — open it in your browser to print on ${request.pageSize} paper.`);
  };

  const handleIframePrint = () => {
    setError(null);
    setNotice(null);
    const win = iframeRef.current?.contentWindow;
    if (!win) {
      setNotice('Preview frame is not ready. Click "Download PDF" or "Save Print Sheet".');
      return;
    }

    let beforePrintFired = false;
    const onBeforePrint = () => {
      beforePrintFired = true;
    };
    try {
      win.addEventListener('beforeprint', onBeforePrint, { once: true });
      win.focus();
      win.print();
    } catch {
      setNotice(
        'Direct print dialog is blocked in this embedded preview window. Click "Download PDF (.pdf)" or "Save Print Sheet (.html)".',
      );
      return;
    }

    window.setTimeout(() => {
      if (!beforePrintFired) {
        setNotice(
          'This embedded preview blocks browser print dialogs. Use "Download PDF (.pdf)" or "Save Print Sheet (.html)" to print only this section.',
        );
      }
    }, 280);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Print and PDF Preview"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2 sm:p-6"
    >
      <div className="flex h-[94dvh] sm:h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2.5 sm:px-4 sm:py-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xs sm:text-sm font-bold text-slate-900">
              Print Preview — {request.sheetCount} {request.sheetCount === 1 ? 'sheet' : 'sheets'} ({request.pageSize}{' '}
              {request.orientation})
            </h2>
            <p className="text-[11px] text-slate-500">
              Only the selected section data is included below — no navigation bars, menus, or app buttons.
            </p>
          </div>

          <div className="flex w-full sm:w-auto flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-md bg-emerald-800 px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              {exportingPdf ? 'Generating PDF...' : 'Download PDF'}
            </button>
            <button
              type="button"
              onClick={handleSaveHtml}
              className="inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 sm:px-3 text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              <FileDown className="h-3.5 w-3.5 shrink-0" />
              Save HTML
            </button>
            <button
              type="button"
              onClick={handleIframePrint}
              className="inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 sm:px-3 text-[11px] sm:text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5 shrink-0" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close print preview"
              className="ml-auto sm:ml-0 rounded-md p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {(notice || error) && (
          <div className="border-b border-slate-200 px-4 py-2 text-xs">
            {notice && <p className="font-medium text-emerald-800">{notice}</p>}
            {error && <p className="font-medium text-red-700">{error}</p>}
          </div>
        )}

        {/* Live Rendered Isolated Printable Document Preview */}
        <div className="flex-1 bg-slate-200/70 p-3 sm:p-5 overflow-hidden">
          <iframe
            ref={iframeRef}
            title="Printable Document Preview"
            srcDoc={request.previewHtml}
            className="h-full w-full rounded-lg border border-slate-300 bg-white shadow-xs"
          />
        </div>
      </div>
    </div>
  );
}
