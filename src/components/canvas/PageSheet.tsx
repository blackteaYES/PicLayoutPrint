import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Crop,
  FlipHorizontal2,
  RotateCw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { getPreviewCssFilter } from '../../services/imageProcessing';
import type {
  ColumnLayoutCalculation,
  ImageAsset,
  LayoutConfig,
  PaperConfig,
  PlacedItem,
  PrintPage,
} from '../../types/layout';
import {
  computeEffectivePrintDpi,
  getCropMarkMetrics,
  getOrientedPaperDimensions,
  getPrintableBounds,
  mmToScreenPx,
  roundMm,
} from '../../utils/units';

interface PageSheetProps {
  page: PrintPage;
  totalPages: number;
  paper: PaperConfig;
  layout: LayoutConfig;
  assetsMap: Map<string, ImageAsset>;
  zoom: number;
  pureMode?: boolean; // 纯净预览 & 打印模式：隐藏安全线、选中框、空白槽位、DPI 角标
  physicalMmUnits?: boolean; // 仅浏览器 @media print 时使用物理 mm CSS 单位
  selectedItemId?: string | null;
  columnCalc?: ColumnLayoutCalculation | null;
  onSelectItem?: (itemId: string | null) => void;
  onSwapItems?: (itemIdA: string, itemIdB: string) => void;
  onMoveItemToSlot?: (itemId: string, targetSlotIndex: number) => void;
  onRotateItem?: (itemId: string, deg: number) => void;
  onFlipItem?: (itemId: string) => void;
  onCropItem?: (itemId: string) => void;
  onDuplicateItem?: (itemId: string) => void;
  onRemoveItem?: (itemId: string) => void;
  onDropAssetOnItem?: (itemId: string, assetId: string) => void;
  onDropAssetOnCanvas?: (assetId: string) => void;
  onResizeColumnDivider?: (leftColId: string, rightColId: string, deltaMm: number) => void;
  onOpenItemInspector?: () => void;
}

