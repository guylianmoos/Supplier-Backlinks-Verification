export type SheetType =
  | "flat-list"
  | "multi-section"
  | "order-summary"
  | "traffic-order"
  | "unknown";

export type SectionType =
  | "backlink-order"
  | "crosslink-order"
  | "homepage-link-order"
  | "traffic-order"
  | "order-header";

export interface SheetClassification {
  sheetName: string;
  type: SheetType;
  headerRow?: number;
  columns?: ColumnMapping;
  sections?: SectionInfo[];
}

export interface SectionInfo {
  type: SectionType;
  orderDate?: string;
  orderLabel?: string;
  sectionLabel?: string;
  headerRow: number;
  dataStartRow: number;
  dataEndRow: number;
  columns: ColumnMapping;
}

export interface ColumnMapping {
  sourceUrl?: number;
  targetUrl?: number;
  anchor?: number;
  quantity?: number;
  status?: number;
  linkType?: number;
  serialNumber?: number;
  orderDate?: number;
  cost?: number;
  paymentStatus?: number;
  confidence: Record<string, number>;
}

export interface ExtractedRow {
  sourceUrl?: string;
  targetUrl?: string;
  anchor?: string;
  quantity?: number;
  linkType?: string;
  status?: string;
  orderDate?: string;
  orderLabel?: string;
  sectionType?: SectionType;
  totalCost?: string;
  paymentStatus?: string;
  sheetName: string;
  rowNumber: number;
  originalValues: Record<string, unknown>;
  isTrafficOrder: boolean;
  isSubtotal: boolean;
  isSectionHeader: boolean;
  isOrderSummary?: boolean;
}

export type DedupCategory =
  | "new"
  | "existing"
  | "changed"
  | "duplicate"
  | "excluded"
  | "awaiting-delivery"
  | "error";

export interface DedupResult {
  row: ExtractedRow;
  category: DedupCategory;
  existingPlacementId?: string;
  changes?: Record<string, { old: unknown; new: unknown }>;
  reason?: string;
}

export interface ImportPreview {
  batchId: string;
  filename: string;
  fileHash: string;
  isDuplicateFile: boolean;
  sheets: SheetClassification[];
  rows: DedupResult[];
  summary: ImportSummary;
}

export interface ImportSummary {
  totalFilesProcessed: number;
  totalSheetsProcessed: number;
  totalRowsExtracted: number;
  newPlacements: number;
  existingPlacements: number;
  changedRecords: number;
  duplicateRows: number;
  excludedRows: number;
  awaitingDelivery: number;
  errors: number;
  trafficOrdersExcluded: number;
}
