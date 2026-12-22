import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import * as XLSX from 'xlsx';
import type { ParsedCell, ParsedSheet } from '../types/workbook';

interface SpreadsheetGridProps {
  sheet: ParsedSheet;
}

export function SpreadsheetGrid({ sheet }: SpreadsheetGridProps) {
  const [showFormulas, setShowFormulas] = useState(false);
  const [cellSearch, setCellSearch] = useState('');
  const [selectedCell, setSelectedCell] = useState<ParsedCell | null>(null);

  const maxCols = useMemo(() => {
    return sheet.grid.reduce((max, row) => Math.max(max, row.length), 0);
  }, [sheet]);

  const colLetters = useMemo(() => {
    const startCol = sheet.grid[0]?.[0]?.col ?? 0;
    return Array.from({ length: maxCols }, (_, idx) => XLSX.utils.encode_col(startCol + idx));
  }, [sheet, maxCols]);

  const filteredRows = useMemo(() => {
    const query = cellSearch.trim().toLowerCase();
    if (!query) return sheet.grid;
    return sheet.grid.filter((row) =>
      row.some(
        (cell) =>
          cell.display.toLowerCase().includes(query) ||
          (cell.formula && cell.formula.toLowerCase().includes(query)),
      ),
    );
  }, [sheet.grid, cellSearch]);

  if (sheet.rowCount === 0 || sheet.grid.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white py-16 text-center">
        <p className="text-sm font-medium text-slate-900">This sheet has no populated cells</p>
        <p className="mt-1 text-xs text-slate-500">
          Select another sheet from the sidebar or inspect workbook dependencies.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Formula bar + inline filter */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="shrink-0 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-medium text-slate-700 tabular-nums">
            {selectedCell ? selectedCell.address : 'Cell'}
          </div>
          <div className="min-w-0 flex-1 truncate font-mono text-xs text-slate-700">
            {selectedCell ? (
              selectedCell.formula ? (
                <span className="text-emerald-800">={selectedCell.formula}</span>
              ) : selectedCell.display !== '' ? (
                selectedCell.display
              ) : (
                <span className="text-slate-400">Empty cell</span>
              )
            ) : (
              <span className="font-sans text-slate-400">
                Click any cell to inspect its raw value or Excel formula
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={cellSearch}
              onChange={(e) => setCellSearch(e.target.value)}
              placeholder="Filter rows..."
              aria-label="Filter rows in sheet"
              className="h-9 w-44 rounded-md border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowFormulas((prev) => !prev)}
            className={`h-9 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              showFormulas
                ? 'border-emerald-800 bg-emerald-800 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {showFormulas ? 'Showing Formulas' : 'Show Formulas'}
          </button>
        </div>
      </div>

      {/* Responsive high-density grid */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="max-h-[calc(100vh-310px)] min-h-[360px] overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600">
              <tr>
                <th className="sticky left-0 z-20 w-12 border-b border-r border-slate-200 bg-slate-100 px-2 py-2 text-center font-mono text-[11px] font-medium text-slate-500">
                  #
                </th>
                {colLetters.map((letter) => (
                  <th
                    key={letter}
                    className="min-w-[110px] max-w-[240px] border-b border-r border-slate-200 px-2.5 py-2 font-mono text-[11px] font-medium text-slate-600"
                  >
                    {letter}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => {
                const rowNumber = (row[0]?.row ?? 0) + 1;
                const isHeaderRow = (row[0]?.row ?? -1) === sheet.headerRowIndex;
                return (
                  <tr
                    key={rowNumber}
                    className={
                      isHeaderRow
                        ? 'bg-slate-50 font-semibold text-slate-900'
                        : 'hover:bg-slate-50/80'
                    }
                  >
                    <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-center font-mono text-[11px] text-slate-500 tabular-nums">
                      {rowNumber}
                    </td>
                    {row.map((cell) => {
                      const isSelected = selectedCell?.address === cell.address;
                      const isNumeric = cell.type === 'number' || (!showFormulas && typeof cell.raw === 'number');
                      const textValue =
                        showFormulas && cell.formula ? `=${cell.formula}` : cell.display;

                      return (
                        <td
                          key={cell.address}
                          onClick={() => setSelectedCell(cell)}
                          title={cell.formula ? `Formula: =${cell.formula}` : cell.display}
                          className={`max-w-[240px] cursor-pointer truncate border-b border-r border-slate-200 px-2.5 py-2 transition-colors ${
                            isNumeric ? 'text-right font-mono tabular-nums' : 'text-left'
                          } ${
                            cell.formula
                              ? showFormulas
                                ? 'font-mono text-emerald-800 bg-emerald-50/40'
                                : 'text-slate-900'
                              : 'text-slate-700'
                          } ${
                            isSelected
                              ? 'outline-2 -outline-offset-2 outline-emerald-700 bg-emerald-50/60'
                              : ''
                          }`}
                        >
                          {textValue}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {(sheet.truncatedRows || sheet.truncatedCols) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <span>
              Previewing first {sheet.grid.length.toLocaleString()} of {sheet.rowCount.toLocaleString()} rows and{' '}
              {maxCols} of {sheet.colCount} columns.
            </span>
            <span className="font-medium text-slate-700">
              All {sheet.formulaCount.toLocaleString()} formulas across the entire sheet were analyzed.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
