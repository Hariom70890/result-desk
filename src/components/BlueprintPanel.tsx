import { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { BlueprintOptions, ParsedWorkbook } from '../types/workbook';
import { generateBlueprintMarkdown } from '../utils/excelParser';

interface BlueprintPanelProps {
  workbook: ParsedWorkbook;
}

export function BlueprintPanel({ workbook }: BlueprintPanelProps) {
  const [options, setOptions] = useState<BlueprintOptions>({
    includeSampleRows: 3,
    includeAllFormulas: false,
    includeHiddenSheets: true,
  });
  const [copied, setCopied] = useState(false);

  const markdown = useMemo(() => {
    return generateBlueprintMarkdown(workbook, options);
  }, [workbook, options]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement('textarea');
      textarea.value = markdown;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleDownload = (format: 'md' | 'json') => {
    const baseName = workbook.fileName.replace(/\.[^/.]+$/, '');
    const content =
      format === 'md'
        ? markdown
        : JSON.stringify(
            {
              fileName: workbook.fileName,
              sheetCount: workbook.sheetCount,
              totalRows: workbook.totalRows,
              totalFormulas: workbook.totalFormulas,
              namedRanges: workbook.namedRanges,
              crossSheetEdges: workbook.crossSheetEdges,
              sheets: workbook.sheets.map((s) => ({
                name: s.name,
                hidden: s.hidden,
                rowCount: s.rowCount,
                colCount: s.colCount,
                formulaCount: s.formulaCount,
                referencesSheets: s.referencesSheets,
                referencedBySheets: s.referencedBySheets,
                columns: s.columns,
                formulaSummaries: s.formulaSummaries,
                sampleRows: s.grid.slice(s.headerRowIndex, s.headerRowIndex + options.includeSampleRows + 1).map((r) =>
                  r.slice(0, 20).map((c) => (c.formula ? `=${c.formula}` : c.display)),
                ),
              })),
            },
            null,
            2,
          );

    const blob = new Blob([content], {
      type: format === 'md' ? 'text/markdown;charset=utf-8' : 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseName}-blueprint.${format}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Action & Options Bar */}
      <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Workbook Blueprint for Chat
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Copy this condensed specification of all {workbook.sheetCount} sheets, columns, formulas, and cross-sheet links, then paste it into chat to build the full app.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-medium text-white transition-colors hover:bg-emerald-900 whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied Blueprint' : 'Copy Blueprint'}
          </button>

          <button
            type="button"
            onClick={() => handleDownload('md')}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Download .md
          </button>

          <button
            type="button"
            onClick={() => handleDownload('json')}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Download .json
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-6 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700">
        <label className="flex items-center gap-2">
          <span className="font-medium text-slate-700">Sample rows per sheet</span>
          <select
            value={options.includeSampleRows}
            onChange={(e) =>
              setOptions((prev) => ({ ...prev, includeSampleRows: Number(e.target.value) }))
            }
            className="h-8 rounded border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
          >
            <option value={0}>Headers only (0)</option>
            <option value={3}>3 sample rows</option>
            <option value={5}>5 sample rows</option>
            <option value={10}>10 sample rows</option>
          </select>
        </label>

        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={options.includeAllFormulas}
            onChange={(e) =>
              setOptions((prev) => ({ ...prev, includeAllFormulas: e.target.checked }))
            }
            className="h-4 w-4 rounded border-slate-300 text-emerald-800 focus:ring-emerald-700"
          />
          <span>Include all formula patterns (beyond top 12 per sheet)</span>
        </label>

        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={options.includeHiddenSheets}
            onChange={(e) =>
              setOptions((prev) => ({ ...prev, includeHiddenSheets: e.target.checked }))
            }
            className="h-4 w-4 rounded border-slate-300 text-emerald-800 focus:ring-emerald-700"
          />
          <span>Include hidden sheets</span>
        </label>

        <span className="ml-auto font-mono text-slate-500 tabular-nums">
          {markdown.length.toLocaleString()} chars · ~{Math.ceil(markdown.length / 4).toLocaleString()} tokens
        </span>
      </div>

      {/* Blueprint Preview */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <pre className="max-h-[calc(100vh-360px)] min-h-[340px] overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-wrap">
          {markdown}
        </pre>
      </div>
    </div>
  );
}
