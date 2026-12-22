import * as XLSX from 'xlsx';
import type {
  BlueprintOptions,
  ColumnProfile,
  FormulaSummary,
  NamedRangeInfo,
  ParsedCell,
  ParsedSheet,
  ParsedWorkbook,
} from '../types/workbook';

const MAX_PREVIEW_ROWS = 200;
const MAX_PREVIEW_COLS = 40;

function extractReferencedSheets(formula: string, validSheetNames: Set<string>, currentSheet: string): string[] {
  const refs = new Set<string>();
  // Match 'Sheet Name'!A1 or SheetName!A1
  const regex = /(?:'([^']+)'|([A-Za-z0-9_.\-]+))!/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(formula)) !== null) {
    const candidate = (match[1] ?? match[2] ?? '').replace(/''/g, "'");
    if (candidate && candidate !== currentSheet && validSheetNames.has(candidate)) {
      refs.add(candidate);
    }
  }
  return Array.from(refs);
}

function normalizeFormulaPattern(formula: string): string {
  // Replace row numbers inside cell references with # so dragged-down formulas group cleanly
  return formula.replace(/(\$?[A-Z]{1,3})(\$?\d+)/g, (_full, col: string, row: string) => {
    return row.startsWith('$') ? `${col}${row}` : `${col}#`;
  });
}

function formatCellValue(cell: XLSX.CellObject | undefined): {
  display: string;
  raw: string | number | boolean | Date | null;
  type: ParsedCell['type'];
} {
  if (!cell) {
    return { display: '', raw: null, type: 'empty' };
  }

  const hasFormula = Boolean(cell.f);
  if (cell.t === 'e') {
    return {
      display: cell.w ?? String(cell.v ?? '#ERR'),
      raw: String(cell.v ?? '#ERR'),
      type: 'error',
    };
  }

  if (cell.v instanceof Date) {
    const iso = cell.w ?? cell.v.toISOString().slice(0, 10);
    return { display: iso, raw: cell.v, type: hasFormula ? 'formula' : 'date' };
  }

  if (typeof cell.v === 'boolean') {
    return {
      display: cell.w ?? (cell.v ? 'TRUE' : 'FALSE'),
      raw: cell.v,
      type: hasFormula ? 'formula' : 'boolean',
    };
  }

  if (typeof cell.v === 'number') {
    return {
      display: cell.w ?? String(cell.v),
      raw: cell.v,
      type: hasFormula ? 'formula' : 'number',
    };
  }

  if (cell.v !== undefined && cell.v !== null) {
    return {
      display: cell.w ?? String(cell.v),
      raw: String(cell.v),
      type: hasFormula ? 'formula' : 'string',
    };
  }

  if (hasFormula) {
    return {
      display: `=${cell.f}`,
      raw: null,
      type: 'formula',
    };
  }

  return { display: '', raw: null, type: 'empty' };
}

function detectHeaderRow(worksheet: XLSX.WorkSheet, range: XLSX.Range): number {
  const maxCheckRow = Math.min(range.e.r, range.s.r + 12);
  let bestRow = range.s.r;
  let bestScore = -1;

  for (let r = range.s.r; r <= maxCheckRow; r++) {
    let stringCells = 0;
    let totalCells = 0;
    for (let c = range.s.c; c <= Math.min(range.e.c, range.s.c + MAX_PREVIEW_COLS); c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = worksheet[addr] as XLSX.CellObject | undefined;
      if (cell && cell.v !== undefined && cell.v !== null && String(cell.v).trim() !== '') {
        totalCells++;
        if (cell.t === 's' && !cell.f) {
          stringCells++;
        }
      }
    }
    const score = stringCells * 2 + totalCells;
    if (totalCells >= 2 && score > bestScore) {
      bestScore = score;
      bestRow = r;
    }
  }

  return bestRow;
}

