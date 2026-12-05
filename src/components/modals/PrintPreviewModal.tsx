import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Expand,
  FileImage,
  Grid,
  Maximize,
  Minimize,
  Printer,
  Shrink,
  X,
} from 'lucide-react';
import { triggerBrowserPrint } from '../../services/exportService';
import { useAppStore } from '../../store/useAppStore';
import { getOrientedPaperDimensions, mmToScreenPx } from '../../utils/units';
import { PageSheet } from '../canvas/PageSheet';

export const PrintPreviewModal: React.FC = () => {
  const modalRef = useRef<HTMLDivElement>(null);

  const previewOpen = useAppStore((s) => s.previewOpen);
  const setPreviewOpen = useAppStore((s) => s.setPreviewOpen);
  const setExportModalOpen = useAppStore((s) => s.setExportModalOpen);
  const pages = useAppStore((s) => s.pages);
  const paper = useAppStore((s) => s.paper);
  const layout = useAppStore((s) => s.layout);
  const assets = useAppStore((s) => s.assets);
  const selectedPageIndex = useAppStore((s) => s.selectedPageIndex);
  const deviceProfile = useAppStore((s) => s.deviceProfile);

  const [viewMode, setViewMode] = useState<'single' | 'overview'>('single');
  const [previewPageIdx, setPreviewPageIdx] = useState(selectedPageIndex);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(() =>
    deviceProfile === 'mobile' ? 0.42 : 0.64,
  );

  useEffect(() => {
    if (previewOpen) {
      setPreviewPageIdx(selectedPageIndex);
    } else {
      setIsFullscreen(false);
    }
  }, [previewOpen, selectedPageIndex]);

  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (active) {
        const { widthMm: pw, heightMm: ph } = getOrientedPaperDimensions(paper);
        const availW = Math.max(240, window.innerWidth - 64);
        const availH = Math.max(240, window.innerHeight - 140);
        const best = Math.min(
          availW / mmToScreenPx(pw, 1),
          availH / mmToScreenPx(ph, 1),
          1.35,
        );
        setPreviewZoom(Math.max(0.4, Math.round(best * 100) / 100));
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [paper]);

  const toggleFullscreen = async () => {
    if (isFullscreen) {
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      setIsFullscreen(false);
      return;
    }

    try {
      if (modalRef.current && typeof modalRef.current.requestFullscreen === 'function') {
        await modalRef.current.requestFullscreen();
        if (document.fullscreenElement) {
          setIsFullscreen(true);
          fitToViewport();
          return;
        }
      }
    } catch {
      // 回退到应用内沉浸式全屏切换
    }
    setIsFullscreen(true);
    fitToViewport();
  };

  const fitToViewport = () => {
    const { widthMm: pw, heightMm: ph } = getOrientedPaperDimensions(paper);
    const availW = Math.max(200, window.innerWidth - 48);
    const availH = Math.max(220, window.innerHeight - 140);
    const best = Math.min(
      availW / mmToScreenPx(pw, 1),
      availH / mmToScreenPx(ph, 1),
      1.35,
    );
    setPreviewZoom(Math.max(0.32, Math.round(best * 100) / 100));
  };

  const assetsMap = useMemo(
    () => new Map(assets.map((a) => [a.id, a])),
    [assets],
  );

  if (!previewOpen) return null;

  const safeIdx = Math.max(0, Math.min(pages.length - 1, previewPageIdx));
  const currentPage = pages[safeIdx];
  const { widthMm: paperW, heightMm: paperH } = getOrientedPaperDimensions(paper);

  return (
    <div
      ref={modalRef}
      className={`fixed inset-0 z-50 flex flex-col text-white backdrop-blur-sm ${
        isFullscreen ? 'bg-slate-950' : 'bg-slate-900/95'
      }`}
    >
      {/* 顶栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/80 bg-slate-950/90 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-bold">预览内容</h2>
          <span className="hidden rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300 sm:inline">
            已隐藏编辑辅助线 · 真实呈现最终成品 ({paper.presetId} {paperW}×{paperH}mm)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* 单页 vs 多页总览 */}
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-800 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('single')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                viewMode === 'single'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Maximize className="h-3.5 w-3.5" />
              单页精览
            </button>
            <button
              type="button"
              onClick={() => setViewMode('overview')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                viewMode === 'overview'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Grid className="h-3.5 w-3.5" />
              多页总览 ({pages.length})
            </button>
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? '退出全屏' : '全屏显示预览内容'}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              isFullscreen
                ? 'border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {isFullscreen ? (
              <>
                <Minimize className="h-3.5 w-3.5" />
                <span>退出全屏</span>
              </>
            ) : (
              <>
                <Expand className="h-3.5 w-3.5" />
                <span>全屏显示</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={async () => {
              if (document.fullscreenElement) {
                await document.exitFullscreen().catch(() => {});
              }
              setPreviewOpen(false);
            }}
            className="ml-1 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* 内容区 */}
      <div className="flex-1 overflow-auto p-4 sm:p-8">
        {viewMode === 'single' && currentPage ? (
          <div className="flex min-h-full flex-col items-center justify-center gap-4">
            <div className="shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
              <PageSheet
                page={currentPage}
                totalPages={pages.length}
                paper={paper}
                layout={layout}
                assetsMap={assetsMap}
                zoom={previewZoom}
                pureMode={true}
              />
            </div>
          </div>
        ) : (
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {pages.map((p, idx) => {
              const thumbZoom = Math.min(0.38, 250 / mmToScreenPx(paperW, 1));
              return (
                <div
                  key={p.id}
                  onClick={() => {
                    setPreviewPageIdx(idx);
                    setViewMode('single');
                  }}
                  className="group flex cursor-pointer flex-col items-center overflow-hidden rounded-xl border border-slate-700/70 bg-slate-800/50 p-4 transition hover:border-blue-500 hover:bg-slate-800"
                >
                  <div className="pointer-events-none shadow-lg transition group-hover:scale-[1.01]">
                    <PageSheet
                      page={p}
                      totalPages={pages.length}
                      paper={paper}
                      layout={layout}
                      assetsMap={assetsMap}
                      zoom={thumbZoom}
                      pureMode={true}
                    />
                  </div>
                  <div className="mt-3 flex items-center gap-2 text-xs text-slate-300">
                    <span className="font-semibold text-white">第 {idx + 1} 页</span>
                    <span>·</span>
                    <span>{p.items.length} 张图片</span>
                    <span className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-200">
                      点击放大查看
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 底部操作栏：翻页 + 缩放 + 直接导出图片/PDF/打印 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-700/80 bg-slate-950/95 px-4 py-3 pb-safe">
        <div className="flex items-center gap-2 text-xs">
          {viewMode === 'single' && (
            <>
              <button
                type="button"
                disabled={safeIdx <= 0}
                onClick={() => setPreviewPageIdx(safeIdx - 1)}
                className="rounded-md border border-slate-700 bg-slate-800 p-1.5 hover:bg-slate-700 disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="tabular-nums">
                第 {safeIdx + 1} / {pages.length} 页
              </span>
              <button
                type="button"
                disabled={safeIdx >= pages.length - 1}
                onClick={() => setPreviewPageIdx(safeIdx + 1)}
                className="rounded-md border border-slate-700 bg-slate-800 p-1.5 hover:bg-slate-700 disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <input
                type="range"
                min={0.3}
                max={1.5}
                step={0.05}
                value={previewZoom}
                onChange={(e) => setPreviewZoom(Number(e.target.value))}
                className="ml-2 hidden w-24 accent-blue-500 sm:inline-block"
              />
              <button
                type="button"
                onClick={fitToViewport}
                className="hidden items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700 sm:inline-flex"
              >
                <Shrink className="h-3 w-3" />
                适应屏幕
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              if (document.fullscreenElement) {
                await document.exitFullscreen().catch(() => {});
              }
              setPreviewOpen(false);
              setExportModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <FileImage className="h-4 w-4" />
            导出高清图片 / ZIP
          </button>
          <button
            type="button"
            onClick={async () => {
              if (document.fullscreenElement) {
                await document.exitFullscreen().catch(() => {});
              }
              setPreviewOpen(false);
              setExportModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
          >
            <Download className="h-4 w-4" />
            导出多页 PDF
          </button>
          <button
            type="button"
            onClick={() => triggerBrowserPrint(paper)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700"
          >
            <Printer className="h-4 w-4" />
            直接打印
          </button>
        </div>
      </div>
    </div>
  );
};
