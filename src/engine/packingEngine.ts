import type {
  ColumnLayoutCalculation,
  ColumnTrackConfig,
  ComputedColumnTrack,
  ImageAsset,
  LayoutConfig,
  PackingCandidatePlan,
  PageEntry,
  PaperConfig,
  PlacedItem,
  PrintDecorationConfig,
  PrintPage,
  SlotPreview,
} from '../types/layout';
import { getPrintableBounds, roundMm, uid } from '../utils/units';

const EPS = 1e-6;

function computeGridFitCount(areaSizeMm: number, itemSizeMm: number, gapMm: number): number {
  if (itemSizeMm <= 0 || areaSizeMm + EPS < itemSizeMm) return 0;
  return Math.max(0, Math.floor((areaSizeMm + gapMm + EPS) / (itemSizeMm + gapMm)));
}

function generateGridSlotsInRect(
  originX: number,
  originY: number,
  rectW: number,
  rectH: number,
  itemW: number,
  itemH: number,
  gapMm: number,
  rotationDeg: 0 | 90,
  startIndex: number,
  centerInRect = false,
): SlotPreview[] {
  const cols = computeGridFitCount(rectW, itemW, gapMm);
  const rows = computeGridFitCount(rectH, itemH, gapMm);
  if (cols === 0 || rows === 0) return [];

  const usedW = cols * itemW + (cols - 1) * gapMm;
  const usedH = rows * itemH + (rows - 1) * gapMm;
  const offsetX = centerInRect ? originX + (rectW - usedW) / 2 : originX;
  const offsetY = centerInRect ? originY + (rectH - usedH) / 2 : originY;

  const slots: SlotPreview[] = [];
  let idx = startIndex;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slots.push({
        slotIndex: idx++,
        xMm: roundMm(offsetX + c * (itemW + gapMm)),
        yMm: roundMm(offsetY + r * (itemH + gapMm)),
        widthMm: roundMm(itemW),
        heightMm: roundMm(itemH),
        rotationDeg,
      });
    }
  }
  return slots;
}

function centerSlotsWithinBounds(
  slots: SlotPreview[],
  bounds: { xMm: number; yMm: number; widthMm: number; heightMm: number },
): SlotPreview[] {
  if (slots.length === 0) return slots;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of slots) {
    minX = Math.min(minX, s.xMm);
    minY = Math.min(minY, s.yMm);
    maxX = Math.max(maxX, s.xMm + s.widthMm);
    maxY = Math.max(maxY, s.yMm + s.heightMm);
  }

  const blockW = maxX - minX;
  const blockH = maxY - minY;
  const shiftX = bounds.xMm + (bounds.widthMm - blockW) / 2 - minX;
  const shiftY = bounds.yMm + (bounds.heightMm - blockH) / 2 - minY;

  return slots.map((s) => ({
    ...s,
    xMm: roundMm(s.xMm + shiftX),
    yMm: roundMm(s.yMm + shiftY),
  }));
}

/**
 * 计算照片寸数在纸张内的三种排布候选方案（全正向、全横放、混合最密装箱）
 */
