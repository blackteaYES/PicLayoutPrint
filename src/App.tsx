import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bookmark,
  Columns3,
  Download,
  Eye,
  FileImage,
  FolderOpen,
  HelpCircle,
  Images,
  LayoutGrid,
  Menu,
  Printer,
  Redo2,
  SlidersHorizontal,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { PageSheet } from './components/canvas/PageSheet';
import { PaperCanvas } from './components/canvas/PaperCanvas';
import { CropModal } from './components/modals/CropModal';
import { TemplateModal } from './components/modals/TemplateModal';
import { OnboardingSystem } from './components/onboarding/OnboardingSystem';
import { AssetsPanel } from './components/panels/AssetsPanel';
import { InspectorPanel } from './components/panels/InspectorPanel';
import {
  createSampleAssets,
  isSupportedImageFile,
  pickDirectoryWithFsApi,
  readFilesFromDataTransfer,
  readFilesFromInput,
  rescanDirectoryHandle,
  supportsDirectoryPicker,
} from './services/fileIngestion';
import { processImageFile } from './services/imageProcessing';
import { useAppStore } from './store/useAppStore';

// 预览与导出弹窗依赖 pdf-lib / jszip（合计约 500 KB），首次打开时再按需加载
const PrintPreviewModal = lazy(() =>
  import('./components/modals/PrintPreviewModal').then((m) => ({ default: m.PrintPreviewModal })),
);
const ExportModal = lazy(() =>
  import('./components/modals/ExportModal').then((m) => ({ default: m.ExportModal })),
);

