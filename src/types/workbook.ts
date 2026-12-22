export interface ParsedCell {
  address: string;
  row: number;
  col: number;
  display: string;
  raw: string | number | boolean | Date | null;
  formula?: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'formula' | 'error' | 'empty';
  numberFormat?: string;
}

export interface FormulaSummary {
  columnLetter: string;
  columnHeader: string;
  count: number;
  sampleCell: string;
  sampleFormula: string;
  normalizedPattern: string;
  referencedSheets: string[];
}

export interface ColumnProfile {
  letter: string;
  index: number;
  header: string;
  inferredType: string;
  nonEmptyCount: number;
  formulaCount: number;
  sampleValues: string[];
}

export interface ParsedSheet {
  index: number;
  name: string;
  hidden: boolean;
  rowCount: number;
  colCount: number;
  nonEmptyCellCount: number;
  formulaCount: number;
  mergedRangesCount: number;
  headerRowIndex: number;
  columns: ColumnProfile[];
  formulaSummaries: FormulaSummary[];
  referencesSheets: string[];
  referencedBySheets: string[];
  grid: ParsedCell[][];
  truncatedRows: boolean;
  truncatedCols: boolean;
}

export interface NamedRangeInfo {
  name: string;
  ref: string;
  sheetScope?: string;
  comment?: string;
}

export interface ParsedWorkbook {
  fileName: string;
  fileSizeBytes: number;
  parsedAt: string;
  sheetCount: number;
  totalRows: number;
  totalFormulas: number;
  crossSheetEdges: Array<{ from: string; to: string; formulaCount: number }>;
  namedRanges: NamedRangeInfo[];
  sheets: ParsedSheet[];
}

export interface BlueprintOptions {
  includeSampleRows: number;
  includeAllFormulas: boolean;
  includeHiddenSheets: boolean;
}
