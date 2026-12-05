import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns3,
  Copy,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  Image as ImageIcon,
  Lock,
  Plus,
  RefreshCcw,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { PAPER_PRESETS, PHOTO_SIZE_PRESETS } from '../../constants/presets';
import { useAppStore } from '../../store/useAppStore';
import type {
  ColumnWidthMode,
  ImageFilterMode,
  LayoutMode,
  LengthUnit,
  PaperPresetId,
} from '../../types/layout';
import {
  computeEffectivePrintDpi,
  fromMm,
  roundMm,
  toMm,
} from '../../utils/units';

interface InspectorPanelProps {
  forcedSection?: 'all' | 'paper' | 'layout';
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  forcedSection = 'all',
}) => {
  const [unit, setUnit] = useState<LengthUnit>('mm');
  const [showAdvancedPaper, setShowAdvancedPaper] = useState(false);
  const [showMoreDecor, setShowMoreDecor] = useState(false);

  const paper = useAppStore((s) => s.paper);
  const layout = useAppStore((s) => s.layout);
  const assets = useAppStore((s) => s.assets);
  const pages = useAppStore((s) => s.pages);
  const packingCandidates = useAppStore((s) => s.packingCandidates);
  const activePackingPlan = useAppStore((s) => s.activePackingPlan);
  const columnCalc = useAppStore((s) => s.columnCalc);
  const selectedPageIndex = useAppStore((s) => s.selectedPageIndex);
  const selectedItemId = useAppStore((s) => s.selectedItemId);

  const updatePaper = useAppStore((s) => s.updatePaper);
  const selectPaperPreset = useAppStore((s) => s.selectPaperPreset);
  const updateLayout = useAppStore((s) => s.updateLayout);
  const setLayoutMode = useAppStore((s) => s.setLayoutMode);
  const selectPhotoSizePreset = useAppStore((s) => s.selectPhotoSizePreset);
  const addColumnTrack = useAppStore((s) => s.addColumnTrack);
  const updateColumnTrack = useAppStore((s) => s.updateColumnTrack);
  const removeColumnTrack = useAppStore((s) => s.removeColumnTrack);
  const normalizeColumnsToFit = useAppStore((s) => s.normalizeColumnsToFit);
  const autoPaginateAllAssets = useAppStore((s) => s.autoPaginateAllAssets);

  const setSelectedItemId = useAppStore((s) => s.setSelectedItemId);
  const updatePlacedItemEdit = useAppStore((s) => s.updatePlacedItemEdit);
  const rotatePlacedItem = useAppStore((s) => s.rotatePlacedItem);
  const flipPlacedItem = useAppStore((s) => s.flipPlacedItem);
  const duplicateItemOnPage = useAppStore((s) => s.duplicateItemOnPage);
  const removeItemFromPage = useAppStore((s) => s.removeItemFromPage);
  const setCropTarget = useAppStore((s) => s.setCropTarget);
  const showToast = useAppStore((s) => s.showToast);

  const currentPage = pages[selectedPageIndex];
  const selectedItem = useMemo(
    () => currentPage?.items.find((i) => i.id === selectedItemId) ?? null,
    [currentPage, selectedItemId],
  );
  const selectedAsset = useMemo(
    () =>
      selectedItem
        ? assets.find((a) => a.id === selectedItem.assetId)
        : undefined,
    [assets, selectedItem],
  );

  const selectedDpi = useMemo(
    () =>
      selectedItem
        ? computeEffectivePrintDpi(selectedAsset, selectedItem)
        : null,
    [selectedAsset, selectedItem],
  );

  const updateMargin = (side: 'top' | 'right' | 'bottom' | 'left', val: number) => {
    const clean = Math.max(0, Math.min(60, Number.isFinite(val) ? val : 0));
    if (paper.marginsMm.locked) {
      updatePaper({
        marginsMm: {
          top: clean,
          right: clean,
          bottom: clean,
          left: clean,
          locked: true,
        },
      });
    } else {
      updatePaper({
        marginsMm: {
          ...paper.marginsMm,
          [side]: clean,
        },
      });
    }
  };

  // 画布上点击选中了单张图片 -> 直接显示紧凑上下文精修面板
  if (selectedItem) {
    return (
      <div className="flex h-full flex-col bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2">
          <button
            type="button"
            onClick={() => setSelectedItemId(null)}
            className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回排版设置
          </button>
          <span className="text-xs font-semibold text-blue-700">单图精修</span>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-3 text-xs">
          {/* 文件信息与 DPI 体检 */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            <p className="truncate font-semibold text-slate-800">
              {selectedAsset?.name ?? '图片实例'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              原始像素：{selectedAsset?.naturalWidth} × {selectedAsset?.naturalHeight} px ·{' '}
              当前格尺寸：{selectedItem.widthMm} × {selectedItem.heightMm} mm
            </p>
            {selectedDpi !== null && (
              <div
                className={`mt-1.5 inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                  selectedDpi >= 150
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                    : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                }`}
              >
                {selectedDpi >= 150 ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5" />
                )}
                <span>
                  有效打印精度：{selectedDpi} DPI（
                  {selectedDpi >= 260
                    ? '极清晰'
                    : selectedDpi >= 150
                      ? '满足打印'
                      : '偏模糊，建议调少格数或换高清图'}
                  ）
                </span>
              </div>
            )}
          </div>

          {/* 快捷几何变换 */}
          <div>
            <p className="mb-1.5 font-semibold text-slate-700">旋转、翻转与局部裁剪</p>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => rotatePlacedItem(selectedPageIndex, selectedItem.id, -90)}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 py-1.5 text-[11px] font-medium hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                左旋90°
              </button>
              <button
                type="button"
                onClick={() => rotatePlacedItem(selectedPageIndex, selectedItem.id, 90)}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 py-1.5 text-[11px] font-medium hover:bg-slate-50"
              >
                <RotateCw className="h-3.5 w-3.5" />
                右旋90°
              </button>
              <button
                type="button"
                onClick={() =>
                  setCropTarget({ pageIndex: selectedPageIndex, itemId: selectedItem.id })
                }
                className="inline-flex items-center justify-center gap-1 rounded-md border border-blue-200 bg-blue-50 py-1.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
              >
                <Crop className="h-3.5 w-3.5" />
                局部裁剪
              </button>
              <button
                type="button"
                onClick={() => flipPlacedItem(selectedPageIndex, selectedItem.id, 'x')}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 py-1.5 text-[11px] font-medium hover:bg-slate-50"
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                水平镜像
              </button>
              <button
                type="button"
                onClick={() => flipPlacedItem(selectedPageIndex, selectedItem.id, 'y')}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 py-1.5 text-[11px] font-medium hover:bg-slate-50"
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
                垂直镜像
              </button>
              <button
                type="button"
                onClick={() => duplicateItemOnPage(selectedPageIndex, selectedItem.id)}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 py-1.5 text-[11px] font-medium hover:bg-slate-50"
              >
                <Copy className="h-3.5 w-3.5" />
                复制到本页
              </button>
            </div>
          </div>

          {/* 填充方式 */}
          <div>
            <p className="mb-1.5 font-semibold text-slate-700">当前格填充方式</p>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'contain', label: '完整保留' },
                  { id: 'cover', label: '铺满裁剪' },
                  { id: 'stretch', label: '拉伸填满' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    updatePlacedItemEdit(selectedPageIndex, selectedItem.id, (it) => ({
                      ...it,
                      fitMode: m.id,
                    }))
                  }
                  className={`rounded border py-1.5 text-[11px] ${
                    selectedItem.fitMode === m.id
                      ? 'border-blue-600 bg-blue-50 font-medium text-blue-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* 打印省墨滤镜 */}
          <div>
            <p className="mb-1.5 font-semibold text-slate-700">打印省墨与画质滤镜</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'none', label: '原图彩印' },
                  { id: 'doc-enhance', label: '文档去底灰增强' },
                  { id: 'grayscale', label: '黑白灰度省墨' },
                  { id: 'invert', label: '深色反白打印' },
                ] as Array<{ id: ImageFilterMode; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() =>
                    updatePlacedItemEdit(selectedPageIndex, selectedItem.id, (it) => ({
                      ...it,
                      adjustments: { ...it.adjustments, filter: f.id },
                    }))
                  }
                  className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition ${
                    selectedItem.adjustments.filter === f.id
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="mt-2.5 space-y-2 rounded-lg border border-slate-200 p-2.5">
              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-600">
                  <span>亮度</span>
                  <span className="tabular-nums">{selectedItem.adjustments.brightness}%</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={145}
                  value={selectedItem.adjustments.brightness}
                  onChange={(e) =>
                    updatePlacedItemEdit(selectedPageIndex, selectedItem.id, (it) => ({
                      ...it,
                      adjustments: {
                        ...it.adjustments,
                        brightness: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full accent-blue-600"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-600">
                  <span>对比度</span>
                  <span className="tabular-nums">{selectedItem.adjustments.contrast}%</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={180}
                  value={selectedItem.adjustments.contrast}
                  onChange={(e) =>
                    updatePlacedItemEdit(selectedPageIndex, selectedItem.id, (it) => ({
                      ...it,
                      adjustments: {
                        ...it.adjustments,
                        contrast: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full accent-blue-600"
                />
              </div>
            </div>
          </div>

          {/* 边框与圆角 */}
          <div>
            <p className="mb-1.5 font-semibold text-slate-700">图片边框与圆角</p>
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[10px] text-slate-500">线宽(mm)</span>
                <input
                  type="number"
                  min={0}
                  max={5}
                  step={0.2}
                  value={selectedItem.border.widthMm}
                  onChange={(e) =>
                    updatePlacedItemEdit(selectedPageIndex, selectedItem.id, (it) => ({
                      ...it,
                      border: {
                        ...it.border,
                        widthMm: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1 text-xs"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-slate-500">圆角(mm)</span>
                <input
                  type="number"
                  min={0}
                  max={25}
                  step={0.5}
                  value={selectedItem.border.radiusMm}
                  onChange={(e) =>
                    updatePlacedItemEdit(selectedPageIndex, selectedItem.id, (it) => ({
                      ...it,
                      border: {
                        ...it.border,
                        radiusMm: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1 text-xs"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-slate-500">颜色</span>
                <input
                  type="color"
                  value={selectedItem.border.color}
                  onChange={(e) =>
                    updatePlacedItemEdit(selectedPageIndex, selectedItem.id, (it) => ({
                      ...it,
                      border: { ...it.border, color: e.target.value },
                    }))
                  }
                  className="mt-0.5 h-7 w-full cursor-pointer rounded border border-slate-200 p-0.5"
                />
              </label>
            </div>
          </div>

          <button
            type="button"
            onClick={() => removeItemFromPage(selectedPageIndex, selectedItem.id)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            从当前页面移除该图
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex-1 space-y-4 overflow-y-auto p-3 text-xs">
        {/* ================= 1. 纸张与边距（平铺紧凑区） ================= */}
        {forcedSection !== 'layout' && (
          <section className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">1. 纸张与边距</span>
              <button
                type="button"
                onClick={() => setShowAdvancedPaper(!showAdvancedPaper)}
                className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 hover:text-slate-800"
              >
                {showAdvancedPaper ? '收起详情' : '自定义尺寸/四边距'}
                {showAdvancedPaper ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <select
                value={paper.presetId}
                onChange={(e) => selectPaperPreset(e.target.value as PaperPresetId)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-800"
              >
                {PAPER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-200 bg-white">
                <button
                  type="button"
                  onClick={() => updatePaper({ orientation: 'portrait' })}
                  className={`py-1 text-[11px] font-medium ${
                    paper.orientation === 'portrait'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  竖版
                </button>
                <button
                  type="button"
                  onClick={() => updatePaper({ orientation: 'landscape' })}
                  className={`py-1 text-[11px] font-medium ${
                    paper.orientation === 'landscape'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  横版
                </button>
              </div>

              <label className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1">
                <span className="shrink-0 text-[10px] text-slate-500">边距</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={paper.marginsMm.top}
                  onChange={(e) => updateMargin('top', Number(e.target.value))}
                  className="w-full text-xs font-medium tabular-nums focus:outline-none"
                />
                <span className="text-[10px] text-slate-400">mm</span>
              </label>
            </div>

            {(showAdvancedPaper || paper.presetId === 'custom') && (
              <div className="space-y-2.5 border-t border-slate-200/80 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-600">纸张物理宽高</span>
                  <div className="inline-flex rounded border border-slate-200 bg-white p-0.5 text-[10px]">
                    {(['mm', 'cm', 'inch'] as LengthUnit[]).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setUnit(u)}
                        className={`rounded px-1.5 py-0.5 font-medium ${
                          unit === u ? 'bg-blue-50 text-blue-600' : 'text-slate-500'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[10px] text-slate-500">短边 ({unit})</span>
                    <input
                      type="number"
                      step={unit === 'mm' ? 1 : 0.1}
                      value={fromMm(paper.widthMm, unit)}
                      onChange={(e) => {
                        const mm = Math.max(30, roundMm(toMm(Number(e.target.value), unit)));
                        updatePaper({ presetId: 'custom', widthMm: mm });
                      }}
                      className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-500">长边 ({unit})</span>
                    <input
                      type="number"
                      step={unit === 'mm' ? 1 : 0.1}
                      value={fromMm(paper.heightMm, unit)}
                      onChange={(e) => {
                        const mm = Math.max(30, roundMm(toMm(Number(e.target.value), unit)));
                        updatePaper({ presetId: 'custom', heightMm: mm });
                      }}
                      className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs tabular-nums"
                    />
                  </label>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[10px] text-slate-500">四边独立调节 (mm)</span>
                    <button
                      type="button"
                      onClick={() =>
                        updatePaper({
                          marginsMm: {
                            ...paper.marginsMm,
                            locked: !paper.marginsMm.locked,
                          },
                        })
                      }
                      className="inline-flex items-center gap-1 text-[10px] text-slate-600"
                    >
                      {paper.marginsMm.locked ? (
                        <>
                          <Lock className="h-3 w-3 text-blue-600" /> 已联动
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3 w-3" /> 独立
                        </>
                      )}
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { key: 'top', label: '上' },
                        { key: 'bottom', label: '下' },
                        { key: 'left', label: '左' },
                        { key: 'right', label: '右' },
                      ] as const
                    ).map((m) => (
                      <label key={m.key} className="block">
                        <span className="text-[10px] text-slate-400">{m.label}</span>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          value={paper.marginsMm[m.key]}
                          onChange={(e) => updateMargin(m.key, Number(e.target.value))}
                          className="w-full rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs tabular-nums"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={paper.showSafeMarginGuide}
                    onChange={(e) =>
                      updatePaper({ showSafeMarginGuide: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  <span>显示打印机 4mm 安全边虚线</span>
                </label>
              </div>
            )}
          </section>
        )}

        {/* ================= 2. 怎么排（只保留 3 种清晰互斥排版） ================= */}
        {forcedSection !== 'paper' && (
          <>
            <section data-tour="step-layout" className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">2. 版面怎么排</span>
                <span className="text-[10px] text-slate-400">画布拖图可直接互换</span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'grid', label: '网格拼版', icon: Grid2x2 },
                    { id: 'photo-size', label: '几寸照片', icon: ImageIcon },
                    { id: 'custom-columns', label: '自定义列宽', icon: Columns3 },
                  ] as Array<{
                    id: LayoutMode;
                    label: string;
                    icon: React.ComponentType<{ className?: string }>;
                  }>
                ).map((mode) => {
                  const Icon = mode.icon;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setLayoutMode(mode.id)}
                      className={`flex items-center justify-center gap-1 rounded-lg border px-1.5 py-2 text-[11px] font-semibold transition ${
                        layout.mode === mode.id
                          ? 'border-blue-600 bg-blue-50 text-blue-700 shadow-2xs'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{mode.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* 模式 A：均分网格 */}
              {layout.mode === 'grid' && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-2.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      [1, 2],
                      [2, 2],
                      [2, 3],
                      [3, 3],
                      [3, 4],
                      [4, 4],
                    ].map(([r, c]) => (
                      <button
                        key={`${r}x${c}`}
                        type="button"
                        onClick={() => updateLayout({ gridRows: r, gridCols: c })}
                        className={`rounded-md border py-1.5 text-[11px] font-medium ${
                          layout.gridRows === r && layout.gridCols === c
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {c}列×{r}行
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <label className="block">
                      <span className="text-[10px] text-slate-500">列数</span>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={layout.gridCols}
                        onChange={(e) =>
                          updateLayout({
                            gridCols: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                          })
                        }
                        className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1 text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">行数</span>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={layout.gridRows}
                        onChange={(e) =>
                          updateLayout({
                            gridRows: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                          })
                        }
                        className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1 text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">间距(mm)</span>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        step={0.5}
                        value={layout.gapMm}
                        onChange={(e) =>
                          updateLayout({ gapMm: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1 text-xs"
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-slate-600">图片适配格子</span>
                    <div className="inline-flex rounded border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                      <button
                        type="button"
                        onClick={() => updateLayout({ fitMode: 'contain' })}
                        className={`rounded px-2 py-0.5 ${
                          layout.fitMode === 'contain'
                            ? 'bg-white font-medium text-blue-600 shadow-2xs'
                            : 'text-slate-600'
                        }`}
                      >
                        完整显示
                      </button>
                      <button
                        type="button"
                        onClick={() => updateLayout({ fitMode: 'cover' })}
                        className={`rounded px-2 py-0.5 ${
                          layout.fitMode === 'cover'
                            ? 'bg-white font-medium text-blue-600 shadow-2xs'
                            : 'text-slate-600'
                        }`}
                      >
                        铺满裁剪
                      </button>
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-700">
                    <span>自动旋转图片横竖方向匹配格子</span>
                    <input
                      type="checkbox"
                      checked={layout.autoRotateToFit}
                      onChange={(e) =>
                        updateLayout({ autoRotateToFit: e.target.checked })
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-700">
                    <span>单张图片重复铺满当前页</span>
                    <input
                      type="checkbox"
                      checked={layout.repeatSingleToFill}
                      onChange={(e) =>
                        updateLayout({ repeatSingleToFill: e.target.checked })
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                  </label>
                </div>
              )}

              {/* 模式 B：几寸照片排布 */}
              {layout.mode === 'photo-size' && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-700">
                      选照片寸数
                    </span>
                    <div className="inline-flex rounded border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                      {(['mm', 'cm', 'inch'] as LengthUnit[]).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => setUnit(u)}
                          className={`rounded px-1.5 py-0.5 ${
                            unit === u ? 'bg-white text-blue-600 shadow-2xs' : 'text-slate-500'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {PHOTO_SIZE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.description}
                        onClick={() => selectPhotoSizePreset(preset.id)}
                        className={`rounded-md border px-1.5 py-1.5 text-[11px] font-medium transition ${
                          layout.photoPresetId === preset.id
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <label className="block">
                      <span className="text-[10px] text-slate-500">宽 ({unit})</span>
                      <input
                        type="number"
                        step={unit === 'mm' ? 1 : 0.1}
                        value={fromMm(layout.photoWidthMm, unit)}
                        onChange={(e) => {
                          const mm = Math.max(8, roundMm(toMm(Number(e.target.value), unit)));
                          updateLayout({ photoPresetId: 'custom', photoWidthMm: mm });
                        }}
                        className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1 text-xs tabular-nums"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">高 ({unit})</span>
                      <input
                        type="number"
                        step={unit === 'mm' ? 1 : 0.1}
                        value={fromMm(layout.photoHeightMm, unit)}
                        onChange={(e) => {
                          const mm = Math.max(8, roundMm(toMm(Number(e.target.value), unit)));
                          updateLayout({ photoPresetId: 'custom', photoHeightMm: mm });
                        }}
                        className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1 text-xs tabular-nums"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">间距(mm)</span>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        step={0.5}
                        value={layout.gapMm}
                        onChange={(e) =>
                          updateLayout({ gapMm: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1 text-xs tabular-nums"
                      />
                    </label>
                  </div>

                  <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-2">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="flex items-center gap-1 text-[11px] font-semibold text-blue-900">
                        <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                        纸张排布方案测算
                      </span>
                      <button
                        type="button"
                        onClick={() => updateLayout({ packingStrategy: 'auto-best' })}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          layout.packingStrategy === 'auto-best'
                            ? 'bg-blue-600 text-white'
                            : 'bg-white text-blue-700 ring-1 ring-blue-200'
                        }`}
                      >
                        自动优选
                      </button>
                    </div>
                    <div className="space-y-1">
                      {packingCandidates.map((cand) => {
                        const isActive = activePackingPlan?.strategy === cand.strategy;
                        return (
                          <button
                            key={cand.strategy}
                            type="button"
                            onClick={() =>
                              updateLayout({
                                packingStrategy: cand.strategy as
                                  | 'portrait'
                                  | 'landscape'
                                  | 'hybrid',
                              })
                            }
                            className={`flex w-full items-center justify-between rounded-md border px-2 py-1.5 text-left transition ${
                              isActive
                                ? 'border-blue-600 bg-white ring-1 ring-blue-600'
                                : 'border-slate-200/80 bg-white/70 hover:bg-white'
                            }`}
                          >
                            <div>
                              <p className="text-[11px] font-semibold text-slate-800">
                                {cand.label}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {cand.description}
                              </p>
                            </div>
                            <div className="text-right">
                              <span className="block text-xs font-bold text-blue-700 tabular-nums">
                                {cand.maxItemsPerPage} 张/页
                              </span>
                              <span className="text-[10px] text-slate-400 tabular-nums">
                                利用率 {cand.utilizationPercent}%
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-700">
                    <span>单张图片重复铺满整页（证件照专用）</span>
                    <input
                      type="checkbox"
                      checked={layout.repeatSingleToFill}
                      onChange={(e) =>
                        updateLayout({ repeatSingleToFill: e.target.checked })
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                  </label>
                </div>
              )}

              {/* 模式 C：自定义各列尺寸 */}
              {layout.mode === 'custom-columns' && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-2.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateLayout({ columnFillStrategy: 'column-flow' })}
                      className={`rounded-md border px-2 py-1.5 text-[11px] font-medium ${
                        layout.columnFillStrategy === 'column-flow'
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      列瀑布流（原比例）
                    </button>
                    <button
                      type="button"
                      onClick={() => updateLayout({ columnFillStrategy: 'fixed-row-grid' })}
                      className={`rounded-md border px-2 py-1.5 text-[11px] font-medium ${
                        layout.columnFillStrategy === 'fixed-row-grid'
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      定高格子矩阵
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="text-[10px] text-slate-500">列/行间距 (mm)</span>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        step={0.5}
                        value={layout.gapMm}
                        onChange={(e) =>
                          updateLayout({ gapMm: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1 text-xs tabular-nums"
                      />
                    </label>
                    {layout.columnFillStrategy === 'fixed-row-grid' ? (
                      <label className="block">
                        <span className="text-[10px] text-slate-500">每行高度 (mm)</span>
                        <input
                          type="number"
                          min={12}
                          max={250}
                          step={1}
                          value={layout.columnRowHeightMm}
                          onChange={(e) =>
                            updateLayout({
                              columnRowHeightMm: Math.max(12, Number(e.target.value) || 60),
                            })
                          }
                          className="mt-0.5 w-full rounded border border-slate-200 px-2 py-1 text-xs tabular-nums"
                        />
                      </label>
                    ) : (
                      <div className="flex flex-col justify-end pb-1">
                        <span className="text-[11px] font-medium text-blue-700">
                          预计可放约 {columnCalc?.estimatedCapacityPerPage ?? 0} 张/页
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700">
                      各列尺寸定义（可拖画布蓝条）
                    </span>
                    <button
                      type="button"
                      onClick={addColumnTrack}
                      className="inline-flex shrink-0 whitespace-nowrap items-center gap-0.5 rounded bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
                    >
                      <Plus className="h-3 w-3" />
                      加一列
                    </button>
                  </div>

                  <div className="space-y-2">
                    {layout.columns.map((col, idx) => {
                      const computed = columnCalc?.tracks[idx];
                      return (
                        <div
                          key={col.id}
                          className="rounded-lg border border-slate-200 bg-slate-50/50 p-2"
                        >
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <input
                              type="text"
                              value={col.label}
                              onChange={(e) =>
                                updateColumnTrack(col.id, { label: e.target.value })
                              }
                              className="w-28 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs font-semibold text-slate-800 hover:border-slate-200 focus:border-blue-500 focus:bg-white focus:outline-none"
                            />
                            <div className="flex items-center gap-1.5">
                              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200 tabular-nums">
                                实算: {computed?.computedWidthMm ?? 0} mm
                              </span>
                              {layout.columns.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeColumnTrack(col.id)}
                                  className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              value={col.mode}
                              onChange={(e) => {
                                const nextMode = e.target.value as ColumnWidthMode;
                                const fallbackVal =
                                  nextMode === 'fixed-mm'
                                    ? computed?.computedWidthMm ?? 60
                                    : nextMode === 'percent'
                                      ? 50
                                      : 1;
                                updateColumnTrack(col.id, {
                                  mode: nextMode,
                                  value: fallbackVal,
                                });
                              }}
                              className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px]"
                            >
                              <option value="fixed-mm">固定宽度 (mm)</option>
                              <option value="flex-fr">弹性份数 (fr)</option>
                              <option value="percent">百分比 (%)</option>
                            </select>

                            <input
                              type="number"
                              step={col.mode === 'flex-fr' ? 0.5 : 1}
                              min={col.mode === 'flex-fr' ? 0.5 : 5}
                              value={col.value}
                              onChange={(e) =>
                                updateColumnTrack(col.id, {
                                  value: Math.max(0.5, Number(e.target.value) || 1),
                                })
                              }
                              className="rounded border border-slate-200 bg-white px-2 py-1 text-xs tabular-nums"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {columnCalc && (
                    <div
                      className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] ${
                        columnCalc.overflowMm > 0
                          ? 'border-rose-300 bg-rose-50 text-rose-800'
                          : 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                      }`}
                    >
                      {columnCalc.overflowMm > 0 ? (
                        <>
                          <span>超出 {columnCalc.overflowMm} mm</span>
                          <button
                            type="button"
                            onClick={normalizeColumnsToFit}
                            className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-rose-700"
                          >
                            一键缩回版面
                          </button>
                        </>
                      ) : (
                        <span>
                          列总宽 {columnCalc.totalColumnsWidthMm} / {columnCalc.printableWidthMm}{' '}
                          mm（余 {columnCalc.remainingMm} mm）
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* ================= 3. 辅助线与页眉页码（平铺直达） ================= */}
            <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">3. 裁切线与页码标注</span>
                <button
                  type="button"
                  onClick={() => setShowMoreDecor(!showMoreDecor)}
                  className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 hover:text-slate-800"
                >
                  {showMoreDecor ? '收起' : '图注/页眉/水印'}
                  {showMoreDecor ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </button>
              </div>

              <div className="flex flex-wrap gap-3 pt-0.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={layout.decorations.showCropMarks}
                    onChange={(e) =>
                      updateLayout({
                        decorations: {
                          ...layout.decorations,
                          showCropMarks: e.target.checked,
                        },
                      })
                    }
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>裁切准星线</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={layout.decorations.showCutGrid}
                    onChange={(e) =>
                      updateLayout({
                        decorations: {
                          ...layout.decorations,
                          showCutGrid: e.target.checked,
                        },
                      })
                    }
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>虚线边框</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={layout.decorations.showPageNumbers}
                    onChange={(e) =>
                      updateLayout({
                        decorations: {
                          ...layout.decorations,
                          showPageNumbers: e.target.checked,
                        },
                      })
                    }
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>页码</span>
                </label>
              </div>

              {showMoreDecor && (
                <div className="space-y-2 border-t border-slate-200/80 pt-2">
                  <label className="block">
                    <span className="text-[10px] text-slate-500">图片下方自动图注</span>
                    <select
                      value={layout.decorations.captionField}
                      onChange={(e) =>
                        updateLayout({
                          decorations: {
                            ...layout.decorations,
                            captionField: e.target
                              .value as typeof layout.decorations.captionField,
                          },
                        })
                      }
                      className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                    >
                      <option value="none">不显示图注</option>
                      <option value="name">显示文件名</option>
                      <option value="index">显示序号 (#1, #2...)</option>
                      <option value="date">显示日期</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[10px] text-slate-500">页眉标题</span>
                    <input
                      type="text"
                      placeholder="例如：2026 年 12 月报销单据"
                      value={layout.decorations.headerText}
                      onChange={(e) =>
                        updateLayout({
                          decorations: {
                            ...layout.decorations,
                            headerText: e.target.value,
                          },
                        })
                      }
                      className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[10px] text-slate-500">斜向文字水印</span>
                    <input
                      type="text"
                      placeholder="例如：内部存档"
                      value={layout.decorations.watermarkText}
                      onChange={(e) =>
                        updateLayout({
                          decorations: {
                            ...layout.decorations,
                            watermarkText: e.target.value,
                          },
                        })
                      }
                      className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                    />
                  </label>
                </div>
              )}
            </section>

            {/* ================= 4. 显式全局重新分页入口 ================= */}
            {assets.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    autoPaginateAllAssets();
                    showToast('已按当前排版容量将全部素材重新分页（可撤销）');
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCcw className="h-3.5 w-3.5 text-blue-600" />
                  全部素材重新自动分页
                </button>
                <p className="mt-1 text-center text-[10px] text-slate-400">
                  日常切换上方选项只会重排各页现有图片，不会删掉新建的空白页
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