export function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dirInputRef = useRef<HTMLInputElement>(null);

  const [isDraggingOverWindow, setIsDraggingOverWindow] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [heavyModalsLoaded, setHeavyModalsLoaded] = useState(false);

  const deviceProfile = useAppStore((s) => s.deviceProfile);
  const paper = useAppStore((s) => s.paper);
  const layout = useAppStore((s) => s.layout);
  const assets = useAppStore((s) => s.assets);
  const pages = useAppStore((s) => s.pages);
  const includeSubfolders = useAppStore((s) => s.includeSubfolders);
  const directoryHandle = useAppStore((s) => s.directoryHandle);
  const historyPast = useAppStore((s) => s.historyPast);
  const historyFuture = useAppStore((s) => s.historyFuture);
  const selectedPageIndex = useAppStore((s) => s.selectedPageIndex);
  const selectedItemId = useAppStore((s) => s.selectedItemId);
  const mobileTab = useAppStore((s) => s.mobileTab);
  const tabletDrawer = useAppStore((s) => s.tabletDrawer);
  const toastMessage = useAppStore((s) => s.toastMessage);
  const previewOpen = useAppStore((s) => s.previewOpen);
  const exportModalOpen = useAppStore((s) => s.exportModalOpen);

  const setDeviceProfile = useAppStore((s) => s.setDeviceProfile);
  const addAssets = useAppStore((s) => s.addAssets);
  const setDirectoryHandle = useAppStore((s) => s.setDirectoryHandle);
  const setMobileTab = useAppStore((s) => s.setMobileTab);
  const setTabletDrawer = useAppStore((s) => s.setTabletDrawer);
  const setPreviewOpen = useAppStore((s) => s.setPreviewOpen);
  const setExportModalOpen = useAppStore((s) => s.setExportModalOpen);
  const startOnboarding = useAppStore((s) => s.startOnboarding);
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const removeItemFromPage = useAppStore((s) => s.removeItemFromPage);
  const showToast = useAppStore((s) => s.showToast);

  // 首次打开预览或导出中心后才挂载弹窗，避免首屏加载 PDF 相关依赖
  useEffect(() => {
    if (previewOpen || exportModalOpen) setHeavyModalsLoaded(true);
  }, [previewOpen, exportModalOpen]);

  const assetsMap = useMemo(
    () => new Map(assets.map((a) => [a.id, a])),
    [assets],
  );

  // 1. 监听窗口宽度识别三端形态（PC / iPad / Mobile）
  useEffect(() => {
    const syncViewport = () => {
      const w = window.innerWidth;
      if (w < 768) {
        setDeviceProfile('mobile');
      } else if (w < 1200) {
        setDeviceProfile('tablet');
      } else {
        setDeviceProfile('desktop');
      }
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, [setDeviceProfile]);

  // 2. 全局快捷键与剪贴板图片直贴
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isTyping) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedItemId) {
        e.preventDefault();
        removeItemFromPage(selectedPageIndex, selectedItemId);
      }
    };

    const handlePaste = async (e: ClipboardEvent) => {
      const imgFiles: File[] = [];
      // 1. 优先读取 clipboardData.files（兼容在文件管理器复制本地图片文件后 Ctrl+V）
      for (const file of Array.from(e.clipboardData?.files ?? [])) {
        if (isSupportedImageFile(file)) imgFiles.push(file);
      }
      // 2. 补充读取 clipboardData.items（截图/网页复制图）
      if (imgFiles.length === 0) {
        for (const item of Array.from(e.clipboardData?.items ?? [])) {
          if (item.type.startsWith('image/') || item.kind === 'file') {
            const f = item.getAsFile();
            if (f && isSupportedImageFile(f)) imgFiles.push(f);
          }
        }
      }
      if (imgFiles.length === 0) return;
      e.preventDefault();
      const processed = await Promise.all(
        imgFiles.map((file, i) =>
          processImageFile(
            file,
            file.name && file.name !== 'image.png'
              ? file.name
              : `剪贴板图片_${Date.now()}_${i + 1}.png`,
            '剪贴板',
            'clipboard',
          ),
        ),
      );
      addAssets(processed);
      showToast(`已从剪贴板导入 ${processed.length} 张图片`);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handlePaste);
    };
  }, [
    addAssets,
    redo,
    removeItemFromPage,
    selectedItemId,
    selectedPageIndex,
    showToast,
    undo,
  ]);

  // 选中单图时在移动端自动打开微调抽屉提示? 不强制弹出，但可以提供快速按钮
  const handlePickFiles = () => {
    fileInputRef.current?.click();
  };

  const handlePickDirectory = async () => {
    if (supportsDirectoryPicker()) {
      try {
        const res = await pickDirectoryWithFsApi(includeSubfolders);
        if (!res) return;
        setDirectoryHandle(res.handle ?? null);
        if (res.assets.length > 0) {
          addAssets(res.assets);
          showToast(
            `已从目录「${res.folderName}」导入 ${res.assets.length} 张图片` +
              (res.skippedCount > 0 ? `（跳过 ${res.skippedCount} 个非图片文件）` : ''),
          );
        } else {
          showToast(`目录「${res.folderName}」内未找到支持的图片文件`);
        }
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    dirInputRef.current?.click();
  };

  const handleRescanDirectory = async () => {
    if (!directoryHandle) return;
    try {
      const res = await rescanDirectoryHandle(directoryHandle, includeSubfolders);
      setDirectoryHandle(res.handle ?? directoryHandle);
      addAssets(res.assets, true);
      showToast(`已重新扫描目录「${res.folderName}」，共 ${res.assets.length} 张图片`);
    } catch {
      showToast('目录读取权限已失效，请重新选择目录');
    }
  };

  const handleLoadSamples = async () => {
    const samples = await createSampleAssets();
    addAssets(samples);
    showToast(`已加载 ${samples.length} 张内置演示图片，可尝试切换寸数与去灰滤镜`);
  };

  const handlePasteAction = async () => {
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      showToast('当前浏览器不支持按钮读取剪贴板，请直接按 Ctrl+V (Mac: Cmd+V) 粘贴');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          files.push(
            new File([blob], `剪贴板截图_${Date.now()}.png`, { type: imgType }),
          );
        }
      }
      if (files.length > 0) {
        const processed = await Promise.all(
          files.map((f) => processImageFile(f, f.name, '剪贴板', 'clipboard')),
        );
        addAssets(processed);
        showToast(`已成功贴入 ${processed.length} 张截图`);
      } else {
        showToast('剪贴板里没有截图（若复制了图片文件，请直接按 Ctrl+V 或拖入页面）');
      }
    } catch {
      showToast('未获得剪贴板读取权限，请直接按 Ctrl+V (Mac: Cmd+V) 粘贴图片');
    }
  };

  const handleWindowDrop = async (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-piclayout-asset')) {
      setIsDraggingOverWindow(false);
      return;
    }
    if (!e.dataTransfer.files?.length && !e.dataTransfer.items?.length) {
      setIsDraggingOverWindow(false);
      return;
    }
    e.preventDefault();
    setIsDraggingOverWindow(false);
    const res = await readFilesFromDataTransfer(e.dataTransfer, includeSubfolders);
    if (res.assets.length > 0) {
      addAssets(res.assets);
      showToast(
        `已拖入导入 ${res.assets.length} 张图片` +
          (res.skippedCount > 0 ? `（跳过 ${res.skippedCount} 个非图片文件）` : ''),
      );
    }
  };

  return (
    <>
      <div
        id="app-workspace"
        onDragEnter={(e) => {
          if (
            !e.dataTransfer.types.includes('application/x-piclayout-asset') &&
            e.dataTransfer.types.includes('Files')
          ) {
            setIsDraggingOverWindow(true);
          }
        }}
        onDragOver={(e) => {
          if (
            !e.dataTransfer.types.includes('application/x-piclayout-asset') &&
            e.dataTransfer.types.includes('Files')
          ) {
            e.preventDefault();
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setIsDraggingOverWindow(false);
        }}
        onDrop={handleWindowDrop}
        className="flex h-full flex-col overflow-hidden bg-slate-100"
      >
        {/* 隐藏的跨端文件/目录输入框 */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={async (e) => {
            if (!e.target.files?.length) return;
            const res = await readFilesFromInput(
              e.target.files,
              includeSubfolders,
              'file',
            );
            addAssets(res.assets);
            showToast(`已导入 ${res.assets.length} 张图片`);
            e.target.value = '';
          }}
        />
        <input
          ref={dirInputRef}
          type="file"
          multiple
          webkitdirectory=""
          className="hidden"
          onChange={async (e) => {
            if (!e.target.files?.length) return;
            const res = await readFilesFromInput(
              e.target.files,
              includeSubfolders,
              'directory',
            );
            addAssets(res.assets);
            showToast(
              `已从目录导入 ${res.assets.length} 张图片` +
                (res.skippedCount > 0 ? `（忽略 ${res.skippedCount} 个非图文件）` : ''),
            );
            e.target.value = '';
          }}
        />

        {/* ================= 顶部主工具栏 ================= */}
        <header className="z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-2.5 shadow-2xs sm:px-4">
          <div className="flex items-center gap-2">
            {deviceProfile === 'tablet' && (
              <button
                type="button"
                onClick={() =>
                  setTabletDrawer(tabletDrawer === 'assets' ? null : 'assets')
                }
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                title="打开素材与页面抽屉"
              >
                <Menu className="h-4 w-4" />
              </button>
            )}

            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs">
                <LayoutGrid className="h-4 w-4 text-sky-400" />
              </div>
              <div className="leading-tight">
                <h1 className="text-xs font-extrabold tracking-tight text-slate-900 sm:text-sm">
                  PicLayoutPrint
                </h1>
                <p className="hidden text-[10px] text-slate-400 lg:block">
                  本地零上传 · 寸数/列宽智能打印排版
                </p>
              </div>
            </div>

            {/* 桌面快捷导入 & 撤销重做 */}
            {deviceProfile !== 'mobile' && (
              <div className="ml-2 flex items-center gap-1.5 border-l border-slate-200 pl-3">
                <button
                  type="button"
                  onClick={handlePickFiles}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Upload className="h-3.5 w-3.5 text-blue-600" />
                  <span>导入图片</span>
                </button>
                <button
                  type="button"
                  onClick={handlePickDirectory}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-amber-600" />
                  <span>选择目录</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTemplateModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Bookmark className="h-3.5 w-3.5 text-purple-600" />
                  <span>模板</span>
                </button>

                <div className="ml-1 flex items-center gap-0.5 border-l border-slate-200 pl-2">
                  <button
                    type="button"
                    disabled={historyPast.length === 0}
                    onClick={undo}
                    title="撤销上一步 (Ctrl+Z)"
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-35"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline">撤销</span>
                  </button>
                  <button
                    type="button"
                    disabled={historyFuture.length === 0}
                    onClick={redo}
                    title="重做 (Ctrl+Y)"
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-35"
                  >
                    <Redo2 className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline">重做</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 右侧主操作区：预览 + 导出图片/PDF/打印 + 引导入口 */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {deviceProfile === 'mobile' && (
              <button
                type="button"
                disabled={historyPast.length === 0}
                onClick={undo}
                title="撤销上一步"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={startOnboarding}
              title="开启或重播新手引导教程"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <HelpCircle className="h-3.5 w-3.5 text-amber-500" />
              <span className="hidden md:inline">引导</span>
            </button>

            <button
              type="button"
              data-tour="step-preview"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Eye className="h-3.5 w-3.5 text-blue-600" />
              <span>预览</span>
            </button>

            <button
              type="button"
              data-tour="step-export"
              onClick={() => setExportModalOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white shadow-xs hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">导出图 / PDF / 打印</span>
              <span className="sm:hidden">导出</span>
            </button>

            {deviceProfile === 'tablet' && (
              <button
                type="button"
                onClick={() =>
                  setTabletDrawer(tabletDrawer === 'inspector' ? null : 'inspector')
                }
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                title="打开纸张与排版设置"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>

        {/* ================= 中部自适应主体区 ================= */}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {/* 桌面端左栏 */}
          {deviceProfile === 'desktop' && (
            <aside className="w-72 shrink-0 border-r border-slate-200 bg-white">
              <AssetsPanel
                onPickFiles={handlePickFiles}
                onPickDirectory={handlePickDirectory}
                onRescanDirectory={handleRescanDirectory}
                onLoadSamples={handleLoadSamples}
                onPastePrompt={handlePasteAction}
              />
            </aside>
          )}

          {/* 中央画布区 */}
          <PaperCanvas
            onLoadSamples={handleLoadSamples}
            onOpenFilePicker={handlePickFiles}
          />

          {/* 桌面端右栏 */}
          {deviceProfile === 'desktop' && (
            <aside className="w-80 shrink-0 border-l border-slate-200 bg-white">
              <InspectorPanel forcedSection="all" />
            </aside>
          )}

          {/* 平板端侧滑抽屉 (iPad) */}
          <AnimatePresence>
            {deviceProfile === 'tablet' && tabletDrawer && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setTabletDrawer(null)}
                  className="fixed inset-0 top-12 z-30 bg-slate-950/35 backdrop-blur-[1px]"
                />
                <motion.aside
                  initial={{ x: tabletDrawer === 'assets' ? -340 : 340 }}
                  animate={{ x: 0 }}
                  exit={{ x: tabletDrawer === 'assets' ? -340 : 340 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 32 }}
                  className={`fixed bottom-0 top-12 z-40 w-80 bg-white shadow-2xl ${
                    tabletDrawer === 'assets'
                      ? 'left-0 border-r border-slate-200'
                      : 'right-0 border-l border-slate-200'
                  }`}
                >
                  {tabletDrawer === 'assets' ? (
                    <AssetsPanel
                      onPickFiles={handlePickFiles}
                      onPickDirectory={handlePickDirectory}
                      onRescanDirectory={handleRescanDirectory}
                      onLoadSamples={handleLoadSamples}
                      onPastePrompt={handlePasteAction}
                    />
                  ) : (
                    <InspectorPanel forcedSection="all" />
                  )}
                </motion.aside>
              </>
            )}
          </AnimatePresence>
        </div>

        {/* ================= 手机移动端底部导航栏 & 半屏抽屉 ================= */}
        {deviceProfile === 'mobile' && (
          <>
            <AnimatePresence>
              {mobileTab && mobileTab !== 'export' && (
                <>
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setMobileTab(null)}
                    className="fixed inset-0 top-12 z-30 bg-slate-950/40"
                  />
                  <motion.div
                    initial={{ y: '100%' }}
                    animate={{ y: 0 }}
                    exit={{ y: '100%' }}
                    transition={{ type: 'spring', stiffness: 320, damping: 32 }}
                    className="fixed inset-x-0 bottom-14 z-40 flex h-[64vh] flex-col overflow-hidden rounded-t-2xl border-t border-slate-200 bg-white shadow-2xl"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
                      <span className="text-xs font-bold text-slate-800">
                        {mobileTab === 'assets'
                          ? '图片与目录管理'
                          : mobileTab === 'paper'
                            ? '纸张尺寸与边距'
                            : '寸数排布与列宽'}
                      </span>
                      <div className="flex items-center gap-2">
                        {mobileTab === 'layout' && (
                          <button
                            type="button"
                            onClick={() => setTemplateModalOpen(true)}
                            className="rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600"
                          >
                            模板
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setMobileTab(null)}
                          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="min-h-0 flex-1">
                      {mobileTab === 'assets' ? (
                        <AssetsPanel
                          onPickFiles={handlePickFiles}
                          onPickDirectory={handlePickDirectory}
                          onRescanDirectory={handleRescanDirectory}
                          onLoadSamples={handleLoadSamples}
                          onPastePrompt={handlePasteAction}
                        />
                      ) : mobileTab === 'paper' ? (
                        <InspectorPanel forcedSection="paper" />
                      ) : (
                        <InspectorPanel forcedSection="layout" />
                      )}
                    </div>
                  </motion.div>
                </>
              )}
            </AnimatePresence>

            <nav className="z-40 grid h-14 shrink-0 grid-cols-4 border-t border-slate-200 bg-white pb-safe text-[11px] font-medium">
              <button
                type="button"
                onClick={() =>
                  setMobileTab(mobileTab === 'assets' ? null : 'assets')
                }
                className={`flex flex-col items-center justify-center gap-0.5 ${
                  mobileTab === 'assets' ? 'text-blue-600' : 'text-slate-600'
                }`}
              >
                <Images className="h-4 w-4" />
                <span>图片({assets.length})</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setMobileTab(mobileTab === 'paper' ? null : 'paper')
                }
                className={`flex flex-col items-center justify-center gap-0.5 ${
                  mobileTab === 'paper' ? 'text-blue-600' : 'text-slate-600'
                }`}
              >
                <FileImage className="h-4 w-4" />
                <span>纸张({paper.presetId})</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setMobileTab(mobileTab === 'layout' ? null : 'layout')
                }
                className={`flex flex-col items-center justify-center gap-0.5 ${
                  mobileTab === 'layout' ? 'text-blue-600' : 'text-slate-600'
                }`}
              >
                <Columns3 className="h-4 w-4" />
                <span>排布设置</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileTab(null);
                  setExportModalOpen(true);
                }}
                className="flex flex-col items-center justify-center gap-0.5 font-semibold text-emerald-700"
              >
                <Printer className="h-4 w-4" />
                <span>导出/打印</span>
              </button>
            </nav>
          </>
        )}

        {/* 全屏拖拽文件/目录遮罩 */}
        {isDraggingOverWindow && (
          <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-blue-600/15 backdrop-blur-[2px]">
            <div className="rounded-2xl border-2 border-dashed border-blue-600 bg-white/95 px-8 py-6 text-center shadow-2xl">
              <FolderOpen className="mx-auto mb-2 h-10 w-10 text-blue-600" />
              <p className="text-base font-bold text-slate-900">
                松开鼠标即可导入图片或文件夹
              </p>
              <p className="mt-1 text-xs text-slate-500">
                自动过滤非图片文件并按自然名称排序
              </p>
            </div>
          </div>
        )}

        {/* Toast 全局轻提示 */}
        <AnimatePresence>
          {toastMessage && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="pointer-events-none fixed bottom-16 left-1/2 z-[70] -translate-x-1/2 rounded-full bg-slate-900/95 px-4 py-2 text-xs font-medium text-white shadow-xl"
            >
              {toastMessage}
            </motion.div>
          )}
        </AnimatePresence>

        {/* 功能弹窗 */}
        <CropModal />
        {heavyModalsLoaded && (
          <Suspense fallback={null}>
            <PrintPreviewModal />
            <ExportModal />
          </Suspense>
        )}
        <TemplateModal
          open={templateModalOpen}
          onClose={() => setTemplateModalOpen(false)}
        />
      </div>

      {/* 游戏化首次问询与交互引导系统 */}
      <OnboardingSystem onLoadSamples={handleLoadSamples} />

      {/* 浏览器原生 @media print 专用纯净打印根节点 */}
      <div id="print-portal-root">
        {pages.map((page) => (
          <PageSheet
            key={`print-${page.id}`}
            page={page}
            totalPages={pages.length}
            paper={paper}
            layout={layout}
            assetsMap={assetsMap}
            zoom={1}
            pureMode={true}
            physicalMmUnits={true}
          />
        ))}
      </div>
    </>
  );
}

export default App;
