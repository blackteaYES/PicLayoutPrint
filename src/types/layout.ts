export type DeviceProfile = 'desktop' | 'tablet' | 'mobile';
export type LengthUnit = 'mm' | 'cm' | 'inch';

export type PaperPresetId =
  | 'A4'
  | 'A3'
  | 'A5'
  | 'B4'
  | 'B5'
  | 'Letter'
  | '3R'
  | '4R'
  | '5R'
  | 'custom';

export type PaperOrientation = 'portrait' | 'landscape';

export interface PaperMarginsMm {
  top: number;
  right: number;
  bottom: number;
  left: number;
  locked: boolean;
}

export interface PaperConfig {
  presetId: PaperPresetId;
  widthMm: number;
  heightMm: number;
  orientation: PaperOrientation;
  marginsMm: PaperMarginsMm;
  showSafeMarginGuide: boolean;
  safeMarginMm: number;
}

export interface PhotoSizePreset {
  id: string;
  label: string;
  category: 'id-photo' | 'photo' | 'card' | 'custom';
  widthMm: number;
  heightMm: number;
  description?: string;
}

export type ColumnWidthMode = 'fixed-mm' | 'flex-fr' | 'percent';

export interface ColumnTrackConfig {
  id: string;
  label: string;
  mode: ColumnWidthMode;
  value: number;
}

export interface ComputedColumnTrack extends ColumnTrackConfig {
  computedXMm: number;
  computedWidthMm: number;
}

export type ColumnFillStrategy = 'column-flow' | 'fixed-row-grid';
export type PackingStrategyPreference = 'auto-best' | 'portrait' | 'landscape' | 'hybrid';
export type LayoutMode = 'grid' | 'photo-size' | 'custom-columns';
export type ImageFitMode = 'contain' | 'cover' | 'stretch';
export type ImageFilterMode = 'none' | 'grayscale' | 'doc-enhance' | 'invert';
export type CaptionField = 'none' | 'name' | 'index' | 'date' | 'custom';

export interface PrintDecorationConfig {
  showCropMarks: boolean;
  showCutGrid: boolean;
  captionField: CaptionField;
  headerText: string;
  showPageNumbers: boolean;
  watermarkText: string;
}

export interface LayoutConfig {
  mode: LayoutMode;
  gapMm: number;
  fitMode: ImageFitMode;
  autoRotateToFit: boolean;

  // 照片寸数排布模式
  photoPresetId: string;
  photoWidthMm: number;
  photoHeightMm: number;
  packingStrategy: PackingStrategyPreference;
  repeatSingleToFill: boolean;

  // 自定义多列模式
  columns: ColumnTrackConfig[];
  columnFillStrategy: ColumnFillStrategy;
  columnRowHeightMm: number;
  columnPreviewAspect: number;

  // 均分网格模式
  gridRows: number;
  gridCols: number;

  // 装饰与辅助标记
  decorations: PrintDecorationConfig;
}

export interface ImageAsset {
  id: string;
  name: string;
  relativePath: string;
  folderName: string;
  sourceType: 'file' | 'directory' | 'clipboard' | 'sample';
  file: File;
  naturalWidth: number;
  naturalHeight: number;
  sizeBytes: number;
  lastModified: number;
  takenAt?: number;
  thumbnailUrl: string;
  previewUrl: string;
  isSample?: boolean;
}

export interface CropRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export interface ImageAdjustments {
  filter: ImageFilterMode;
  brightness: number; // 50..150, default 100
  contrast: number;   // 50..180, default 100
}

export interface ItemBorderConfig {
  widthMm: number;
  color: string;
  style: 'solid' | 'dashed';
  radiusMm: number;
}

export interface PageEntry {
  instanceId: string;
  assetId: string;
}

export interface PlacedItem {
  id: string;
  assetId: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  flipX: boolean;
  flipY: boolean;
  fitMode: ImageFitMode;
  cropRect?: CropRect;
  adjustments: ImageAdjustments;
  border: ItemBorderConfig;
  customCaption?: string;
  slotIndex?: number;
}

export interface SlotPreview {
  slotIndex: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: 0 | 90;
  colIndex?: number;
}

export interface PackingCandidatePlan {
  strategy: Exclude<PackingStrategyPreference, 'auto-best'> | 'custom-columns' | 'grid';
  label: string;
  description: string;
  maxItemsPerPage: number;
  utilizationPercent: number;
  slots: SlotPreview[];
}

export interface ColumnLayoutCalculation {
  tracks: ComputedColumnTrack[];
  totalColumnsWidthMm: number;
  printableWidthMm: number;
  overflowMm: number;
  remainingMm: number;
  estimatedCapacityPerPage: number;
}

export interface PrintPage {
  id: string;
  index: number;
  entries: PageEntry[];
  items: PlacedItem[];
  previewSlots: SlotPreview[];
  overflowCount: number;
}

export type SortField = 'natural-name' | 'modified' | 'taken' | 'size' | 'manual';
export type SortDirection = 'asc' | 'desc';

export type OnboardingStatus = 'unseen' | 'asking' | 'active' | 'completed' | 'skipped';

export interface SavedTemplate {
  id: string;
  name: string;
  description: string;
  builtin?: boolean;
  paper: PaperConfig;
  layout: LayoutConfig;
  createdAt: number;
}
