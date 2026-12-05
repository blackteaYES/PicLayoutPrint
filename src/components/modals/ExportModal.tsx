import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  Eye,
  FileImage,
  FileText,
  Loader2,
  Printer,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import {
  bundleImagesToZip,
  type ExportedPageImage,
  exportPagesAsImages,
  exportPagesAsPdf,
  triggerBrowserPrint,
  triggerDownload,
} from '../../services/exportService';
import { useAppStore } from '../../store/useAppStore';
import { getOrientedPaperDimensions, mmToExportPx } from '../../utils/units';

export const ExportModal: React.FC = () => {
  const exportModalOpen = useAppStore((s) => s.exportModalOpen);
  const setExportModalOpen = useAppStore((s) => s.setExportModalOpen);
  const setPreviewOpen = useAppStore((s) => s.setPreviewOpen);
  const pages = useAppStore((s) => s.pages);
  const paper = useAppStore((s) => s.paper);
  const layout = useAppStore((s) => s.layout);
  const assets = useAppStore((s) => s.assets);
  const selectedPageIndex = useAppStore((s) => s.selectedPageIndex);
  const showToast = useAppStore((s) => s.showToast);

  const [tab, setTab] = useState<'image' | 'pdf' | 'print'>('image');
  const [scope, setScope] = useState<'all' | 'current'>('all');
  const [imgFormat, setImgFormat] = useState<'png' | 'jpeg'>('png');
  const [imgDpi, setImgDpi] = useState<150 | 200 | 300>(300);
  const [jpgQuality, setJpgQuality] = useState(92);
  const [pdfDpi, setPdfDpi] = useState<150 | 300>(300);

  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [generatedImages, setGeneratedImages] = useState<ExportedPageImage[]>([]);
  const [generatedPdf, setGeneratedPdf] = useState<{
    blob: Blob;
    objectUrl: string;
    fileName: string;
  } | null>(null);

  const cleanupResults = () => {
    generatedImages.forEach((img) => URL.revokeObjectURL(img.objectUrl));
    if (generatedPdf) URL.revokeObjectURL(generatedPdf.objectUrl);
  };

  useEffect(() => {
    if (!exportModalOpen) {
      cleanupResults();
      setGeneratedImages([]);
      setGeneratedPdf(null);
      setIsExporting(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportModalOpen]);

  const targetIndices = useMemo(
    () =>
      scope === 'current'
        ? [Math.max(0, Math.min(pages.length - 1, selectedPageIndex))]
        : pages.map((_, idx) => idx),
    [scope, pages, selectedPageIndex],
  );

  const { widthMm: paperW, heightMm: paperH } = getOrientedPaperDimensions(paper);
  const activeDpi = tab === 'image' ? imgDpi : pdfDpi;
  const estPxW = mmToExportPx(paperW, activeDpi);
  const estPxH = mmToExportPx(paperH, activeDpi);

  const isWeChat =
    typeof navigator !== 'undefined' && /MicroMessenger/i.test(navigator.userAgent);

  const canWebShareFiles =
    typeof navigator !== 'undefined' &&
    typeof (navigator as Navigator & { canShare?: (data: ShareData) => boolean }).canShare === 'function';

  if (!exportModalOpen) return null;

  const handleExportImages = async () => {
    cleanupResults();
    setGeneratedImages([]);
    setGeneratedPdf(null);
    setIsExporting(true);
    setProgress({ done: 0, total: targetIndices.length });

    try {
      const results = await exportPagesAsImages(
        pages,
        paper,
        layout,
        assets,
        {
          pageIndices: targetIndices,
          format: imgFormat,
          dpi: imgDpi,
          jpegQuality: jpgQuality / 100,
        },
        (done, total) => setProgress({ done, total }),
      );
      setGeneratedImages(results);
      if (results.length === 1) {
        triggerDownload(results[0].blob, results[0].fileName);
        showToast(`已生成高清图片 (${results[0].widthPx}×${results[0].heightPx}px)`);
      } else {
        showToast(`已生成 ${results.length} 张高清图片，可单张保存或打包下载 ZIP`);
      }
    } catch (err) {
      showToast(`导出失败：${err instanceof Error ? err.message : '未知错误'}`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadZip = async () => {
    if (generatedImages.length === 0) return;
    setIsExporting(true);
    try {
      const zipBlob = await bundleImagesToZip(generatedImages);
      triggerDownload(zipBlob, `PicLayout_${paper.presetId}_${generatedImages.length}页图片.zip`);
      showToast('ZIP 压缩包已开始下载');
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareImages = async (subset: ExportedPageImage[]) => {
    try {
      const files = subset.map(
        (img) =>
          new File([img.blob], img.fileName, {
            type: img.blob.type || 'image/png',
          }),
      );
      if (navigator.canShare && navigator.canShare({ files })) {
        await navigator.share({
          files,
          title: 'PicLayoutPrint 排版图片',
        });
      } else {
        subset.forEach((img) => triggerDownload(img.blob, img.fileName));
      }
    } catch {
      // 用户取消系统分享
    }
  };

  const handleExportPdf = async () => {
    cleanupResults();
    setGeneratedImages([]);
    setGeneratedPdf(null);
    setIsExporting(true);
    setProgress({ done: 0, total: targetIndices.length });

    try {
      const res = await exportPagesAsPdf(
        pages,
        paper,
        layout,
        assets,
        {
          pageIndices: targetIndices,
          dpi: pdfDpi,
        },
        (done, total) => setProgress({ done, total }),
      );
      setGeneratedPdf(res);
      triggerDownload(res.blob, res.fileName);
      showToast('多页矢量 PDF 已生成并开始下载');
    } catch (err) {
      showToast(`PDF 生成失败：${err instanceof Error ? err.message : '未知错误'}`);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        {/* 标题栏 */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">导出成品与打印中心</h2>
            <p className="text-[11px] text-slate-500">
              当前纸张：{paper.presetId} ({paperW}×{paperH}mm) · 共 {pages.length} 页
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setExportModalOpen(false);
                setPreviewOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Eye className="h-3.5 w-3.5" />
              预览内容
            </button>
            <button
              type="button"
              onClick={() => setExportModalOpen(false)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 输出方式切换 Tabs */}
        <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 p-1.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('image')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
              tab === 'image'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileImage className="h-4 w-4" />
            导出高清图片
          </button>
          <button
            type="button"
            onClick={() => setTab('pdf')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
              tab === 'pdf'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="h-4 w-4" />
            导出矢量 PDF
          </button>
          <button
            type="button"
            onClick={() => setTab('print')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
              tab === 'print'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Printer className="h-4 w-4" />
            直接打印
          </button>
        </div>

        {/* 主体配置区 */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          {/* 页面范围选择（图片与 PDF 共有） */}
          {tab !== 'print' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <span className="font-semibold text-slate-700">导出页面范围</span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${
                    scope === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  全部页面 ({pages.length} 页)
                </button>
                <button
                  type="button"
                  onClick={() => setScope('current')}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${
                    scope === 'current'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  仅当前页 (第 {selectedPageIndex + 1} 页)
                </button>
              </div>
            </div>
          )}

          {/* TAB 1: 导出高清图片 */}
          {tab === 'image' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-3">
                  <span className="mb-2 block font-semibold text-slate-700">图片格式</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setImgFormat('png')}
                      className={`rounded-lg border py-2 text-center font-medium ${
                        imgFormat === 'png'
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      PNG (无损清晰)
                    </button>
                    <button
                      type="button"
                      onClick={() => setImgFormat('jpeg')}
                      className={`rounded-lg border py-2 text-center font-medium ${
                        imgFormat === 'jpeg'
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      JPG (体积小)
                    </button>
                  </div>
                  {imgFormat === 'jpeg' && (
                    <div className="mt-2.5">
                      <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                        <span>JPG 压缩质量</span>
                        <span>{jpgQuality}%</span>
                      </div>
                      <input
                        type="range"
                        min={75}
                        max={100}
                        value={jpgQuality}
                        onChange={(e) => setJpgQuality(Number(e.target.value))}
                        className="w-full accent-emerald-600"
                      />
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 p-3">
                  <span className="mb-2 block font-semibold text-slate-700">
                    输出分辨率 (DPI)
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([150, 200, 300] as const).map((dpiVal) => (
                      <button
                        key={dpiVal}
                        type="button"
                        onClick={() => setImgDpi(dpiVal)}
                        className={`rounded-lg border py-2 text-center font-medium ${
                          imgDpi === dpiVal
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {dpiVal} DPI
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-slate-500 tabular-nums">
                    单页像素尺寸：{estPxW} × {estPxH} px
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isExporting}
                onClick={handleExportImages}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-50"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    正在高清合成 ({progress.done} / {progress.total})...
                  </>
                ) : (
                  <>
                    <FileImage className="h-4 w-4" />
                    生成高清排版图片 ({targetIndices.length} 页)
                  </>
                )}
              </button>

              {/* 生成结果画廊（支持单张预览、打包 ZIP、手机长按保存到相册） */}
              {generatedImages.length > 0 && (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      已生成 {generatedImages.length} 张成图
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canWebShareFiles && (
                        <button
                          type="button"
                          onClick={() => handleShareImages(generatedImages)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          系统分享/存相册
                        </button>
                      )}
                      {generatedImages.length > 1 && (
                        <button
                          type="button"
                          onClick={handleDownloadZip}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                        >
                          <Archive className="h-3.5 w-3.5" />
                          打包下载 ZIP
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] text-slate-600">
                    <Smartphone className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>
                      手机端提示：可直接<strong>长按下方成图保存到相册</strong>，或点击保存按钮。
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {generatedImages.map((img) => (
                      <div
                        key={img.fileName}
                        className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xs"
                      >
                        <div className="aspect-[210/297] w-full bg-slate-100 p-1">
                          <img
                            src={img.objectUrl}
                            alt={img.fileName}
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-1 border-t border-slate-100 px-2 py-1.5">
                          <span className="truncate text-[10px] font-medium text-slate-700">
                            第 {img.pageIndex + 1} 页
                          </span>
                          <button
                            type="button"
                            onClick={() => triggerDownload(img.blob, img.fileName)}
                            className="inline-flex items-center gap-0.5 rounded bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-slate-700"
                          >
                            <Download className="h-2.5 w-2.5" />
                            保存
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: 导出矢量 PDF */}
          {tab === 'pdf' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 p-3">
                <span className="mb-2 block font-semibold text-slate-700">
                  PDF 内嵌图片清晰度
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPdfDpi(300)}
                    className={`rounded-lg border p-2.5 text-left ${
                      pdfDpi === 300
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    <p className="font-semibold">300 DPI（打印超清推荐）</p>
                    <p className="mt-0.5 text-[10px] opacity-80">
                      裁切线、边框、文字真矢量，适合打印店与精密证件照
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPdfDpi(150)}
                    className={`rounded-lg border p-2.5 text-left ${
                      pdfDpi === 150
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    <p className="font-semibold">150 DPI（轻量快传）</p>
                    <p className="mt-0.5 text-[10px] opacity-80">
                      体积更小，适合微信快速发送预览与常规文档打印
                    </p>
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={isExporting}
                onClick={handleExportPdf}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow hover:bg-blue-700 disabled:opacity-50"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    正在组装 PDF ({progress.done} / {progress.total})...
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    生成并下载多页 PDF ({targetIndices.length} 页)
                  </>
                )}
              </button>

              {generatedPdf && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3">
                  <div className="flex items-center gap-2 text-blue-900">
                    <CheckCircle2 className="h-4 w-4 text-blue-600" />
                    <span className="font-medium">{generatedPdf.fileName}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={generatedPdf.objectUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-blue-300 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                    >
                      新窗口查看 PDF
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(generatedPdf.blob, generatedPdf.fileName)
                      }
                      className="rounded-lg bg-blue-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                    >
                      再次下载
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: 浏览器直接打印 */}
          {tab === 'print' && (
            <div className="space-y-4">
              {isWeChat && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
                  检测到微信内置浏览器：部分手机微信屏蔽直接打印弹窗，建议点击上方
                  <strong>【导出高清图片】</strong>长按存相册，或点右上角“在默认浏览器中打开”。
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="mb-2 font-semibold text-slate-800">
                  系统打印弹窗 3 步核对（确保 1:1 精确尺寸）：
                </p>
                <ol className="list-decimal space-y-1.5 pl-4 text-slate-600">
                  <li>
                    确认打印机纸张尺寸与当前设置一致（当前为 <strong>{paper.presetId}</strong>）。
                  </li>
                  <li>
                    在“更多设置”中将 <strong>缩放</strong> 设为 <strong>100% / 默认</strong>，关闭浏览器自带的“页眉和页脚”。
                  </li>
                  <li>勾选“背景图形”，确保边框及淡色元素完整印出。</li>
                </ol>
              </div>

              <button
                type="button"
                onClick={() => {
                  setExportModalOpen(false);
                  window.setTimeout(() => triggerBrowserPrint(paper), 120);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-bold text-white shadow hover:bg-slate-800"
              >
                <Printer className="h-4 w-4" />
                立即调用打印机打印 ({pages.length} 页)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