export function computePhotoPackingCandidates(
  paper: PaperConfig,
  photoWidthMm: number,
  photoHeightMm: number,
  gapMm: number,
  decorations?: Partial<PrintDecorationConfig>,
): PackingCandidatePlan[] {
  const bounds = getPrintableBounds(paper, decorations);
  const printableArea = bounds.widthMm * bounds.heightMm;
  const singleArea = Math.max(0.01, photoWidthMm * photoHeightMm);
  const calcUtil = (count: number) =>
    Math.min(100, Math.round(((count * singleArea) / printableArea) * 1000) / 10);

  const portraitSlots = generateGridSlotsInRect(
    bounds.xMm,
    bounds.yMm,
    bounds.widthMm,
    bounds.heightMm,
    photoWidthMm,
    photoHeightMm,
    gapMm,
    0,
    1,
    true,
  );
  const portraitCols = computeGridFitCount(bounds.widthMm, photoWidthMm, gapMm);
  const portraitRows = computeGridFitCount(bounds.heightMm, photoHeightMm, gapMm);

  const portraitPlan: PackingCandidatePlan = {
    strategy: 'portrait',
    label: '全正向整齐排列',
    description:
      portraitSlots.length > 0
        ? `${portraitCols} 列 × ${portraitRows} 行 = ${portraitSlots.length} 张`
        : '单张尺寸超出纸张可打印区域',
    maxItemsPerPage: portraitSlots.length,
    utilizationPercent: calcUtil(portraitSlots.length),
    slots: portraitSlots,
  };

  const landscapeSlots = generateGridSlotsInRect(
    bounds.xMm,
    bounds.yMm,
    bounds.widthMm,
    bounds.heightMm,
    photoHeightMm,
    photoWidthMm,
    gapMm,
    90,
    1,
    true,
  );
  const landscapeCols = computeGridFitCount(bounds.widthMm, photoHeightMm, gapMm);
  const landscapeRows = computeGridFitCount(bounds.heightMm, photoWidthMm, gapMm);

  const landscapePlan: PackingCandidatePlan = {
    strategy: 'landscape',
    label: '全横放整齐排列',
    description:
      landscapeSlots.length > 0
        ? `${landscapeCols} 列 × ${landscapeRows} 行 = ${landscapeSlots.length} 张`
        : '旋转 90° 后仍超出纸张可打印区域',
    maxItemsPerPage: landscapeSlots.length,
    utilizationPercent: calcUtil(landscapeSlots.length),
    slots: landscapeSlots,
  };

  let bestHybridSlots: SlotPreview[] = [];
  const tryCandidate = (slotsA: SlotPreview[], slotsB: SlotPreview[]) => {
    const combined = [...slotsA, ...slotsB].map((s, idx) => ({
      ...s,
      slotIndex: idx + 1,
    }));
    if (combined.length > bestHybridSlots.length) {
      bestHybridSlots = combined;
    }
  };

  for (let k = 1; k <= portraitCols; k++) {
    const leftW = k * photoWidthMm + (k - 1) * gapMm;
    const remW = bounds.widthMm - leftW - gapMm;
    if (remW + EPS < photoHeightMm) continue;
    const leftSlots = generateGridSlotsInRect(
      bounds.xMm,
      bounds.yMm,
      leftW,
      bounds.heightMm,
      photoWidthMm,
      photoHeightMm,
      gapMm,
      0,
      1,
    );
    const rightSlots = generateGridSlotsInRect(
      bounds.xMm + leftW + gapMm,
      bounds.yMm,
      remW,
      bounds.heightMm,
      photoHeightMm,
      photoWidthMm,
      gapMm,
      90,
      leftSlots.length + 1,
    );
    tryCandidate(leftSlots, rightSlots);
  }

  for (let k = 1; k <= landscapeCols; k++) {
    const leftW = k * photoHeightMm + (k - 1) * gapMm;
    const remW = bounds.widthMm - leftW - gapMm;
    if (remW + EPS < photoWidthMm) continue;
    const leftSlots = generateGridSlotsInRect(
      bounds.xMm,
      bounds.yMm,
      leftW,
      bounds.heightMm,
      photoHeightMm,
      photoWidthMm,
      gapMm,
      90,
      1,
    );
    const rightSlots = generateGridSlotsInRect(
      bounds.xMm + leftW + gapMm,
      bounds.yMm,
      remW,
      bounds.heightMm,
      photoWidthMm,
      photoHeightMm,
      gapMm,
      0,
      leftSlots.length + 1,
    );
    tryCandidate(leftSlots, rightSlots);
  }

  for (let r = 1; r <= portraitRows; r++) {
    const topH = r * photoHeightMm + (r - 1) * gapMm;
    const remH = bounds.heightMm - topH - gapMm;
    if (remH + EPS < photoWidthMm) continue;
    const topSlots = generateGridSlotsInRect(
      bounds.xMm,
      bounds.yMm,
      bounds.widthMm,
      topH,
      photoWidthMm,
      photoHeightMm,
      gapMm,
      0,
      1,
    );
    const bottomSlots = generateGridSlotsInRect(
      bounds.xMm,
      bounds.yMm + topH + gapMm,
      bounds.widthMm,
      remH,
      photoHeightMm,
      photoWidthMm,
      gapMm,
      90,
      topSlots.length + 1,
    );
    tryCandidate(topSlots, bottomSlots);
  }

  for (let r = 1; r <= landscapeRows; r++) {
    const topH = r * photoWidthMm + (r - 1) * gapMm;
    const remH = bounds.heightMm - topH - gapMm;
    if (remH + EPS < photoHeightMm) continue;
    const topSlots = generateGridSlotsInRect(
      bounds.xMm,
      bounds.yMm,
      bounds.widthMm,
      topH,
      photoHeightMm,
      photoWidthMm,
      gapMm,
      90,
      1,
    );
    const bottomSlots = generateGridSlotsInRect(
      bounds.xMm,
      bounds.yMm + topH + gapMm,
      bounds.widthMm,
      remH,
      photoWidthMm,
      photoHeightMm,
      gapMm,
      0,
      topSlots.length + 1,
    );
    tryCandidate(topSlots, bottomSlots);
  }

  if (bestHybridSlots.length === 0) {
    bestHybridSlots =
      portraitPlan.maxItemsPerPage >= landscapePlan.maxItemsPerPage
        ? portraitSlots
        : landscapeSlots;
  } else {
    bestHybridSlots = centerSlotsWithinBounds(bestHybridSlots, bounds);
  }

  const hybridPlan: PackingCandidatePlan = {
    strategy: 'hybrid',
    label: '横竖混合最密拼版',
    description:
      bestHybridSlots.length >
      Math.max(portraitPlan.maxItemsPerPage, landscapePlan.maxItemsPerPage)
        ? `横竖组合多塞进 ${
            bestHybridSlots.length -
            Math.max(portraitPlan.maxItemsPerPage, landscapePlan.maxItemsPerPage)
          } 张，共 ${bestHybridSlots.length} 张`
        : `当前尺寸横竖混排与单向同为 ${bestHybridSlots.length} 张`,
    maxItemsPerPage: bestHybridSlots.length,
    utilizationPercent: calcUtil(bestHybridSlots.length),
    slots: bestHybridSlots,
  };

  return [portraitPlan, landscapePlan, hybridPlan];
}