export async function parseExcelFile(file: File): Promise<ParsedWorkbook> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellFormula: true,
    cellNF: true,
    cellDates: true,
    cellText: true,
  });

  const validSheetNames = new Set(workbook.SheetNames);
  const sheetVisibilityMap = new Map<string, boolean>();
  if (workbook.Workbook?.Sheets) {
    workbook.Workbook.Sheets.forEach((meta, idx) => {
      const name = workbook.SheetNames[idx];
      if (name) {
        sheetVisibilityMap.set(name, Boolean(meta.Hidden && meta.Hidden > 0));
      }
    });
  }

  const namedRanges: NamedRangeInfo[] = (workbook.Workbook?.Names ?? []).map((nr) => ({
    name: nr.Name,
    ref: nr.Ref,
    sheetScope: typeof nr.Sheet === 'number' ? workbook.SheetNames[nr.Sheet] : undefined,
    comment: nr.Comment,
  }));

  const edgeCounts = new Map<string, number>();
  const parsedSheets: ParsedSheet[] = [];

  for (let index = 0; index < workbook.SheetNames.length; index++) {
    const sheetName = workbook.SheetNames[index];
    const worksheet = workbook.Sheets[sheetName];
    const ref = worksheet['!ref'];
    const range = ref ? XLSX.utils.decode_range(ref) : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };

    const rowCount = ref ? range.e.r - range.s.r + 1 : 0;
    const colCount = ref ? range.e.c - range.s.c + 1 : 0;
    const headerRowIndex = ref ? detectHeaderRow(worksheet, range) : 0;

    const previewRowEnd = Math.min(range.e.r, range.s.r + MAX_PREVIEW_ROWS - 1);
    const previewColEnd = Math.min(range.e.c, range.s.c + MAX_PREVIEW_COLS - 1);

    const grid: ParsedCell[][] = [];
    if (ref && rowCount > 0 && colCount > 0) {
      for (let r = range.s.r; r <= previewRowEnd; r++) {
        const rowCells: ParsedCell[] = [];
        for (let c = range.s.c; c <= previewColEnd; c++) {
          const address = XLSX.utils.encode_cell({ r, c });
          const cell = worksheet[address] as XLSX.CellObject | undefined;
          const formatted = formatCellValue(cell);
          rowCells.push({
            address,
            row: r,
            col: c,
            display: formatted.display,
            raw: formatted.raw,
            formula: cell?.f,
            type: formatted.type,
            numberFormat: typeof cell?.z === 'string' ? cell.z : undefined,
          });
        }
        grid.push(rowCells);
      }
    }

    // Scan entire sheet for accurate counts, column profiles, and formula patterns
    let nonEmptyCellCount = 0;
    let formulaCount = 0;
    const sheetRefs = new Set<string>();
    const formulaPatternMap = new Map<
      string,
      {
        columnLetter: string;
        count: number;
        sampleCell: string;
        sampleFormula: string;
        normalizedPattern: string;
        referencedSheets: Set<string>;
      }
    >();

    const colStats = new Map<
      number,
      {
        nonEmptyCount: number;
        formulaCount: number;
        types: Set<string>;
        samples: string[];
      }
    >();

    if (ref) {
      for (const addr of Object.keys(worksheet)) {
        if (addr.startsWith('!')) continue;
        const cell = worksheet[addr] as XLSX.CellObject | undefined;
        if (!cell) continue;
        const decoded = XLSX.utils.decode_cell(addr);
        const formatted = formatCellValue(cell);

        if (formatted.type !== 'empty') {
          nonEmptyCellCount++;
          let stat = colStats.get(decoded.c);
          if (!stat) {
            stat = { nonEmptyCount: 0, formulaCount: 0, types: new Set(), samples: [] };
            colStats.set(decoded.c, stat);
          }
          stat.nonEmptyCount++;
          if (decoded.r > headerRowIndex) {
            stat.types.add(cell.f ? 'formula' : formatted.type);
            if (stat.samples.length < 3 && formatted.display.trim() !== '') {
              stat.samples.push(formatted.display.slice(0, 40));
            }
          }
        }

        if (cell.f) {
          formulaCount++;
          const stat = colStats.get(decoded.c);
          if (stat) stat.formulaCount++;

          const colLetter = XLSX.utils.encode_col(decoded.c);
          const norm = normalizeFormulaPattern(cell.f);
          const groupKey = `${colLetter}::${norm}`;
          const refs = extractReferencedSheets(cell.f, validSheetNames, sheetName);

          for (const targetSheet of refs) {
            sheetRefs.add(targetSheet);
            const edgeKey = `${sheetName}→${targetSheet}`;
            edgeCounts.set(edgeKey, (edgeCounts.get(edgeKey) ?? 0) + 1);
          }

          const existing = formulaPatternMap.get(groupKey);
          if (existing) {
            existing.count++;
            refs.forEach((s) => existing.referencedSheets.add(s));
          } else {
            formulaPatternMap.set(groupKey, {
              columnLetter: colLetter,
              count: 1,
              sampleCell: addr,
              sampleFormula: `=${cell.f}`,
              normalizedPattern: `=${norm}`,
              referencedSheets: new Set(refs),
            });
          }
        }
      }
    }

    const columns: ColumnProfile[] = [];
    if (ref && colCount > 0) {
      const scanColEnd = Math.min(range.e.c, range.s.c + 60);
      for (let c = range.s.c; c <= scanColEnd; c++) {
        const letter = XLSX.utils.encode_col(c);
        const headerAddr = XLSX.utils.encode_cell({ r: headerRowIndex, c });
        const headerCell = worksheet[headerAddr] as XLSX.CellObject | undefined;
        const headerText = headerCell ? formatCellValue(headerCell).display.trim() : '';
        const stat = colStats.get(c);
        if (!headerText && (!stat || stat.nonEmptyCount === 0)) {
          continue;
        }
        const typesArr = stat ? Array.from(stat.types) : [];
        const inferredType =
          typesArr.length === 0
            ? 'empty'
            : typesArr.length === 1
              ? typesArr[0]
              : typesArr.includes('formula')
                ? 'calculated'
                : 'mixed';

        columns.push({
          letter,
          index: c,
          header: headerText || `Column ${letter}`,
          inferredType,
          nonEmptyCount: stat?.nonEmptyCount ?? 0,
          formulaCount: stat?.formulaCount ?? 0,
          sampleValues: stat?.samples ?? [],
        });
      }
    }

    const colHeaderLookup = new Map(columns.map((c) => [c.letter, c.header]));
    const formulaSummaries: FormulaSummary[] = Array.from(formulaPatternMap.values())
      .map((item) => ({
        columnLetter: item.columnLetter,
        columnHeader: colHeaderLookup.get(item.columnLetter) ?? `Column ${item.columnLetter}`,
        count: item.count,
        sampleCell: item.sampleCell,
        sampleFormula: item.sampleFormula,
        normalizedPattern: item.normalizedPattern,
        referencedSheets: Array.from(item.referencedSheets),
      }))
      .sort((a, b) => b.count - a.count);

    parsedSheets.push({
      index,
      name: sheetName,
      hidden: sheetVisibilityMap.get(sheetName) ?? false,
      rowCount,
      colCount,
      nonEmptyCellCount,
      formulaCount,
      mergedRangesCount: worksheet['!merges']?.length ?? 0,
      headerRowIndex,
      columns,
      formulaSummaries,
      referencesSheets: Array.from(sheetRefs),
      referencedBySheets: [],
      grid,
      truncatedRows: ref ? range.e.r > previewRowEnd : false,
      truncatedCols: ref ? range.e.c > previewColEnd : false,
    });
  }

  // Populate reverse dependencies
  const sheetByName = new Map(parsedSheets.map((s) => [s.name, s]));
  for (const sheet of parsedSheets) {
    for (const targetName of sheet.referencesSheets) {
      const target = sheetByName.get(targetName);
      if (target && !target.referencedBySheets.includes(sheet.name)) {
        target.referencedBySheets.push(sheet.name);
      }
    }
  }

  const crossSheetEdges = Array.from(edgeCounts.entries())
    .map(([key, formulaCount]) => {
      const [from, to] = key.split('→');
      return { from, to, formulaCount };
    })
    .sort((a, b) => b.formulaCount - a.formulaCount);

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    parsedAt: new Date().toISOString(),
    sheetCount: parsedSheets.length,
    totalRows: parsedSheets.reduce((acc, s) => acc + s.rowCount, 0),
    totalFormulas: parsedSheets.reduce((acc, s) => acc + s.formulaCount, 0),
    crossSheetEdges,
    namedRanges,
    sheets: parsedSheets,
  };
}

