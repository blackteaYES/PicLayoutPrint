import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  FilePlus2,
  FolderOpen,
  GripVertical,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { supportsDirectoryPicker } from '../../services/fileIngestion';
import { useAppStore } from '../../store/useAppStore';
import type { SortField } from '../../types/layout';
import { formatBytes } from '../../utils/units';

interface AssetsPanelProps {
  onPickFiles: () => void;
  onPickDirectory: () => void;
  onRescanDirectory: () => void;
  onLoadSamples: () => void;
  onPastePrompt: () => void;
}

export const AssetsPanel: React.FC<AssetsPanelProps> = ({
  onPickFiles,
  onPickDirectory,
  onRescanDirectory,
  onLoadSamples,
  onPastePrompt,
}) => {
  const [subTab, setSubTab] = useState<'assets' | 'pages'>('assets');
  const [draggedAssetId, setDraggedAssetId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    assetId: string;
    after: boolean;
  } | null>(null);

  const assets = useAppStore((s) => s.assets);
  const pages = useAppStore((s) => s.pages);
  const layout = useAppStore((s) => s.layout);
  const directoryHandle = useAppStore((s) => s.directoryHandle);
  const includeSubfolders = useAppStore((s) => s.includeSubfolders);
  const sortField = useAppStore((s) => s.sortField);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const hideUsedAssets = useAppStore((s) => s.hideUsedAssets);
  const selectedFolderFilter = useAppStore((s) => s.selectedFolderFilter);
  const selectedPageIndex = useAppStore((s) => s.selectedPageIndex);

  const setIncludeSubfolders = useAppStore((s) => s.setIncludeSubfolders);
  const setSort = useAppStore((s) => s.setSort);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const setHideUsedAssets = useAppStore((s) => s.setHideUsedAssets);
  const setSelectedFolderFilter = useAppStore((s) => s.setSelectedFolderFilter);
  const reorderAssetById = useAppStore((s) => s.reorderAssetById);
  const removeAsset = useAppStore((s) => s.removeAsset);
  const clearAssets = useAppStore((s) => s.clearAssets);
  const promoteAssetToFirst = useAppStore((s) => s.promoteAssetToFirst);
  const addAssetToPage = useAppStore((s) => s.addAssetToPage);
  const setSelectedPageIndex = useAppStore((s) => s.setSelectedPageIndex);
  const addBlankPage = useAppStore((s) => s.addBlankPage);
  const removePage = useAppStore((s) => s.removePage);
  const movePage = useAppStore((s) => s.movePage);
  const showToast = useAppStore((s) => s.showToast);

  const usageCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of pages) {
      for (const item of p.items) {
        map.set(item.assetId, (map.get(item.assetId) ?? 0) + 1);
      }
    }
    return map;
  }, [pages]);

  const folderNames = useMemo(() => {
    const set = new Set<string>();
    for (const a of assets) set.add(a.folderName);
    return Array.from(set);
  }, [assets]);

  const filteredAssets = useMemo(() => {
    return assets.filter((a) => {
      if (selectedFolderFilter !== 'ALL' && a.folderName !== selectedFolderFilter) {
        return false;
      }
      if (hideUsedAssets && (usageCounts.get(a.id) ?? 0) > 0) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return a.relativePath.toLowerCase().includes(q);
      }
      return true;
    });
  }, [assets, selectedFolderFilter, hideUsedAssets, usageCounts, searchQuery]);

  const fsSupported = supportsDirectoryPicker();

  return (
    <div className="flex h-full flex-col bg-white">
      {/* 子页签切换：素材池 / 页面管理 */}
      <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50/80 p-1 text-xs font-medium">
        <button
          type="button"
          onClick={() => setSubTab('assets')}
          className={`rounded-md py-1.5 transition ${
            subTab === 'assets'
              ? 'bg-white text-blue-600 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          图片素材 ({assets.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('pages')}
          className={`rounded-md py-1.5 transition ${
            subTab === 'pages'
              ? 'bg-white text-blue-600 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          页面管理 ({pages.length}页)
        </button>
      </div>

      {subTab === 'assets' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* 导入按钮区 */}
          <div data-tour="step-import" className="space-y-2 border-b border-slate-200 p-3">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onPickFiles}
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-blue-700"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>选图片文件</span>
              </button>
              <button
                type="button"
                onClick={onPickDirectory}
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FolderOpen className="h-3.5 w-3.5 text-amber-600" />
                <span>选文件夹</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-slate-600">
              <label
                title="选择文件夹或拖入文件夹时，是否同时扫描其内部子文件夹"
                className="inline-flex cursor-pointer items-center gap-1.5"
              >
                <input
                  type="checkbox"
                  checked={includeSubfolders}
                  onChange={(e) => setIncludeSubfolders(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>含子目录</span>
              </label>

              <div className="flex items-center gap-1">
                {directoryHandle && fsSupported && (
                  <button
                    type="button"
                    onClick={onRescanDirectory}
                    title="重新扫描当前授权目录的新增图片"
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
                  >
                    <RefreshCw className="h-3 w-3" />
                    刷新目录
                  </button>
                )}
                <button
                  type="button"
                  onClick={onPastePrompt}
                  title="一键贴入剪贴板截图（本地图片文件请按 Ctrl+V 或直接拖入）"
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
                >
                  <ClipboardPaste className="h-3 w-3" />
                  贴截图
                </button>
              </div>
            </div>
          </div>

          {/* 排序与搜索过滤 */}
          {assets.length > 0 && (
            <div className="space-y-2 border-b border-slate-200 bg-slate-50/60 px-3 py-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索文件名或子目录..."
                  className="w-full rounded-md border border-slate-200 bg-white py-1 pl-7 pr-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <select
                  value={sortField}
                  onChange={(e) => setSort(e.target.value as SortField)}
                  className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-700"
                >
                  <option value="natural-name">文件名自然排序</option>
                  <option value="taken">拍摄时间</option>
                  <option value="modified">修改时间</option>
                  <option value="size">文件大小</option>
                  <option value="manual">手动拖拽顺序</option>
                </select>

                <label className="inline-flex cursor-pointer items-center gap-1 text-slate-600">
                  <input
                    type="checkbox"
                    checked={hideUsedAssets}
                    onChange={(e) => setHideUsedAssets(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>仅看未排</span>
                </label>

                <button
                  type="button"
                  onClick={clearAssets}
                  className="text-rose-600 hover:underline"
                >
                  清空
                </button>
              </div>

              {folderNames.length > 1 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedFolderFilter('ALL')}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      selectedFolderFilter === 'ALL'
                        ? 'bg-slate-800 text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    全部目录
                  </button>
                  {folderNames.map((fn) => (
                    <button
                      key={fn}
                      type="button"
                      onClick={() => setSelectedFolderFilter(fn)}
                      className={`max-w-28 truncate rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        selectedFolderFilter === fn
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {fn}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 素材列表（直接拖拽卡片排序 + 拖拽进画布） */}
          <div className="flex-1 overflow-y-auto p-2.5">
            {assets.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
                <FolderOpen className="mb-2 h-8 w-8 text-slate-400" />
                <p className="text-xs font-medium text-slate-700">
                  支持直接拖入图片或整个文件夹
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  所有图片均在本地浏览器内存处理，不上传服务器
                </p>
                <button
                  type="button"
                  onClick={onLoadSamples}
                  className="mt-3 inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  载入 6 张演示图体验
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="px-0.5 text-[10px] text-slate-400">
                  提示：按住卡片上下拖拽调整顺序，或直接拖进右侧纸张
                </p>
                {filteredAssets.map((asset, idx) => {
                  const used = usageCounts.get(asset.id) ?? 0;
                  const isDropBefore =
                    dropTarget?.assetId === asset.id && !dropTarget.after;
                  const isDropAfter =
                    dropTarget?.assetId === asset.id && dropTarget.after;

                  return (
                    <div
                      key={asset.id}
                      draggable
                      onDragStart={(e) => {
                        setDraggedAssetId(asset.id);
                        e.dataTransfer.setData('application/x-piclayout-asset', asset.id);
                        e.dataTransfer.setData('application/x-piclayout-list-id', asset.id);
                        e.dataTransfer.effectAllowed = 'copyMove';
                      }}
                      onDragEnd={() => {
                        setDraggedAssetId(null);
                        setDropTarget(null);
                      }}
                      onDragOver={(e) => {
                        if (!draggedAssetId || draggedAssetId === asset.id) return;
                        e.preventDefault();
                        const rect = e.currentTarget.getBoundingClientRect();
                        const after = e.clientY > rect.top + rect.height / 2;
                        setDropTarget({ assetId: asset.id, after });
                      }}
                      onDragLeave={() => {
                        if (dropTarget?.assetId === asset.id) setDropTarget(null);
                      }}
                      onDrop={(e) => {
                        const listDragId = e.dataTransfer.getData(
                          'application/x-piclayout-list-id',
                        );
                        if (!listDragId || listDragId === asset.id) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        const after = e.clientY > rect.top + rect.height / 2;
                        reorderAssetById(listDragId, asset.id, after);
                        setDraggedAssetId(null);
                        setDropTarget(null);
                      }}
                      className={`group relative flex cursor-grab items-center gap-2 rounded-lg border bg-white p-1.5 shadow-2xs transition active:cursor-grabbing ${
                        draggedAssetId === asset.id
                          ? 'opacity-45'
                          : 'border-slate-200 hover:border-blue-300'
                      } ${isDropBefore ? 'border-t-2 border-t-blue-600' : ''} ${
                        isDropAfter ? 'border-b-2 border-b-blue-600' : ''
                      }`}
                    >
                      <GripVertical className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-slate-500" />
                      <img
                        src={asset.thumbnailUrl}
                        alt={asset.name}
                        draggable={false}
                        className="h-11 w-11 shrink-0 rounded bg-slate-100 object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          title={asset.relativePath}
                          className="truncate text-xs font-medium text-slate-800"
                        >
                          {asset.name}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-500">
                          <span className="tabular-nums">
                            {asset.naturalWidth}×{asset.naturalHeight}
                          </span>
                          <span>·</span>
                          <span>{formatBytes(asset.sizeBytes)}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span
                            className={`rounded px-1.5 py-0.2 text-[10px] font-medium ${
                              used > 0
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {used > 0 ? `已排 ×${used}` : '未排'}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              addAssetToPage(selectedPageIndex, asset.id);
                              showToast(`已添加到第 ${selectedPageIndex + 1} 页`);
                            }}
                            className="rounded bg-blue-50 px-1.5 py-0.2 text-[10px] font-medium text-blue-700 hover:bg-blue-100"
                          >
                            + 放入当前页
                          </button>
                          {layout.repeatSingleToFill && idx > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                promoteAssetToFirst(asset.id);
                              }}
                              className="rounded bg-amber-50 px-1.5 py-0.2 text-[10px] text-amber-800 hover:bg-amber-100"
                            >
                              用此图平铺
                            </button>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        title="从素材池删除"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeAsset(asset.id);
                        }}
                        className="shrink-0 rounded p-1 text-slate-300 transition hover:bg-rose-50 hover:text-rose-600 sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* 页面管理（每页独立保留） */
        <div className="flex flex-1 flex-col overflow-y-auto p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">
              共 {pages.length} 个独立页面
            </span>
            <button
              type="button"
              onClick={addBlankPage}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3 w-3" />
              新增空白页
            </button>
          </div>

          <div className="space-y-2">
            {pages.map((p, idx) => (
              <div
                key={p.id}
                onClick={() => setSelectedPageIndex(idx)}
                className={`flex cursor-pointer items-center justify-between rounded-lg border p-2.5 transition ${
                  idx === selectedPageIndex
                    ? 'border-blue-500 bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-8 items-center justify-center rounded border border-slate-300 bg-white text-xs font-semibold text-slate-700 shadow-2xs">
                    {idx + 1}
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      第 {idx + 1} 页
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {p.entries.length === 0
                        ? '空白页（可往此页加图）'
                        : `含 ${p.entries.length} 张图片`}
                    </p>
                  </div>
                </div>

                <div
                  className="flex items-center gap-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => movePage(idx, idx - 1)}
                    className="rounded p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === pages.length - 1}
                    onClick={() => movePage(idx, idx + 1)}
                    className="rounded p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  {pages.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removePage(idx)}
                      className="rounded p-1 text-rose-500 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-500">
            <Layers className="mb-1 inline h-3.5 w-3.5 text-slate-400" />{' '}
            每页独立持有自己的图片；切换网格、寸数或列宽时仅重排各页内部，不会误删空白页。
          </div>
        </div>
      )}
    </div>
  );
};