export function selectBestPhotoPackingPlan(
  candidates: PackingCandidatePlan[],
  preference: LayoutConfig['packingStrategy'],
): PackingCandidatePlan {
  if (preference !== 'auto-best') {
    const found = candidates.find((c) => c.strategy === preference);
    if (found) return found;
  }

  const [portrait, landscape, hybrid] = candidates;
  const maxHomogeneous =
    portrait.maxItemsPerPage >= landscape.maxItemsPerPage ? portrait : landscape;

  if (hybrid.maxItemsPerPage > maxHomogeneous.maxItemsPerPage) {
    return hybrid;
  }
  return maxHomogeneous;
}

export function computeColumnTracks(
  paper: PaperConfig,
  gapMm: number,
  columns: ColumnTrackConfig[],
  columnFillStrategy: LayoutConfig['columnFillStrategy'] = 'column-flow',
  columnRowHeightMm = 60,
  columnPreviewAspect = 1.25,
  decorations?: Partial<PrintDecorationConfig>,
): ColumnLayoutCalculation {
  const bounds = getPrintableBounds(paper, decorations);
  if (columns.length === 0) {
    return {
      tracks: [],
      totalColumnsWidthMm: 0,
      printableWidthMm: roundMm(bounds.widthMm),
      overflowMm: 0,
      remainingMm: roundMm(bounds.widthMm),
      estimatedCapacityPerPage: 0,
    };
  }

  const totalGapW = Math.max(0, columns.length - 1) * gapMm;
  const availableForCols = Math.max(0, bounds.widthMm - totalGapW);

  let usedFixedAndPercent = 0;
  let totalFr = 0;

  const baseWidths = columns.map((col) => {
    if (col.mode === 'fixed-mm') {
      const w = Math.max(5, col.value);
      usedFixedAndPercent += w;
      return w;
    }
    if (col.mode === 'percent') {
      const w = Math.max(5, (availableForCols * col.value) / 100);
      usedFixedAndPercent += w;
      return w;
    }
    totalFr += Math.max(0.1, col.value);
    return 0;
  });

  const remForFr = Math.max(0, availableForCols - usedFixedAndPercent);
  const tracks: ComputedColumnTrack[] = [];
  let cursorX = bounds.xMm;
  let sumColWidths = 0;

  for (let i = 0; i < columns.length; i++) {
    const col = columns[i];
    let w = baseWidths[i];
    if (col.mode === 'flex-fr') {
      w = totalFr > 0 ? (remForFr * Math.max(0.1, col.value)) / totalFr : 0;
    }
    w = roundMm(Math.max(5, w));
    tracks.push({
      ...col,
      computedXMm: roundMm(cursorX),
      computedWidthMm: w,
    });
    cursorX += w + gapMm;
    sumColWidths += w;
  }

  const totalSpanWithGaps = roundMm(sumColWidths + totalGapW);
  const overflowMm = roundMm(Math.max(0, totalSpanWithGaps - bounds.widthMm));
  const remainingMm = roundMm(Math.max(0, bounds.widthMm - totalSpanWithGaps));

  let estimatedCapacityPerPage = 0;
  for (const t of tracks) {
    const estItemH =
      columnFillStrategy === 'fixed-row-grid'
        ? Math.max(10, columnRowHeightMm)
        : Math.max(12, t.computedWidthMm * columnPreviewAspect);
    estimatedCapacityPerPage += computeGridFitCount(bounds.heightMm, estItemH, gapMm);
  }

  return {
    tracks,
    totalColumnsWidthMm: totalSpanWithGaps,
    printableWidthMm: roundMm(bounds.widthMm),
    overflowMm,
    remainingMm,
    estimatedCapacityPerPage,
  };
}