export function generateBlueprintMarkdown(workbook: ParsedWorkbook, options: BlueprintOptions): string {
  const lines: string[] = [];
  const includedSheets = workbook.sheets.filter((s) => options.includeHiddenSheets || !s.hidden);

  lines.push(`# Excel Workbook Blueprint: ${workbook.fileName}`);
  lines.push(
    `- Sheets: ${includedSheets.length} of ${workbook.sheetCount} | Total Rows: ${workbook.totalRows.toLocaleString()} | Total Formulas: ${workbook.totalFormulas.toLocaleString()}`,
  );

  if (workbook.namedRanges.length > 0) {
    lines.push('');
    lines.push('## Named Ranges');
    for (const nr of workbook.namedRanges.slice(0, 40)) {
      lines.push(`- \`${nr.name}\` -> \`${nr.ref}\`${nr.sheetScope ? ` (scope: ${nr.sheetScope})` : ''}`);
    }
  }

  if (workbook.crossSheetEdges.length > 0) {
    lines.push('');
    lines.push('## Cross-Sheet Dependencies');
    for (const edge of workbook.crossSheetEdges) {
      lines.push(`- \`${edge.from}\` references \`${edge.to}\` (${edge.formulaCount} formulas)`);
    }
  }

  lines.push('');
  lines.push('## Sheet Specifications');

  for (const sheet of includedSheets) {
    lines.push('');
    lines.push(
      `### ${sheet.index + 1}. ${sheet.name}${sheet.hidden ? ' (Hidden)' : ''} [${sheet.rowCount} rows x ${sheet.colCount} cols, ${sheet.formulaCount} formulas]`,
    );

    if (sheet.referencesSheets.length > 0) {
      lines.push(`- References: ${sheet.referencesSheets.join(', ')}`);
    }
    if (sheet.referencedBySheets.length > 0) {
      lines.push(`- Referenced by: ${sheet.referencedBySheets.join(', ')}`);
    }

    if (sheet.columns.length > 0) {
      lines.push('- Columns:');
      for (const col of sheet.columns) {
        const samples = col.sampleValues.length > 0 ? ` | e.g. ${col.sampleValues.join('; ')}` : '';
        lines.push(`  - ${col.letter}: ${col.header} (${col.inferredType}${col.formulaCount > 0 ? `, ${col.formulaCount} formulas` : ''})${samples}`);
      }
    } else {
      lines.push('- Columns: (Empty or unstructured sheet)');
    }

    if (sheet.formulaSummaries.length > 0) {
      const limit = options.includeAllFormulas ? sheet.formulaSummaries.length : 12;
      lines.push('- Key Formula Patterns:');
      for (const fs of sheet.formulaSummaries.slice(0, limit)) {
        lines.push(`  - ${fs.sampleCell} (${fs.columnHeader}, ${fs.count}x): \`${fs.sampleFormula}\``);
      }
      if (sheet.formulaSummaries.length > limit) {
        lines.push(`  - ...and ${sheet.formulaSummaries.length - limit} more formula patterns`);
      }
    }

    if (options.includeSampleRows > 0 && sheet.grid.length > 0) {
      const startRow = Math.max(0, sheet.headerRowIndex);
      const endRow = Math.min(sheet.grid.length, startRow + options.includeSampleRows + 1);
      const slice = sheet.grid.slice(startRow, endRow);
      if (slice.length > 0) {
        lines.push('- Sample Rows (CSV preview):');
        lines.push('```csv');
        for (const row of slice) {
          const vals = row.slice(0, 15).map((cell) => {
            const val = cell.formula ? `=${cell.formula}` : cell.display;
            return val.includes(',') || val.includes('"') ? `"${val.replace(/"/g, '""')}"` : val;
          });
          if (vals.some((v) => v !== '')) {
            lines.push(vals.join(','));
          }
        }
        lines.push('```');
      }
    }
  }

  return lines.join('\n');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