function resolveCaption(
  item: PlacedItem,
  asset: ImageAsset | undefined,
  captionField: LayoutConfig['decorations']['captionField'],
  globalIndex: number,
): string {
  if (captionField === 'none') return '';
  if (captionField === 'custom') return item.customCaption?.trim() || '';
  if (captionField === 'index') return `#${globalIndex}`;
  if (captionField === 'name') return asset ? asset.name.replace(/\.[^/.]+$/, '') : '';
  if (captionField === 'date') {
    const ts = asset?.takenAt ?? asset?.lastModified;
    if (!ts) return '';
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`;
  }
  return '';
}

function computeFittedImageDimensions(
  asset: ImageAsset,
  item: PlacedItem,
): {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  preRotW: number;
  preRotH: number;
} {
  const crop = item.cropRect ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = crop.x * asset.naturalWidth;
  const sy = crop.y * asset.naturalHeight;
  const sw = Math.max(1, crop.w * asset.naturalWidth);
  const sh = Math.max(1, crop.h * asset.naturalHeight);

  const rotatedQuarter = Math.abs(item.rotationDeg % 180) === 90;
  const effSrcW = rotatedQuarter ? sh : sw;
  const effSrcH = rotatedQuarter ? sw : sh;

  let drawBoxW = item.widthMm;
  let drawBoxH = item.heightMm;

  if (item.fitMode === 'contain') {
    const scale = Math.min(item.widthMm / effSrcW, item.heightMm / effSrcH);
    drawBoxW = effSrcW * scale;
    drawBoxH = effSrcH * scale;
  } else if (item.fitMode === 'cover') {
    const scale = Math.max(item.widthMm / effSrcW, item.heightMm / effSrcH);
    drawBoxW = effSrcW * scale;
    drawBoxH = effSrcH * scale;
  }

  return {
    sx,
    sy,
    sw,
    sh,
    preRotW: rotatedQuarter ? drawBoxH : drawBoxW,
    preRotH: rotatedQuarter ? drawBoxW : drawBoxH,
  };
}

export const PageSheet: React.FC<PageSheetProps> = ({
  page,
  totalPages,
  paper,
  layout,
  assetsMap,
  zoom,
  pureMode = false,
  physicalMmUnits = false,
  selectedItemId,
  columnCalc,
  onSelectItem,
  onSwapItems,
  onMoveItemToSlot,
  onRotateItem,
  onFlipItem,
  onCropItem,
  onDuplicateItem,
  onRemoveItem,
  onDropAssetOnItem,
  onDropAssetOnCanvas,
  onResizeColumnDivider,
  onOpenItemInspector,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);

  // 画布直接拖拽互换位置状态
  const [swapDrag, setSwapDrag] = useState<{
    sourceItemId: string;
    thumbUrl: string;
    clientX: number;
    clientY: number;
    hoverItemId: string | null;
    hoverEmptySlotIndex: number | null;
  } | null>(null);

  const { widthMm: paperW, heightMm: paperH } = getOrientedPaperDimensions(paper);
  const bounds = getPrintableBounds(paper, layout.decorations);
  const cropMetrics = getCropMarkMetrics(layout.gapMm);

  const unitFactor = physicalMmUnits ? null : mmToScreenPx(1, zoom);
  const toStyleDim = (mm: number): string =>
    physicalMmUnits ? `${mm}mm` : `${mm * (unitFactor ?? 1)}px`;

  const pxPerMm = mmToScreenPx(1, zoom);

  const startSwapDrag = (e: React.PointerEvent, item: PlacedItem) => {
    if (pureMode || e.button !== 0) return;
    // 单图铺满模式下仅支持点击选中，不触发同源互换
    if (layout.repeatSingleToFill) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const asset = assetsMap.get(item.assetId);
    let dragging = false;

    const findTargetUnderPointer = (cx: number, cy: number) => {
      const elements = document.elementsFromPoint(cx, cy);
      let hoverItemId: string | null = null;
      let hoverEmptySlotIndex: number | null = null;

      for (const el of elements) {
        const htmlEl = el as HTMLElement;
        const targetItemId = htmlEl.dataset?.slotItemId;
        if (targetItemId && targetItemId !== item.id) {
          hoverItemId = targetItemId;
          break;
        }
        const emptyIdxStr = htmlEl.dataset?.emptySlotIndex;
        if (emptyIdxStr) {
          hoverEmptySlotIndex = Number(emptyIdxStr);
          break;
        }
      }
      return { hoverItemId, hoverEmptySlotIndex };
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) {
        return;
      }
      dragging = true;
      const hit = findTargetUnderPointer(ev.clientX, ev.clientY);
      setSwapDrag({
        sourceItemId: item.id,
        thumbUrl: asset?.thumbnailUrl || asset?.previewUrl || '',
        clientX: ev.clientX,
        clientY: ev.clientY,
        hoverItemId: hit.hoverItemId,
        hoverEmptySlotIndex: hit.hoverEmptySlotIndex,
      });
    };

    const onPointerUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);

      if (dragging) {
        const hit = findTargetUnderPointer(ev.clientX, ev.clientY);
        setSwapDrag(null);
        if (hit.hoverItemId) {
          onSwapItems?.(item.id, hit.hoverItemId);
        } else if (hit.hoverEmptySlotIndex !== null) {
          onMoveItemToSlot?.(item.id, hit.hoverEmptySlotIndex);
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const startDividerDrag = (
    e: React.PointerEvent,
    leftColId: string,
    rightColId: string,
  ) => {
    if (pureMode || !onResizeColumnDivider) return;
    e.stopPropagation();
    let prevX = e.clientX;
    const onMove = (ev: PointerEvent) => {
      const dxMm = (ev.clientX - prevX) / pxPerMm;
      if (Math.abs(dxMm) >= 0.3) {
        onResizeColumnDivider(leftColId, rightColId, roundMm(dxMm));
        prevX = ev.clientX;
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const watermarkNodes = useMemo(() => {
    const wm = layout.decorations.watermarkText.trim();
    if (!wm) return null;
    const nodes: Array<{ x: number; y: number }> = [];
    for (let y = 35; y < paperH; y += 65) {
      for (let x = 40; x < paperW; x += 75) {
        nodes.push({ x, y });
      }
    }
    return nodes.map((pos, idx) => (
      <div
        key={idx}
        className="pointer-events-none absolute select-none font-bold text-slate-700/15"
        style={{
          left: toStyleDim(pos.x),
          top: toStyleDim(pos.y),
          transform: 'translate(-50%, -50%) rotate(-30deg)',
          fontSize: toStyleDim(7),
          whiteSpace: 'nowrap',
        }}
      >
        {wm}
      </div>
    ));
  }, [layout.decorations.watermarkText, paperH, paperW, physicalMmUnits, unitFactor]);

  const showEmptyPlaceholders =
    !pureMode &&
    page.previewSlots.length > 0 &&
    (page.items.length === 0 || layout.mode === 'photo-size' || layout.mode === 'grid');

  const occupiedSlotCount = page.items.length;
  const globalItemOffset = page.index * Math.max(1, page.items.length);

  return (
    <div className="relative inline-block">
      {/* 自定义多列模式下在纸张上方展示可拖拽列宽标尺条 */}
      {!pureMode &&
        layout.mode === 'custom-columns' &&
        columnCalc &&
        columnCalc.tracks.length > 0 && (
          <div
            className="relative mb-1.5 h-6 select-none"
            style={{ width: toStyleDim(paperW) }}
          >
            {columnCalc.tracks.map((track, idx) => {
              const nextTrack = columnCalc.tracks[idx + 1];
              return (
                <React.Fragment key={track.id}>
                  <div
                    className="absolute top-0 flex h-5 items-center justify-center rounded border border-blue-300 bg-blue-50/90 px-1 text-[10px] font-medium text-blue-700 shadow-xs"
                    style={{
                      left: toStyleDim(track.computedXMm),
                      width: toStyleDim(track.computedWidthMm),
                    }}
                  >
                    <span className="truncate">
                      {track.label}: {track.computedWidthMm}mm
                    </span>
                  </div>
                  {nextTrack && (
                    <button
                      type="button"
                      title="左右拖拽调整相邻列宽"
                      onPointerDown={(e) => startDividerDrag(e, track.id, nextTrack.id)}
                      className="absolute top-0 z-10 flex h-5 w-3 -translate-x-1/2 cursor-col-resize items-center justify-center rounded bg-blue-600 text-[9px] font-bold text-white shadow hover:bg-blue-700"
                      style={{
                        left: toStyleDim(
                          track.computedXMm + track.computedWidthMm + layout.gapMm / 2,
                        ),
                      }}
                    >
                      ⋮
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}

      {/* 纸张本体 */}
      <div
        ref={sheetRef}
        onClick={() => !pureMode && onSelectItem?.(null)}
        onDragOver={(e) => {
          if (pureMode) return;
          if (e.dataTransfer.types.includes('application/x-piclayout-asset')) {
            e.preventDefault();
          }
        }}
        onDrop={(e) => {
          if (pureMode) return;
          const assetId = e.dataTransfer.getData('application/x-piclayout-asset');
          if (!assetId) return;
          e.preventDefault();
          onDropAssetOnCanvas?.(assetId);
        }}
        className={`relative overflow-hidden bg-white ${
          pureMode
            ? 'print-sheet-break shadow-none'
            : 'rounded-[2px] shadow-[0_12px_36px_rgba(15,23,42,0.16)] ring-1 ring-slate-300/80'
        }`}
        style={{
          width: toStyleDim(paperW),
          height: toStyleDim(paperH),
        }}
      >
        {/* 有效内容边界虚线（仅编辑模式显示，已自动避让页码/页眉） */}
        {!pureMode && (
          <div
            className="pointer-events-none absolute border border-dashed border-sky-300/80"
            style={{
              left: toStyleDim(bounds.xMm),
              top: toStyleDim(bounds.yMm),
              width: toStyleDim(bounds.widthMm),
              height: toStyleDim(bounds.heightMm),
            }}
          />
        )}

        {/* 打印机安全区提示角标（不穿过页码线） */}
        {!pureMode && paper.showSafeMarginGuide && paper.safeMarginMm > 0 && (
          <div
            className="pointer-events-none absolute border border-dotted border-amber-400/55"
            style={{
              left: toStyleDim(paper.safeMarginMm),
              top: toStyleDim(paper.safeMarginMm),
              width: toStyleDim(Math.max(10, paperW - paper.safeMarginMm * 2)),
              height: toStyleDim(Math.max(10, paperH - paper.safeMarginMm * 2)),
            }}
          />
        )}

        {/* 空状态或未填满槽位占位示意图 */}
        {showEmptyPlaceholders &&
          page.previewSlots
            .slice(page.items.length === 0 ? 0 : occupiedSlotCount)
            .map((slot) => {
              const isDropHighlight = swapDrag?.hoverEmptySlotIndex === slot.slotIndex;
              return (
                <div
                  key={`slot-${slot.slotIndex}`}
                  data-empty-slot-index={slot.slotIndex}
                  className={`absolute flex flex-col items-center justify-center rounded-sm border border-dashed transition ${
                    isDropHighlight
                      ? 'border-blue-600 bg-blue-50/90 text-blue-700 ring-2 ring-blue-500'
                      : 'border-slate-300 bg-slate-50/75 text-slate-400'
                  }`}
                  style={{
                    left: toStyleDim(slot.xMm),
                    top: toStyleDim(slot.yMm),
                    width: toStyleDim(slot.widthMm),
                    height: toStyleDim(slot.heightMm),
                  }}
                >
                  <span className="pointer-events-none text-[11px] font-semibold">
                    {isDropHighlight ? '松手移至此处' : `#${slot.slotIndex}`}
                  </span>
                  <span className="pointer-events-none text-[9px] tabular-nums">
                    {slot.widthMm}×{slot.heightMm}mm
                  </span>
                  {slot.rotationDeg === 90 && !isDropHighlight && (
                    <span className="pointer-events-none mt-0.5 rounded bg-amber-100 px-1 text-[8px] font-medium text-amber-700">
                      横放 90°
                    </span>
                  )}
                </div>
              );
            })}

        {/* 全局页眉（位于避让区内，不压内容） */}
        {layout.decorations.headerText.trim() && (
          <div
            className="pointer-events-none absolute inset-x-0 text-center font-medium text-slate-600"
            style={{
              top: toStyleDim(2.0),
              fontSize: toStyleDim(2.8),
              lineHeight: 1.2,
            }}
          >
            {layout.decorations.headerText.trim()}
          </div>
        )}

        {/* 已放置图片列表（严格按数组顺序渲染，不因选中态篡改 z-index，外框透明不遮底） */}
        {page.items.map((item, idx) => {
          const asset = assetsMap.get(item.assetId);
          const isSelected = !pureMode && selectedItemId === item.id;
          const isBeingDragged = swapDrag?.sourceItemId === item.id;
          const isSwapTarget = swapDrag?.hoverItemId === item.id;
          const dpi = !pureMode ? computeEffectivePrintDpi(asset, item) : null;
          const lowDpi = dpi !== null && dpi < 150;
          const caption = resolveCaption(
            item,
            asset,
            layout.decorations.captionField,
            globalItemOffset + idx + 1,
          );
          const fitted = asset ? computeFittedImageDimensions(asset, item) : null;
          const cssFilter = getPreviewCssFilter(item.adjustments);

          const markOuterReach = cropMetrics.offsetMm + cropMetrics.lengthMm;

          return (
            <div
              key={item.id}
              data-slot-item-id={item.id}
              onClick={(e) => {
                if (pureMode) return;
                e.stopPropagation();
                onSelectItem?.(item.id);
              }}
              onPointerDown={(e) => startSwapDrag(e, item)}
              onDragOver={(e) => {
                if (pureMode) return;
                if (e.dataTransfer.types.includes('application/x-piclayout-asset')) {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOverItemId(item.id);
                }
              }}
              onDragLeave={() => setDragOverItemId(null)}
              onDrop={(e) => {
                if (pureMode) return;
                const newAssetId = e.dataTransfer.getData('application/x-piclayout-asset');
                if (!newAssetId) return;
                e.preventDefault();
                e.stopPropagation();
                setDragOverItemId(null);
                onDropAssetOnItem?.(item.id, newAssetId);
              }}
              className={`group absolute select-none touch-none ${
                pureMode ? '' : layout.repeatSingleToFill ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
              } ${isBeingDragged ? 'opacity-35' : ''}`}
              style={{
                left: toStyleDim(item.xMm),
                top: toStyleDim(item.yMm),
                width: toStyleDim(item.widthMm),
                height: toStyleDim(item.heightMm),
              }}
            >
              {/* 透明裁切内容框（含圆角、边框、图片滤镜） */}
              <div
                className="relative h-full w-full overflow-hidden bg-transparent"
                style={{
                  borderRadius: toStyleDim(item.border.radiusMm),
                  border:
                    item.border.widthMm > 0
                      ? `${toStyleDim(item.border.widthMm)} ${item.border.style} ${
                          item.border.color
                        }`
                      : undefined,
                }}
              >
                {asset && fitted ? (
                  <div
                    className="pointer-events-none absolute left-1/2 top-1/2"
                    style={{
                      width: toStyleDim(fitted.preRotW),
                      height: toStyleDim(fitted.preRotH),
                      transform: `translate(-50%, -50%) rotate(${item.rotationDeg}deg) scaleX(${
                        item.flipX ? -1 : 1
                      }) scaleY(${item.flipY ? -1 : 1})`,
                      filter: cssFilter,
                    }}
                  >
                    <svg
                      viewBox={`${fitted.sx} ${fitted.sy} ${fitted.sw} ${fitted.sh}`}
                      preserveAspectRatio="none"
                      className="block h-full w-full"
                    >
                      <image
                        href={asset.previewUrl || asset.thumbnailUrl}
                        x={0}
                        y={0}
                        width={asset.naturalWidth}
                        height={asset.naturalHeight}
                      />
                    </svg>
                  </div>
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-slate-100 text-xs text-slate-400">
                    图片缺失
                  </div>
                )}
              </div>

              {/* 虚线分割网格 */}
              {layout.decorations.showCutGrid && (
                <div
                  className="pointer-events-none absolute inset-0 border border-dashed border-slate-400/90"
                  style={{ borderWidth: physicalMmUnits ? '0.2mm' : '1px' }}
                />
              )}

              {/* 自适应长度四角十字裁切准星线（绝不撞成块） */}
              {layout.decorations.showCropMarks && (
                <svg
                  className="pointer-events-none absolute overflow-visible"
                  style={{
                    left: toStyleDim(-markOuterReach),
                    top: toStyleDim(-markOuterReach),
                    width: toStyleDim(item.widthMm + markOuterReach * 2),
                    height: toStyleDim(item.heightMm + markOuterReach * 2),
                  }}
                  viewBox={`${-markOuterReach} ${-markOuterReach} ${
                    item.widthMm + markOuterReach * 2
                  } ${item.heightMm + markOuterReach * 2}`}
                >
                  <g stroke="#64748b" strokeWidth="0.22" fill="none">
                    <path
                      d={`M${-markOuterReach} 0 H${-cropMetrics.offsetMm} M0 ${-markOuterReach} V${-cropMetrics.offsetMm}`}
                    />
                    <path
                      d={`M${item.widthMm + cropMetrics.offsetMm} 0 H${
                        item.widthMm + markOuterReach
                      } M${item.widthMm} ${-markOuterReach} V${-cropMetrics.offsetMm}`}
                    />
                    <path
                      d={`M${-markOuterReach} ${item.heightMm} H${-cropMetrics.offsetMm} M0 ${
                        item.heightMm + cropMetrics.offsetMm
                      } V${item.heightMm + markOuterReach}`}
                    />
                    <path
                      d={`M${item.widthMm + cropMetrics.offsetMm} ${item.heightMm} H${
                        item.widthMm + markOuterReach
                      } M${item.widthMm} ${item.heightMm + cropMetrics.offsetMm} V${
                        item.heightMm + markOuterReach
                      }`}
                    />
                  </g>
                </svg>
              )}

              {/* 图注 */}
              {caption && (
                <div
                  className="pointer-events-none absolute inset-x-0 truncate text-center text-slate-700"
                  style={{
                    top: toStyleDim(item.heightMm + 0.6),
                    fontSize: toStyleDim(2.6),
                    lineHeight: 1.2,
                  }}
                >
                  {caption}
                </div>
              )}

              {/* 编辑态低 DPI 模糊预警徽章 */}
              {!pureMode && lowDpi && (
                <div
                  title={`当前有效打印分辨率约 ${dpi} DPI，低于 150 DPI 建议缩小尺寸或更换高清原图`}
                  className="pointer-events-none absolute right-1 top-1 flex items-center gap-0.5 rounded bg-amber-500/90 px-1 py-0.5 text-[9px] font-semibold text-white shadow"
                >
                  <AlertTriangle className="h-2.5 w-2.5" />
                  <span>{dpi} DPI</span>
                </div>
              )}

              {/* 拖拽互换位置高亮提示 */}
              {!pureMode && isSwapTarget && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-blue-600/25 ring-2 ring-blue-600">
                  <span className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white shadow">
                    松手互换位置
                  </span>
                </div>
              )}

              {/* 从左侧素材池拖入替换高亮 */}
              {!pureMode && dragOverItemId === item.id && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-emerald-600/25 ring-2 ring-emerald-600">
                  <span className="rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white shadow">
                    松手替换此图
                  </span>
                </div>
              )}

              {/* 选中框 + 浮动快捷操作条（不提升图片本体层级，仅悬浮操作条置顶） */}
              {isSelected && (
                <>
                  <div className="pointer-events-none absolute inset-0 ring-2 ring-blue-600" />
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute left-1/2 z-40 flex -translate-x-1/2 items-center gap-0.5 rounded-lg bg-slate-900 px-1.5 py-1 text-white shadow-lg ${
                      item.yMm < 15 ? 'top-1.5' : '-top-9'
                    }`}
                  >
                    <button
                      type="button"
                      title="向右旋转 90°"
                      onClick={() => onRotateItem?.(item.id, 90)}
                      className="rounded p-1 hover:bg-white/15"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="水平翻转"
                      onClick={() => onFlipItem?.(item.id)}
                      className="rounded p-1 hover:bg-white/15"
                    >
                      <FlipHorizontal2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="局部裁剪"
                      onClick={() => onCropItem?.(item.id)}
                      className="rounded p-1 hover:bg-white/15"
                    >
                      <Crop className="h-3.5 w-3.5" />
                    </button>
                    {onOpenItemInspector && (
                      <button
                        type="button"
                        title="滤镜与边框参数"
                        onClick={onOpenItemInspector}
                        className="rounded p-1 text-sky-300 hover:bg-white/15"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      title="复制一份到本页"
                      onClick={() => onDuplicateItem?.(item.id)}
                      className="rounded p-1 hover:bg-white/15"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="从本页移除"
                      onClick={() => onRemoveItem?.(item.id)}
                      className="rounded p-1 text-rose-400 hover:bg-white/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}

        {/* 水印 */}
        {watermarkNodes}

        {/* 页码（位于底边距独立通道内，编辑态附微弱白底避免压到安全虚线） */}
        {layout.decorations.showPageNumbers && (
          <div
            className="pointer-events-none absolute inset-x-0 flex justify-center"
            style={{
              bottom: toStyleDim(2.0),
              fontSize: toStyleDim(2.6),
              lineHeight: 1.2,
            }}
          >
            <span
              className={`font-medium text-slate-500 ${
                !pureMode ? 'rounded bg-white/95 px-2' : ''
              }`}
            >
              第 {page.index + 1} 页 / 共 {totalPages} 页
            </span>
          </div>
        )}
      </div>

      {/* 跟随指针的拖拽换位幽灵缩略图 */}
      {swapDrag && swapDrag.thumbUrl && (
        <div
          className="pointer-events-none fixed z-50 h-16 w-16 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-lg border-2 border-blue-600 bg-white shadow-2xl"
          style={{ left: swapDrag.clientX, top: swapDrag.clientY }}
        >
          <img src={swapDrag.thumbUrl} alt="" className="h-full w-full object-cover" />
        </div>
      )}
    </div>
  );
};