export function computeGridSlots(paper: PaperConfig, layout: LayoutConfig): SlotPreview[] {
  const bounds = getPrintableBounds(paper, layout.decorations);
  const cols = Math.max(1, Math.min(20, Math.round(layout.gridCols)));
  const rows = Math.max(1, Math.min(20, Math.round(layout.gridRows)));
  const gap = Math.max(0, layout.gapMm);

  const cellW = (bounds.widthMm - (cols - 1) * gap) / cols;
  const cellH = (bounds.heightMm - (rows - 1) * gap) / rows;
  if (cellW <= 2 || cellH <= 2) return [];

  const slots: SlotPreview[] = [];
  let idx = 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slots.push({
        slotIndex: idx++,
        xMm: roundMm(bounds.xMm + c * (cellW + gap)),
        yMm: roundMm(bounds.yMm + r * (cellH + gap)),
        widthMm: roundMm(cellW),
        heightMm: roundMm(cellH),
        rotationDeg: 0,
      });
    }
  }
  return slots;
}

function buildColumnPreviewSlots(
  paper: PaperConfig,
  layout: LayoutConfig,
  columnCalc: ColumnLayoutCalculation,
): SlotPreview[] {
  const bounds = getPrintableBounds(paper, layout.decorations);
  const tracks = columnCalc.tracks;
  const slots: SlotPreview[] = [];
  let slotIndex = 1;

  if (layout.columnFillStrategy === 'fixed-row-grid') {
    const rowH = Math.max(10, layout.columnRowHeightMm);
    const rows = computeGridFitCount(bounds.heightMm, rowH, layout.gapMm);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < tracks.length; c++) {
        slots.push({
          slotIndex: slotIndex++,
          xMm: tracks[c].computedXMm,
          yMm: roundMm(bounds.yMm + r * (rowH + layout.gapMm)),
          widthMm: tracks[c].computedWidthMm,
          heightMm: roundMm(rowH),
          rotationDeg: 0,
          colIndex: c,
        });
      }
    }
    return slots;
  }

  for (let c = 0; c < tracks.length; c++) {
    const t = tracks[c];
    const estH = roundMm(
      Math.min(bounds.heightMm, Math.max(12, t.computedWidthMm * layout.columnPreviewAspect)),
    );
    let cursorY = bounds.yMm;
    while (cursorY + estH <= bounds.yMm + bounds.heightMm + EPS) {
      slots.push({
        slotIndex: slotIndex++,
        xMm: t.computedXMm,
        yMm: roundMm(cursorY),
        widthMm: t.computedWidthMm,
        heightMm: estH,
        rotationDeg: 0,
        colIndex: c,
      });
      cursorY += estH + layout.gapMm;
    }
  }
  return slots;
}

