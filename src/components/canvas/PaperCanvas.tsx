import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Maximize2,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { getOrientedPaperDimensions, mmToScreenPx, roundMm } from '../../utils/units';
import { PageSheet } from './PageSheet';

interface PaperCanvasProps {
  onLoadSamples: () => void;
  onOpenFilePicker: () => void;
}

export const PaperCanvas: React.FC<PaperCanvasProps> = ({
  onLoadSamples,
  onOpenFilePicker,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const touchPinchRef = useRef<{ dist: number; startZoom: number } | null>(null);
  const [autoFitEnabled, setAutoFitEnabled] = useState(true);

  const deviceProfile = useAppStore((s) => s.deviceProfile);
  const paper = useAppStore((s) => s.paper);
  const layout = useAppStore((s) => s.layout);
  const assets = useAppStore((s) => s.assets);
  const pages = useAppStore((s) => s.pages);
  const activePackingPlan = useAppStore((s) => s.activePackingPlan);
  const columnCalc = useAppStore((s) => s.columnCalc);
  const selectedPageIndex = useAppStore((s) => s.selectedPageIndex);
  const selectedItemId = useAppStore((s) => s.selectedItemId);
  const zoom = useAppStore((s) => s.zoom);

  const setZoom = useAppStore((s) => s.setZoom);
  const setSelectedPageIndex = useAppStore((s) => s.setSelectedPageIndex);
  const setSelectedItemId = useAppStore((s) => s.setSelectedItemId);
  const swapItemsOnPage = useAppStore((s) => s.swapItemsOnPage);
  const moveItemToSlotOrder = useAppStore((s) => s.moveItemToSlotOrder);
  const rotatePlacedItem = useAppStore((s) => s.rotatePlacedItem);
  const flipPlacedItem = useAppStore((s) => s.flipPlacedItem);
  const duplicateItemOnPage = useAppStore((s) => s.duplicateItemOnPage);
  const removeItemFromPage = useAppStore((s) => s.removeItemFromPage);
  const replaceItemAsset = useAppStore((s) => s.replaceItemAsset);
  const addAssetToPage = useAppStore((s) => s.addAssetToPage);
  const splitPageOverflowToNext = useAppStore((s) => s.splitPageOverflowToNext);
  const setCropTarget = useAppStore((s) => s.setCropTarget);
  const updateColumnTrack = useAppStore((s) => s.updateColumnTrack);
  const setMobileTab = useAppStore((s) => s.setMobileTab);
  const setTabletDrawer = useAppStore((s) => s.setTabletDrawer);
  const showToast = useAppStore((s) => s.showToast);

  const assetsMap = useMemo(
    () => new Map(assets.map((a) => [a.id, a])),
    [assets],
  );

  const { widthMm: paperW, heightMm: paperH } = getOrientedPaperDimensions(paper);

  const fitCanvasToContainer = () => {
    const el = containerRef.current;
    if (!el) return;
    const padX = deviceProfile === 'mobile' ? 28 : 72;
    const padY = deviceProfile === 'mobile' ? 96 : 120;
    const availW = Math.max(180, el.clientWidth - padX);
    const availH = Math.max(200, el.clientHeight - padY);
    const rawW = mmToScreenPx(paperW, 1);
    const rawH = mmToScreenPx(paperH, 1);
    const best = Math.min(availW / rawW, availH / rawH, 1.35);
    setZoom(Math.max(0.28, Math.round(best * 100) / 100));
  };

  useEffect(() => {
    if (!autoFitEnabled) return;
    fitCanvasToContainer();
    const ro = new ResizeObserver(() => {
      if (autoFitEnabled) fitCanvasToContainer();
    });
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paperW, paperH, deviceProfile, autoFitEnabled]);

  const activePage = pages[selectedPageIndex] ?? pages[0];

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchPinchRef.current = {
        dist: Math.hypot(dx, dy),
        startZoom: zoom,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && touchPinchRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / Math.max(1, touchPinchRef.current.dist);
      setAutoFitEnabled(false);
      setZoom(touchPinchRef.current.startZoom * ratio);
    }
  };

  const handleTouchEnd = () => {
    touchPinchRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setAutoFitEnabled(false);
      setZoom(zoom + (e.deltaY < 0 ? 0.08 : -0.08));
    }
  };

  const handleResizeColumnDivider = (
    leftColId: string,
    rightColId: string,
    deltaMm: number,
  ) => {
    if (!columnCalc) return;
    const leftTrack = columnCalc.tracks.find((t) => t.id === leftColId);
    const rightTrack = columnCalc.tracks.find((t) => t.id === rightColId);
    if (!leftTrack || !rightTrack) return;

    const newLeftW = roundMm(Math.max(12, leftTrack.computedWidthMm + deltaMm));
    const newRightW = roundMm(Math.max(12, rightTrack.computedWidthMm - deltaMm));
    if (newLeftW === leftTrack.computedWidthMm && newRightW === rightTrack.computedWidthMm) {
      return;
    }

    updateColumnTrack(leftColId, { mode: 'fixed-mm', value: newLeftW });
    if (rightTrack.mode === 'fixed-mm') {
      updateColumnTrack(rightColId, { mode: 'fixed-mm', value: newRightW });
    }
  };

  return (
    <div
      ref={containerRef}
      data-tour="step-canvas"
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="workspace-grid-bg relative flex flex-1 flex-col overflow-hidden select-none"
    >
      {/* 顶部实时版面容量测算条 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/70 bg-white/90 px-3 py-1.5 text-xs text-slate-700 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
            {paper.presetId === 'custom' ? '自定义纸' : paper.presetId}{' '}
            {paper.orientation === 'portrait' ? '纵向' : '横向'} ({paperW}×{paperH}mm)
          </span>
          {activePackingPlan && (
            <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 ring-1 ring-blue-200">
              {activePackingPlan.label} · {activePackingPlan.description}
              {layout.mode === 'photo-size' &&
                ` · 利用率 ${activePackingPlan.utilizationPercent}%`}
            </span>
          )}
          {activePage && activePage.items.length >= 2 && !layout.repeatSingleToFill && (
            <span className="hidden text-[11px] text-slate-500 xl:inline">
              可直接拖动画布上的图片互换位置
            </span>
          )}
        </div>

        {/* 缩放控制 */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="缩小画布"
            onClick={() => {
              setAutoFitEnabled(false);
              setZoom(zoom - 0.1);
            }}
            className="rounded p-1 text-slate-600 hover:bg-slate-200/70"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-11 text-center font-mono text-[11px] font-medium tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            title="放大画布"
            onClick={() => {
              setAutoFitEnabled(false);
              setZoom(zoom + 0.1);
            }}
            className="rounded p-1 text-slate-600 hover:bg-slate-200/70"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="适应窗口大小"
            onClick={() => {
              setAutoFitEnabled(true);
              fitCanvasToContainer();
            }}
            className={`ml-0.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${
              autoFitEnabled
                ? 'bg-blue-100 text-blue-700'
                : 'text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            <Maximize2 className="h-3 w-3" />
            <span className="hidden sm:inline">适应</span>
          </button>
        </div>
      </div>

      {/* 单页超出容量提示（绝不擅自删除图片，提供一键顺延） */}
      {activePage && activePage.overflowCount > 0 && (
        <div className="mx-3 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow-xs">
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              当前第 {selectedPageIndex + 1} 页有 <strong>{activePage.overflowCount}</strong> 张图片超出当前格子容量（已妥善保留未删除）。
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              splitPageOverflowToNext(selectedPageIndex);
              showToast('已将超出图片顺延拆出到下一页');
            }}
            className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
          >
            溢出图自动分页
          </button>
        </div>
      )}

      {/* 空白页提示：可直接拖图或点左侧插入 */}
      {assets.length > 0 && activePage && activePage.entries.length === 0 && (
        <div className="mx-3 mt-2 flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white/95 px-3 py-2 text-xs text-slate-700 shadow-xs">
          <span>
            当前为第 {selectedPageIndex + 1} 页（空白页）：可从左侧素材列表点击 <strong>「+ 放入当前页」</strong> 或直接把图片拖进此纸张。
          </span>
        </div>
      )}

      {/* 空素材提示浮条 */}
      {assets.length === 0 && (
        <div className="mx-3 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/95 px-3 py-2 text-xs text-blue-900 shadow-xs">
          <span>
            当前未导入图片：下方虚线框已实时预览 <strong>{paper.presetId}</strong> 上「
            {activePackingPlan?.maxItemsPerPage ?? 0} 张」的放置位置与尺寸。
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenFilePicker}
              className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              选择图片/目录
            </button>
            <button
              type="button"
              onClick={onLoadSamples}
              className="inline-flex items-center gap-1 rounded-md border border-blue-300 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100/60"
            >
              <Sparkles className="h-3.5 w-3.5" />
              载入演示图片
            </button>
          </div>
        </div>
      )}

      {/* 画布滚动区 */}
      <div className="flex flex-1 items-start justify-center overflow-auto p-4 sm:p-8">
        <div className="flex flex-col items-center">
          {/* PC 顶部物理标尺 */}
          {deviceProfile === 'desktop' && (
            <div
              className="relative mb-1.5 h-4 border-b border-slate-400/70 text-[9px] text-slate-500"
              style={{ width: `${mmToScreenPx(paperW, zoom)}px` }}
            >
              {Array.from({ length: Math.floor(paperW / 20) + 1 }, (_, i) => i * 20).map(
                (mmVal) => (
                  <div
                    key={mmVal}
                    className="absolute bottom-0 flex flex-col items-center"
                    style={{
                      left: `${mmToScreenPx(mmVal, zoom)}px`,
                      transform: 'translateX(-50%)',
                    }}
                  >
                    <span className="leading-none tabular-nums">{mmVal}</span>
                    <span className="mt-0.5 h-1.5 w-px bg-slate-500" />
                  </div>
                ),
              )}
            </div>
          )}

          {activePage && (
            <PageSheet
              page={activePage}
              totalPages={pages.length}
              paper={paper}
              layout={layout}
              assetsMap={assetsMap}
              zoom={zoom}
              selectedItemId={selectedItemId}
              columnCalc={columnCalc}
              onSelectItem={setSelectedItemId}
              onSwapItems={(idA, idB) => {
                swapItemsOnPage(selectedPageIndex, idA, idB);
                showToast('已互换两张图片位置（可点顶栏撤销）');
              }}
              onMoveItemToSlot={(id, slotIdx) => {
                moveItemToSlotOrder(selectedPageIndex, id, slotIdx);
                showToast('已移动图片顺序');
              }}
              onRotateItem={(itemId, deg) =>
                rotatePlacedItem(selectedPageIndex, itemId, deg)
              }
              onFlipItem={(itemId) => flipPlacedItem(selectedPageIndex, itemId, 'x')}
              onCropItem={(itemId) =>
                setCropTarget({ pageIndex: selectedPageIndex, itemId })
              }
              onDuplicateItem={(itemId) =>
                duplicateItemOnPage(selectedPageIndex, itemId)
              }
              onRemoveItem={(itemId) => removeItemFromPage(selectedPageIndex, itemId)}
              onDropAssetOnItem={(itemId, assetId) =>
                replaceItemAsset(selectedPageIndex, itemId, assetId)
              }
              onDropAssetOnCanvas={(assetId) =>
                addAssetToPage(selectedPageIndex, assetId)
              }
              onResizeColumnDivider={handleResizeColumnDivider}
              onOpenItemInspector={() => {
                if (deviceProfile === 'mobile') setMobileTab('layout');
                else if (deviceProfile === 'tablet') setTabletDrawer('inspector');
              }}
            />
          )}
        </div>
      </div>

      {/* 底部翻页条 */}
      <div className="flex items-center justify-center gap-3 border-t border-slate-300/70 bg-white/90 px-3 py-1.5 text-xs text-slate-700 backdrop-blur">
        <button
          type="button"
          disabled={selectedPageIndex <= 0}
          onClick={() => setSelectedPageIndex(selectedPageIndex - 1)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="font-medium tabular-nums">
          第 {selectedPageIndex + 1} / {pages.length} 页
        </span>
        <button
          type="button"
          disabled={selectedPageIndex >= pages.length - 1}
          onClick={() => setSelectedPageIndex(selectedPageIndex + 1)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
