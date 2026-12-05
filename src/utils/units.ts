import type {
  ImageAsset,
  LengthUnit,
  PaperConfig,
  PlacedItem,
  PrintDecorationConfig,
} from '../types/layout';

export const MM_PER_INCH = 25.4;
export const SCREEN_DPI = 96;
export const PDF_DPI = 72;

export function roundMm(value: number): number {
  return Math.round(value * 100) / 100;
}

export function fromMm(mm: number, unit: LengthUnit): number {
  switch (unit) {
    case 'mm':
      return Math.round(mm * 10) / 10;
    case 'cm':
      return Math.round((mm / 10) * 100) / 100;
    case 'inch':
      return Math.round((mm / MM_PER_INCH) * 100) / 100;
  }
}

export function toMm(value: number, unit: LengthUnit): number {
  if (!Number.isFinite(value)) return 0;
  switch (unit) {
    case 'mm':
      return value;
    case 'cm':
      return value * 10;
    case 'inch':
      return value * MM_PER_INCH;
  }
}

export function mmToScreenPx(mm: number, zoom = 1): number {
  return (mm * SCREEN_DPI * zoom) / MM_PER_INCH;
}

export function mmToExportPx(mm: number, dpi: number): number {
  return Math.max(1, Math.round((mm * dpi) / MM_PER_INCH));
}

export function mmToPdfPt(mm: number): number {
  return (mm * PDF_DPI) / MM_PER_INCH;
}

export function getOrientedPaperDimensions(paper: PaperConfig): {
  widthMm: number;
  heightMm: number;
} {
  const shortSide = Math.min(paper.widthMm, paper.heightMm);
  const longSide = Math.max(paper.widthMm, paper.heightMm);
  return paper.orientation === 'portrait'
    ? { widthMm: shortSide, heightMm: longSide }
    : { widthMm: longSide, heightMm: shortSide };
}

/**
 * 计算有效可打印区域，自动为页眉、页码与图注预留专属安全通道，避免任何标注重叠
 */
export function getPrintableBounds(
  paper: PaperConfig,
  decorations?: Partial<PrintDecorationConfig>,
): {
  paperWidthMm: number;
  paperHeightMm: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
} {
  const { widthMm: paperWidthMm, heightMm: paperHeightMm } =
    getOrientedPaperDimensions(paper);
  const minTop = decorations?.headerText?.trim() ? 9 : 0;
  const minBottomBase = decorations?.showPageNumbers ? 9 : 0;
  const extraCaptionPad =
    decorations?.captionField && decorations.captionField !== 'none' ? 3.5 : 0;
  const minBottom = minBottomBase + extraCaptionPad;

  const topMargin = Math.max(0, paper.marginsMm.top, minTop);
  const bottomMargin = Math.max(0, paper.marginsMm.bottom, minBottom);
  const leftMargin = Math.max(0, paper.marginsMm.left);
  const rightMargin = Math.max(0, paper.marginsMm.right);

  const widthMm = Math.max(10, paperWidthMm - leftMargin - rightMargin);
  const heightMm = Math.max(10, paperHeightMm - topMargin - bottomMargin);

  return {
    paperWidthMm,
    paperHeightMm,
    xMm: leftMargin,
    yMm: topMargin,
    widthMm,
    heightMm,
  };
}

/**
 * 根据图片间距计算自适应裁切线伸出长度与起点偏移，防止相邻图片的裁切准星打架撞成小方框
 */
export function getCropMarkMetrics(gapMm: number): {
  offsetMm: number;
  lengthMm: number;
} {
  if (gapMm <= 0.5) {
    return { offsetMm: 0.1, lengthMm: 0.9 };
  }
  const maxReach = Math.min(2.5, Math.max(0.7, gapMm * 0.42));
  const offsetMm = Math.min(0.45, roundMm(maxReach * 0.2));
  const lengthMm = roundMm(Math.max(0.5, maxReach - offsetMm));
  return { offsetMm, lengthMm };
}

const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

export function compareNaturalNames(a: string, b: string): number {
  return collator.compare(a, b);
}

/**
 * 计算图片放置在目标毫米尺寸框内时的有效打印 DPI
 */
export function computeEffectivePrintDpi(
  asset: ImageAsset | undefined,
  item: Pick<PlacedItem, 'widthMm' | 'heightMm' | 'rotationDeg' | 'cropRect'>,
): number | null {
  if (!asset || asset.naturalWidth <= 0 || asset.naturalHeight <= 0) return null;

  const cropW = item.cropRect ? item.cropRect.w : 1;
  const cropH = item.cropRect ? item.cropRect.h : 1;
  const srcPxW = asset.naturalWidth * cropW;
  const srcPxH = asset.naturalHeight * cropH;

  const rotated = Math.abs(item.rotationDeg % 180) === 90;
  const targetWIn = (rotated ? item.heightMm : item.widthMm) / MM_PER_INCH;
  const targetHIn = (rotated ? item.widthMm : item.heightMm) / MM_PER_INCH;

  if (targetWIn <= 0 || targetHIn <= 0) return null;
  const dpiW = srcPxW / targetWIn;
  const dpiH = srcPxH / targetHIn;
  return Math.round(Math.min(dpiW, dpiH));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}