function createPlacedItemFromEntry(
  entry: PageEntry,
  asset: ImageAsset,
  slot: {
    xMm: number;
    yMm: number;
    widthMm: number;
    heightMm: number;
    slotIndex?: number;
  },
  layout: LayoutConfig,
  overrideId?: string,
): PlacedItem {
  const slotLandscape = slot.widthMm > slot.heightMm;
  const assetLandscape = asset.naturalWidth > asset.naturalHeight;
  const shouldAutoRotate =
    layout.autoRotateToFit &&
    Math.abs(slot.widthMm - slot.heightMm) > 1 &&
    Math.abs(asset.naturalWidth - asset.naturalHeight) > 4 &&
    slotLandscape !== assetLandscape;

  return {
    id: overrideId ?? entry.instanceId,
    assetId: entry.assetId,
    xMm: slot.xMm,
    yMm: slot.yMm,
    widthMm: slot.widthMm,
    heightMm: slot.heightMm,
    rotationDeg: shouldAutoRotate ? 90 : 0,
    flipX: false,
    flipY: false,
    fitMode: layout.fitMode,
    adjustments: {
      filter: 'none',
      brightness: 100,
      contrast: 100,
    },
    border: {
      widthMm: 0,
      color: '#cbd5e1',
      style: 'solid',
      radiusMm: 0,
    },
    slotIndex: slot.slotIndex,
  };
}

export interface LayoutMetadataResult {
  packingCandidates: PackingCandidatePlan[];
  activePackingPlan: PackingCandidatePlan | null;
  columnCalc: ColumnLayoutCalculation | null;
  previewSlots: SlotPreview[];
}

export function computeLayoutMetadata(
  paper: PaperConfig,
  layout: LayoutConfig,
): LayoutMetadataResult {
  if (layout.mode === 'photo-size') {
    const candidates = computePhotoPackingCandidates(
      paper,
      layout.photoWidthMm,
      layout.photoHeightMm,
      layout.gapMm,
      layout.decorations,
    );
    const activePlan = selectBestPhotoPackingPlan(candidates, layout.packingStrategy);
    return {
      packingCandidates: candidates,
      activePackingPlan: activePlan,
      columnCalc: null,
      previewSlots: activePlan.slots,
    };
  }

  if (layout.mode === 'grid') {
    const slots = computeGridSlots(paper, layout);
    const activePlan: PackingCandidatePlan = {
      strategy: 'grid',
      label: `${layout.gridCols} × ${layout.gridRows} 网格`,
      description: `每页 ${slots.length} 格`,
      maxItemsPerPage: slots.length,
      utilizationPercent: 100,
      slots,
    };
    return {
      packingCandidates: [],
      activePackingPlan: activePlan,
      columnCalc: null,
      previewSlots: slots,
    };
  }

  const columnCalc = computeColumnTracks(
    paper,
    layout.gapMm,
    layout.columns,
    layout.columnFillStrategy,
    layout.columnRowHeightMm,
    layout.columnPreviewAspect,
    layout.decorations,
  );
  const previewSlots = buildColumnPreviewSlots(paper, layout, columnCalc);
  return {
    packingCandidates: [],
    activePackingPlan: {
      strategy: 'custom-columns',
      label: `${columnCalc.tracks.length} 列自定义布局`,
      description:
        layout.columnFillStrategy === 'fixed-row-grid'
          ? `每页固定可放 ${previewSlots.length} 格`
          : `预计每页可放约 ${previewSlots.length} 张`,
      maxItemsPerPage: previewSlots.length,
      utilizationPercent: 100,
      slots: previewSlots,
    },
    columnCalc,
    previewSlots,
  };
}

/**
 * 独立排版单个页面：仅重排当前页面所持有的 entries，绝不干扰其他页或误删空白页
 */
export function layoutSinglePage(
  pageId: string,
  pageIndex: number,
  entries: PageEntry[],
  paper: PaperConfig,
  layout: LayoutConfig,
  assetsMap: Map<string, ImageAsset>,
  meta: LayoutMetadataResult,
): PrintPage {
  const validEntries = entries.filter((e) => assetsMap.has(e.assetId));

  // 槽位固定模式：grid、photo-size、custom-columns (fixed-row-grid)
  const usesFixedSlots =
    layout.mode === 'grid' ||
    layout.mode === 'photo-size' ||
    (layout.mode === 'custom-columns' && layout.columnFillStrategy === 'fixed-row-grid');

  if (usesFixedSlots) {
    const slots = meta.previewSlots;
    if (slots.length === 0 || validEntries.length === 0) {
      return {
        id: pageId,
        index: pageIndex,
        entries: validEntries,
        items: [],
        previewSlots: slots,
        overflowCount: slots.length === 0 ? validEntries.length : 0,
      };
    }

    if (layout.repeatSingleToFill && layout.mode !== 'custom-columns') {
      const firstEntry = validEntries[0];
      const firstAsset = assetsMap.get(firstEntry.assetId)!;
      const items = slots.map((slot, idx) =>
        createPlacedItemFromEntry(
          firstEntry,
          firstAsset,
          slot,
          layout,
          `${firstEntry.instanceId}__rep_${idx}`,
        ),
      );
      return {
        id: pageId,
        index: pageIndex,
        entries: validEntries,
        items,
        previewSlots: slots,
        overflowCount: 0,
      };
    }

    const fitCount = Math.min(validEntries.length, slots.length);
    const items: PlacedItem[] = [];
    for (let i = 0; i < fitCount; i++) {
      const entry = validEntries[i];
      const asset = assetsMap.get(entry.assetId)!;
      items.push(createPlacedItemFromEntry(entry, asset, slots[i], layout));
    }

    return {
      id: pageId,
      index: pageIndex,
      entries: validEntries,
      items,
      previewSlots: slots,
      overflowCount: Math.max(0, validEntries.length - slots.length),
    };
  }

  // 列瀑布流模式：仅排入当前页可容纳下的图片，记录超出数量
  const bounds = getPrintableBounds(paper, layout.decorations);
  const tracks = meta.columnCalc?.tracks ?? [];
  if (tracks.length === 0 || validEntries.length === 0) {
    return {
      id: pageId,
      index: pageIndex,
      entries: validEntries,
      items: [],
      previewSlots: meta.previewSlots,
      overflowCount: tracks.length === 0 ? validEntries.length : 0,
    };
  }

  const colHeights = tracks.map(() => 0);
  const items: PlacedItem[] = [];
  let overflowCount = 0;

  for (let i = 0; i < validEntries.length; i++) {
    const entry = validEntries[i];
    const asset = assetsMap.get(entry.assetId)!;
    const ratio = asset.naturalHeight / Math.max(1, asset.naturalWidth);

    let chosenCol = -1;
    let minTopY = Infinity;
    let chosenHeight = 0;

    for (let c = 0; c < tracks.length; c++) {
      const t = tracks[c];
      const rawH = roundMm(t.computedWidthMm * ratio);
      const itemH = Math.min(bounds.heightMm, Math.max(8, rawH));
      const usedH = colHeights[c];
      const nextTop = usedH === 0 ? 0 : usedH + layout.gapMm;

      if (nextTop + itemH <= bounds.heightMm + EPS) {
        if (nextTop < minTopY - EPS) {
          minTopY = nextTop;
          chosenCol = c;
          chosenHeight = itemH;
        }
      }
    }

    if (chosenCol === -1) {
      overflowCount = validEntries.length - i;
      break;
    }

    const track = tracks[chosenCol];
    const yOffset = colHeights[chosenCol] === 0 ? 0 : colHeights[chosenCol] + layout.gapMm;
    const yMm = roundMm(bounds.yMm + yOffset);

    items.push({
      id: entry.instanceId,
      assetId: entry.assetId,
      xMm: track.computedXMm,
      yMm,
      widthMm: track.computedWidthMm,
      heightMm: chosenHeight,
      rotationDeg: 0,
      flipX: false,
      flipY: false,
      fitMode: 'contain',
      adjustments: { filter: 'none', brightness: 100, contrast: 100 },
      border: { widthMm: 0, color: '#cbd5e1', style: 'solid', radiusMm: 0 },
      slotIndex: i + 1,
    });

    colHeights[chosenCol] = roundMm(yOffset + chosenHeight);
  }

  return {
    id: pageId,
    index: pageIndex,
    entries: validEntries,
    items,
    previewSlots: meta.previewSlots,
    overflowCount,
  };
}

/**
 * 将一批图片按当前版面容量流式分配到多个独立页面（用于初次导入或显式全局分页）
 */
export function paginateEntriesAcrossPages(
  entries: PageEntry[],
  paper: PaperConfig,
  layout: LayoutConfig,
  assetsMap: Map<string, ImageAsset>,
): { pages: PrintPage[]; meta: LayoutMetadataResult } {
  const meta = computeLayoutMetadata(paper, layout);
  const valid = entries.filter((e) => assetsMap.has(e.assetId));

  if (valid.length === 0) {
    return {
      pages: [layoutSinglePage(uid('page'), 0, [], paper, layout, assetsMap, meta)],
      meta,
    };
  }

  if (layout.repeatSingleToFill && layout.mode !== 'custom-columns') {
    return {
      pages: [layoutSinglePage(uid('page'), 0, valid, paper, layout, assetsMap, meta)],
      meta,
    };
  }

  const pages: PrintPage[] = [];
  let cursor = 0;

  while (cursor < valid.length) {
    const remaining = valid.slice(cursor);
    const trialPage = layoutSinglePage(
      uid('page'),
      pages.length,
      remaining,
      paper,
      layout,
      assetsMap,
      meta,
    );

    const placedCount = trialPage.items.length;
    if (placedCount === 0) {
      // 防止单图过大死循环：强行归入当前页并结束
      pages.push(trialPage);
      break;
    }

    const pageEntries = remaining.slice(0, placedCount);
    pages.push({
      ...trialPage,
      entries: pageEntries,
      overflowCount: 0,
    });
    cursor += placedCount;
  }

  return { pages, meta };
}
