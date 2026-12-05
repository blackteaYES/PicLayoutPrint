import { create } from 'zustand';
import {
  BUILTIN_TEMPLATES,
  DEFAULT_LAYOUT_CONFIG,
  DEFAULT_PAPER_CONFIG,
  PAPER_PRESETS,
  PHOTO_SIZE_PRESETS,
} from '../constants/presets';
import {
  computeLayoutMetadata,
  layoutSinglePage,
  paginateEntriesAcrossPages,
} from '../engine/packingEngine';
import { revokeAssetUrls } from '../services/imageProcessing';
import type {
  ColumnLayoutCalculation,
  ColumnTrackConfig,
  CropRect,
  DeviceProfile,
  ImageAdjustments,
  ImageAsset,
  ItemBorderConfig,
  LayoutConfig,
  LayoutMode,
  OnboardingStatus,
  PackingCandidatePlan,
  PageEntry,
  PaperConfig,
  PaperPresetId,
  PlacedItem,
  PrintPage,
  SavedTemplate,
  SortDirection,
  SortField,
} from '../types/layout';
import { compareNaturalNames, uid } from '../utils/units';

const ONBOARDING_STORAGE_KEY = 'piclayoutprint_onboarding_v1';
const TEMPLATES_STORAGE_KEY = 'piclayoutprint_templates_v1';

export type MobileBottomTab = 'assets' | 'paper' | 'layout' | 'export' | null;
export type TabletDrawer = 'assets' | 'inspector' | null;

export interface AssetEditPatch {
  rotationDeltaDeg: number;
  flipX: boolean;
  flipY: boolean;
  cropRect?: CropRect;
  adjustments: ImageAdjustments;
  border: ItemBorderConfig;
  customCaption?: string;
}

interface StoreSnapshot {
  paper: PaperConfig;
  layout: LayoutConfig;
  assetsOrderIds: string[];
  assetEdits: Record<string, AssetEditPatch>;
  pageEntriesList: Array<{ id: string; entries: PageEntry[] }>;
  selectedPageIndex: number;
  selectedItemId: string | null;
}

function loadOnboardingStatus(): OnboardingStatus {
  if (typeof window === 'undefined') return 'skipped';
  try {
    const val = window.localStorage.getItem(ONBOARDING_STORAGE_KEY);
    if (val === 'completed' || val === 'skipped') return val;
    return 'asking';
  } catch {
    return 'asking';
  }
}

function persistOnboardingStatus(status: OnboardingStatus): void {
  if (typeof window === 'undefined') return;
  try {
    if (status === 'completed' || status === 'skipped') {
      window.localStorage.setItem(ONBOARDING_STORAGE_KEY, status);
    } else if (status === 'asking') {
      window.localStorage.removeItem(ONBOARDING_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function loadCustomTemplates(): SavedTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistCustomTemplates(templates: SavedTemplate[]): void {
  if (typeof window === 'undefined') return;
  try {
    const customOnly = templates.filter((t) => !t.builtin);
    window.localStorage.setItem(TEMPLATES_STORAGE_KEY, JSON.stringify(customOnly));
  } catch {
    // ignore
  }
}

function sortAssetsList(
  assets: ImageAsset[],
  sortField: SortField,
  sortDirection: SortDirection,
): ImageAsset[] {
  if (sortField === 'manual') return assets;
  const dir = sortDirection === 'asc' ? 1 : -1;
  return [...assets].sort((a, b) => {
    switch (sortField) {
      case 'natural-name':
        return compareNaturalNames(a.relativePath, b.relativePath) * dir;
      case 'modified':
        return (a.lastModified - b.lastModified) * dir;
      case 'taken':
        return ((a.takenAt ?? a.lastModified) - (b.takenAt ?? b.lastModified)) * dir;
      case 'size':
        return (a.sizeBytes - b.sizeBytes) * dir;
      default:
        return 0;
    }
  });
}

function applyAssetEditsToPage(
  page: PrintPage,
  edits: Record<string, AssetEditPatch>,
): PrintPage {
  return {
    ...page,
    items: page.items.map((item) => {
      const edit = edits[item.assetId];
      if (!edit) return item;
      return {
        ...item,
        rotationDeg: (item.rotationDeg + edit.rotationDeltaDeg) % 360,
        flipX: edit.flipX,
        flipY: edit.flipY,
        cropRect: edit.cropRect,
        adjustments: { ...edit.adjustments },
        border: { ...edit.border },
        customCaption: edit.customCaption,
      };
    }),
  };
}

/**
 * 仅在各页面现有 entries 内部重新排布位置，完整保留所有独立页及用户新增的空白页
 */
function relayoutExistingPages(
  pageShells: Array<{ id: string; entries: PageEntry[] }>,
  paper: PaperConfig,
  layout: LayoutConfig,
  assets: ImageAsset[],
  assetEdits: Record<string, AssetEditPatch>,
) {
  const assetsMap = new Map(assets.map((a) => [a.id, a]));
  const meta = computeLayoutMetadata(paper, layout);
  const pages = pageShells.map((shell, idx) =>
    applyAssetEditsToPage(
      layoutSinglePage(shell.id, idx, shell.entries, paper, layout, assetsMap, meta),
      assetEdits,
    ),
  );
  return {
    pages,
    packingCandidates: meta.packingCandidates,
    activePackingPlan: meta.activePackingPlan,
    columnCalc: meta.columnCalc,
  };
}

function createSnapshot(state: AppState): StoreSnapshot {
  return {
    paper: structuredClone(state.paper),
    layout: structuredClone(state.layout),
    assetsOrderIds: state.assets.map((a) => a.id),
    assetEdits: structuredClone(state.assetEdits),
    pageEntriesList: state.pages.map((p) => ({
      id: p.id,
      entries: structuredClone(p.entries),
    })),
    selectedPageIndex: state.selectedPageIndex,
    selectedItemId: state.selectedItemId,
  };
}

interface AppState {
  deviceProfile: DeviceProfile;
  paper: PaperConfig;
  layout: LayoutConfig;

  assets: ImageAsset[];
  assetEdits: Record<string, AssetEditPatch>;
  directoryHandle: FileSystemDirectoryHandle | null;
  includeSubfolders: boolean;
  sortField: SortField;
  sortDirection: SortDirection;
  searchQuery: string;
  hideUsedAssets: boolean;
  selectedFolderFilter: string;

  pages: PrintPage[];
  packingCandidates: PackingCandidatePlan[];
  activePackingPlan: PackingCandidatePlan | null;
  columnCalc: ColumnLayoutCalculation | null;

  historyPast: StoreSnapshot[];
  historyFuture: StoreSnapshot[];

  selectedPageIndex: number;
  selectedItemId: string | null;
  zoom: number;

  templates: SavedTemplate[];

  onboardingStatus: OnboardingStatus;
  onboardingStep: number;

  // UI overlays
  mobileTab: MobileBottomTab;
  tabletDrawer: TabletDrawer;
  previewOpen: boolean;
  exportModalOpen: boolean;
  cropTarget: { pageIndex: number; itemId: string } | null;
  toastMessage: string | null;

  // Actions
  setDeviceProfile: (profile: DeviceProfile) => void;
  setZoom: (zoom: number) => void;
  setSelectedPageIndex: (index: number) => void;
  setSelectedItemId: (id: string | null) => void;
  setMobileTab: (tab: MobileBottomTab) => void;
  setTabletDrawer: (drawer: TabletDrawer) => void;
  setPreviewOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean) => void;
  setCropTarget: (target: { pageIndex: number; itemId: string } | null) => void;
  showToast: (msg: string) => void;

  // Ingestion & Assets
  addAssets: (newAssets: ImageAsset[], replaceAll?: boolean) => void;
  removeAsset: (assetId: string) => void;
  clearAssets: () => void;
  setDirectoryHandle: (handle: FileSystemDirectoryHandle | null) => void;
  setIncludeSubfolders: (val: boolean) => void;
  setSort: (field: SortField, direction?: SortDirection) => void;
  reorderAssetById: (draggedAssetId: string, targetAssetId: string, insertAfter: boolean) => void;
  setSearchQuery: (q: string) => void;
  setHideUsedAssets: (val: boolean) => void;
  setSelectedFolderFilter: (folder: string) => void;
  promoteAssetToFirst: (assetId: string) => void;

  // Paper & Layout
  updatePaper: (patch: Partial<PaperConfig>) => void;
  selectPaperPreset: (presetId: PaperPresetId) => void;
  updateLayout: (patch: Partial<LayoutConfig>) => void;
  setLayoutMode: (mode: LayoutMode) => void;
  selectPhotoSizePreset: (presetId: string) => void;
  addColumnTrack: () => void;
  updateColumnTrack: (colId: string, patch: Partial<ColumnTrackConfig>) => void;
  removeColumnTrack: (colId: string) => void;
  normalizeColumnsToFit: () => void;

  // Per-Page & Direct Swap Editing
  swapItemsOnPage: (pageIndex: number, itemIdA: string, itemIdB: string) => void;
  moveItemToSlotOrder: (pageIndex: number, itemId: string, targetSlotIndex: number) => void;
  addAssetToPage: (pageIndex: number, assetId: string) => void;
  replaceItemAsset: (pageIndex: number, itemId: string, newAssetId: string) => void;
  duplicateItemOnPage: (pageIndex: number, itemId: string) => void;
  removeItemFromPage: (pageIndex: number, itemId: string) => void;
  updatePlacedItemEdit: (
    pageIndex: number,
    itemId: string,
    updater: (item: PlacedItem) => PlacedItem,
  ) => void;
  rotatePlacedItem: (pageIndex: number, itemId: string, deltaDeg: number) => void;
  flipPlacedItem: (pageIndex: number, itemId: string, axis: 'x' | 'y') => void;

  // Multi-Page Management & Explicit Global Auto-Pagination
  addBlankPage: () => void;
  removePage: (pageIndex: number) => void;
  movePage: (fromIndex: number, toIndex: number) => void;
  splitPageOverflowToNext: (pageIndex: number) => void;
  autoPaginateAllAssets: () => void;
  undo: () => void;
  redo: () => void;

  // Templates
  applyTemplate: (template: SavedTemplate) => void;
  saveCurrentAsTemplate: (name: string, description: string) => void;
  deleteTemplate: (templateId: string) => void;

  // Onboarding
  startOnboarding: () => void;
  skipOnboarding: () => void;
  completeOnboarding: () => void;
  setOnboardingStep: (step: number) => void;
}

const initAssetsMap = new Map<string, ImageAsset>();
const initMeta = computeLayoutMetadata(DEFAULT_PAPER_CONFIG, DEFAULT_LAYOUT_CONFIG);
const initPage = layoutSinglePage(
  uid('page'),
  0,
  [],
  DEFAULT_PAPER_CONFIG,
  DEFAULT_LAYOUT_CONFIG,
  initAssetsMap,
  initMeta,
);

export const useAppStore = create<AppState>((set, get) => ({
  deviceProfile: 'desktop',
  paper: DEFAULT_PAPER_CONFIG,
  layout: DEFAULT_LAYOUT_CONFIG,

  assets: [],
  assetEdits: {},
  directoryHandle: null,
  includeSubfolders: true,
  sortField: 'natural-name',
  sortDirection: 'asc',
  searchQuery: '',
  hideUsedAssets: false,
  selectedFolderFilter: 'ALL',

  pages: [initPage],
  packingCandidates: initMeta.packingCandidates,
  activePackingPlan: initMeta.activePackingPlan,
  columnCalc: initMeta.columnCalc,

  historyPast: [],
  historyFuture: [],

  selectedPageIndex: 0,
  selectedItemId: null,
  zoom: 0.9,

  templates: [...BUILTIN_TEMPLATES, ...loadCustomTemplates()],

  onboardingStatus: loadOnboardingStatus(),
  onboardingStep: 0,

  mobileTab: null,
  tabletDrawer: null,
  previewOpen: false,
  exportModalOpen: false,
  cropTarget: null,
  toastMessage: null,

  setDeviceProfile: (profile) => set({ deviceProfile: profile }),
  setZoom: (zoom) => set({ zoom: Math.max(0.25, Math.min(3, zoom)) }),
  setSelectedPageIndex: (index) =>
    set((s) => ({
      selectedPageIndex: Math.max(0, Math.min(s.pages.length - 1, index)),
      selectedItemId: null,
    })),
  setSelectedItemId: (id) => set({ selectedItemId: id }),
  setMobileTab: (tab) => set({ mobileTab: tab }),
  setTabletDrawer: (drawer) => set({ tabletDrawer: drawer }),
  setPreviewOpen: (open) => set({ previewOpen: open }),
  setExportModalOpen: (open) => set({ exportModalOpen: open }),
  setCropTarget: (target) => set({ cropTarget: target }),
  showToast: (msg) => {
    set({ toastMessage: msg });
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (get().toastMessage === msg) {
          set({ toastMessage: null });
        }
      }, 3200);
    }
  },

  addAssets: (newAssets, replaceAll = false) =>
    set((state) => {
      const snap = createSnapshot(state);
      if (replaceAll) {
        state.assets.forEach(revokeAssetUrls);
      }
      const rawAssets = replaceAll ? newAssets : [...state.assets, ...newAssets];
      const nextAssets = sortAssetsList(rawAssets, state.sortField, state.sortDirection);
      const assetsMap = new Map(nextAssets.map((a) => [a.id, a]));

      const totalExistingEntries = state.pages.reduce(
        (acc, p) => acc + p.entries.length,
        0,
      );

      if (replaceAll || totalExistingEntries === 0) {
        const entries: PageEntry[] = nextAssets.map((a) => ({
          instanceId: uid('inst'),
          assetId: a.id,
        }));
        const paginated = paginateEntriesAcrossPages(
          entries,
          state.paper,
          state.layout,
          assetsMap,
        );
        return {
          assets: nextAssets,
          pages: paginated.pages.map((p) => applyAssetEditsToPage(p, state.assetEdits)),
          packingCandidates: paginated.meta.packingCandidates,
          activePackingPlan: paginated.meta.activePackingPlan,
          columnCalc: paginated.meta.columnCalc,
          selectedPageIndex: 0,
          selectedItemId: null,
          historyPast: [...state.historyPast.slice(-29), snap],
          historyFuture: [],
        };
      }

      // 已有独立页面结构：将新导入图片流式追加到新页（不破坏已有各页及空白页）
      const newEntries: PageEntry[] = newAssets.map((a) => ({
        instanceId: uid('inst'),
        assetId: a.id,
      }));
      const appended = paginateEntriesAcrossPages(
        newEntries,
        state.paper,
        state.layout,
        assetsMap,
      );

      // 若最后一页当前是空白页，优先填入空白页及其后续页
      const existingShells = state.pages.map((p) => ({
        id: p.id,
        entries: p.entries,
      }));
      const lastPage = existingShells[existingShells.length - 1];
      let combinedShells: Array<{ id: string; entries: PageEntry[] }>;
      if (lastPage && lastPage.entries.length === 0 && appended.pages.length > 0) {
        combinedShells = [
          ...existingShells.slice(0, -1),
          ...appended.pages.map((p) => ({ id: p.id, entries: p.entries })),
        ];
      } else {
        combinedShells = [
          ...existingShells,
          ...appended.pages.map((p) => ({ id: p.id, entries: p.entries })),
        ];
      }

      const relaid = relayoutExistingPages(
        combinedShells,
        state.paper,
        state.layout,
        nextAssets,
        state.assetEdits,
      );
      return {
        assets: nextAssets,
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  removeAsset: (assetId) =>
    set((state) => {
      const snap = createSnapshot(state);
      const target = state.assets.find((a) => a.id === assetId);
      if (target) revokeAssetUrls(target);
      const nextAssets = state.assets.filter((a) => a.id !== assetId);

      const nextShells = state.pages.map((p) => ({
        id: p.id,
        entries: p.entries.filter((e) => e.assetId !== assetId),
      }));
      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        nextAssets,
        state.assetEdits,
      );
      return {
        assets: nextAssets,
        ...relaid,
        selectedItemId: null,
        selectedPageIndex: Math.min(state.selectedPageIndex, relaid.pages.length - 1),
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  clearAssets: () =>
    set((state) => {
      const snap = createSnapshot(state);
      state.assets.forEach(revokeAssetUrls);
      const relaid = relayoutExistingPages(
        [{ id: uid('page'), entries: [] }],
        state.paper,
        state.layout,
        [],
        {},
      );
      return {
        assets: [],
        assetEdits: {},
        directoryHandle: null,
        selectedItemId: null,
        selectedPageIndex: 0,
        selectedFolderFilter: 'ALL',
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  setDirectoryHandle: (handle) => set({ directoryHandle: handle }),
  setIncludeSubfolders: (val) => set({ includeSubfolders: val }),

  setSort: (field, direction) =>
    set((state) => {
      const snap = createSnapshot(state);
      const nextDir = direction ?? state.sortDirection;
      const sortedAssets = sortAssetsList(state.assets, field, nextDir);
      const orderRank = new Map(sortedAssets.map((a, idx) => [a.id, idx]));

      // 保持各页独立结构与空白页不变，仅对每页内部的素材按新顺序排列
      const nextShells = state.pages.map((p) => ({
        id: p.id,
        entries: [...p.entries].sort(
          (a, b) => (orderRank.get(a.assetId) ?? 0) - (orderRank.get(b.assetId) ?? 0),
        ),
      }));
      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        sortedAssets,
        state.assetEdits,
      );
      return {
        assets: sortedAssets,
        sortField: field,
        sortDirection: nextDir,
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  reorderAssetById: (draggedAssetId, targetAssetId, insertAfter) =>
    set((state) => {
      if (draggedAssetId === targetAssetId) return {};
      const fromIdx = state.assets.findIndex((a) => a.id === draggedAssetId);
      const toBaseIdx = state.assets.findIndex((a) => a.id === targetAssetId);
      if (fromIdx === -1 || toBaseIdx === -1) return {};

      const snap = createSnapshot(state);
      const nextAssets = [...state.assets];
      const [moved] = nextAssets.splice(fromIdx, 1);
      const targetIdxAfterRemove = nextAssets.findIndex((a) => a.id === targetAssetId);
      const insertIdx = insertAfter ? targetIdxAfterRemove + 1 : targetIdxAfterRemove;
      nextAssets.splice(insertIdx, 0, moved);

      // 同步调整各页内已包含图片的排列顺序，并完整保留空白页及分页
      const orderRank = new Map(nextAssets.map((a, idx) => [a.id, idx]));
      const nextShells = state.pages.map((p) => ({
        id: p.id,
        entries: [...p.entries].sort(
          (a, b) => (orderRank.get(a.assetId) ?? 0) - (orderRank.get(b.assetId) ?? 0),
        ),
      }));
      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        nextAssets,
        state.assetEdits,
      );

      return {
        assets: nextAssets,
        sortField: 'manual',
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  setSearchQuery: (q) => set({ searchQuery: q }),
  setHideUsedAssets: (val) => set({ hideUsedAssets: val }),
  setSelectedFolderFilter: (folder) => set({ selectedFolderFilter: folder }),

  promoteAssetToFirst: (assetId) =>
    set((state) => {
      const idx = state.assets.findIndex((a) => a.id === assetId);
      if (idx === -1) return {};
      const snap = createSnapshot(state);
      const nextAssets = [...state.assets];
      const [picked] = nextAssets.splice(idx, 1);
      nextAssets.unshift(picked);

      // 当前页首图也替换为选定图以立刻生效“单图平铺”
      const targetPage = state.pages[state.selectedPageIndex];
      const nextShells = state.pages.map((p, pIdx) => {
        if (pIdx !== state.selectedPageIndex) return { id: p.id, entries: p.entries };
        const rest = p.entries.filter((e) => e.assetId !== assetId);
        const existingMatch = p.entries.find((e) => e.assetId === assetId);
        return {
          id: p.id,
          entries: [
            existingMatch ?? { instanceId: uid('inst'), assetId },
            ...rest,
          ],
        };
      });

      const relaid = relayoutExistingPages(
        nextShells.length ? nextShells : [{ id: targetPage?.id ?? uid('page'), entries: [] }],
        state.paper,
        state.layout,
        nextAssets,
        state.assetEdits,
      );

      return {
        assets: nextAssets,
        sortField: 'manual',
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  updatePaper: (patch) =>
    set((state) => {
      const snap = createSnapshot(state);
      const nextPaper = { ...state.paper, ...patch };
      const relaid = relayoutExistingPages(
        state.pages.map((p) => ({ id: p.id, entries: p.entries })),
        nextPaper,
        state.layout,
        state.assets,
        state.assetEdits,
      );
      return {
        paper: nextPaper,
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  selectPaperPreset: (presetId) =>
    set((state) => {
      const def = PAPER_PRESETS.find((p) => p.id === presetId);
      if (!def) return {};
      const snap = createSnapshot(state);
      const nextPaper: PaperConfig = {
        ...state.paper,
        presetId,
        widthMm: def.widthMm,
        heightMm: def.heightMm,
      };
      const relaid = relayoutExistingPages(
        state.pages.map((p) => ({ id: p.id, entries: p.entries })),
        nextPaper,
        state.layout,
        state.assets,
        state.assetEdits,
      );
      return {
        paper: nextPaper,
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  updateLayout: (patch) =>
    set((state) => {
      const snap = createSnapshot(state);
      const nextLayout: LayoutConfig = {
        ...state.layout,
        ...patch,
        decorations: patch.decorations
          ? { ...state.layout.decorations, ...patch.decorations }
          : state.layout.decorations,
      };
      const relaid = relayoutExistingPages(
        state.pages.map((p) => ({ id: p.id, entries: p.entries })),
        state.paper,
        nextLayout,
        state.assets,
        state.assetEdits,
      );
      return {
        layout: nextLayout,
        ...relaid,
        selectedItemId: null,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  setLayoutMode: (mode) => {
    get().updateLayout({ mode });
  },

  selectPhotoSizePreset: (presetId) =>
    set((state) => {
      const preset = PHOTO_SIZE_PRESETS.find((p) => p.id === presetId);
      if (!preset) return {};
      const snap = createSnapshot(state);
      const nextLayout: LayoutConfig = {
        ...state.layout,
        mode: 'photo-size',
        photoPresetId: presetId,
        photoWidthMm: preset.id === 'custom' ? state.layout.photoWidthMm : preset.widthMm,
        photoHeightMm: preset.id === 'custom' ? state.layout.photoHeightMm : preset.heightMm,
      };
      const relaid = relayoutExistingPages(
        state.pages.map((p) => ({ id: p.id, entries: p.entries })),
        state.paper,
        nextLayout,
        state.assets,
        state.assetEdits,
      );
      return {
        layout: nextLayout,
        ...relaid,
        selectedItemId: null,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  addColumnTrack: () =>
    set((state) => {
      const snap = createSnapshot(state);
      const nextCols = [
        ...state.layout.columns,
        {
          id: uid('col'),
          label: `第 ${state.layout.columns.length + 1} 列`,
          mode: 'flex-fr' as const,
          value: 1,
        },
      ];
      const nextLayout = { ...state.layout, mode: 'custom-columns' as const, columns: nextCols };
      const relaid = relayoutExistingPages(
        state.pages.map((p) => ({ id: p.id, entries: p.entries })),
        state.paper,
        nextLayout,
        state.assets,
        state.assetEdits,
      );
      return {
        layout: nextLayout,
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  updateColumnTrack: (colId, patch) =>
    set((state) => {
      const nextCols = state.layout.columns.map((c) =>
        c.id === colId ? { ...c, ...patch } : c,
      );
      const nextLayout = { ...state.layout, mode: 'custom-columns' as const, columns: nextCols };
      const relaid = relayoutExistingPages(
        state.pages.map((p) => ({ id: p.id, entries: p.entries })),
        state.paper,
        nextLayout,
        state.assets,
        state.assetEdits,
      );
      return { layout: nextLayout, ...relaid };
    }),

  removeColumnTrack: (colId) =>
    set((state) => {
      if (state.layout.columns.length <= 1) return {};
      const snap = createSnapshot(state);
      const nextCols = state.layout.columns.filter((c) => c.id !== colId);
      const nextLayout = { ...state.layout, mode: 'custom-columns' as const, columns: nextCols };
      const relaid = relayoutExistingPages(
        state.pages.map((p) => ({ id: p.id, entries: p.entries })),
        state.paper,
        nextLayout,
        state.assets,
        state.assetEdits,
      );
      return {
        layout: nextLayout,
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  normalizeColumnsToFit: () =>
    set((state) => {
      if (!state.columnCalc || state.columnCalc.overflowMm <= 0) return {};
      const snap = createSnapshot(state);
      const totalGap = Math.max(0, state.layout.columns.length - 1) * state.layout.gapMm;
      const avail = Math.max(10, state.columnCalc.printableWidthMm - totalGap);
      const sumColWidths = state.columnCalc.tracks.reduce(
        (acc, t) => acc + t.computedWidthMm,
        0,
      );
      if (sumColWidths <= 0) return {};
      const ratio = avail / sumColWidths;

      const nextCols = state.layout.columns.map((col, idx) => {
        if (col.mode === 'fixed-mm') {
          const scaled = Math.max(
            5,
            Math.round(state.columnCalc!.tracks[idx].computedWidthMm * ratio * 10) / 10,
          );
          return { ...col, value: scaled };
        }
        return col;
      });
      const nextLayout = { ...state.layout, columns: nextCols };
      const relaid = relayoutExistingPages(
        state.pages.map((p) => ({ id: p.id, entries: p.entries })),
        state.paper,
        nextLayout,
        state.assets,
        state.assetEdits,
      );
      return {
        layout: nextLayout,
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  swapItemsOnPage: (pageIndex, itemIdA, itemIdB) =>
    set((state) => {
      const page = state.pages[pageIndex];
      if (!page || itemIdA === itemIdB) return {};

      const idxA = page.entries.findIndex((e) => e.instanceId === itemIdA);
      const idxB = page.entries.findIndex((e) => e.instanceId === itemIdB);
      if (idxA === -1 || idxB === -1) return {};

      const snap = createSnapshot(state);
      const nextEntries = [...page.entries];
      [nextEntries[idxA], nextEntries[idxB]] = [nextEntries[idxB], nextEntries[idxA]];

      const nextShells = state.pages.map((p, idx) =>
        idx === pageIndex ? { id: p.id, entries: nextEntries } : { id: p.id, entries: p.entries },
      );

      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        state.assets,
        state.assetEdits,
      );

      return {
        ...relaid,
        selectedItemId: itemIdA,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  moveItemToSlotOrder: (pageIndex, itemId, targetSlotIndex) =>
    set((state) => {
      const page = state.pages[pageIndex];
      if (!page) return {};
      const fromIdx = page.entries.findIndex((e) => e.instanceId === itemId);
      if (fromIdx === -1) return {};

      const snap = createSnapshot(state);
      const nextEntries = [...page.entries];
      const [moved] = nextEntries.splice(fromIdx, 1);
      const clampedTarget = Math.max(0, Math.min(nextEntries.length, targetSlotIndex - 1));
      nextEntries.splice(clampedTarget, 0, moved);

      const nextShells = state.pages.map((p, idx) =>
        idx === pageIndex ? { id: p.id, entries: nextEntries } : { id: p.id, entries: p.entries },
      );

      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        state.assets,
        state.assetEdits,
      );

      return {
        ...relaid,
        selectedItemId: itemId,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  addAssetToPage: (pageIndex, assetId) =>
    set((state) => {
      if (!state.assets.some((a) => a.id === assetId)) return {};
      const snap = createSnapshot(state);
      const newEntry: PageEntry = { instanceId: uid('inst'), assetId };
      const nextShells = state.pages.map((p, idx) =>
        idx === pageIndex
          ? { id: p.id, entries: [...p.entries, newEntry] }
          : { id: p.id, entries: p.entries },
      );
      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        state.assets,
        state.assetEdits,
      );
      return {
        ...relaid,
        selectedItemId: newEntry.instanceId,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  replaceItemAsset: (pageIndex, itemId, newAssetId) =>
    set((state) => {
      const page = state.pages[pageIndex];
      if (!page) return {};
      const baseId = itemId.split('__rep_')[0];
      const idx = page.entries.findIndex((e) => e.instanceId === baseId);
      if (idx === -1) return {};

      const snap = createSnapshot(state);
      const nextEntries = page.entries.map((e, i) =>
        i === idx ? { ...e, assetId: newAssetId } : e,
      );
      const nextShells = state.pages.map((p, i) =>
        i === pageIndex ? { id: p.id, entries: nextEntries } : { id: p.id, entries: p.entries },
      );
      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        state.assets,
        state.assetEdits,
      );
      return {
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  duplicateItemOnPage: (pageIndex, itemId) =>
    set((state) => {
      const page = state.pages[pageIndex];
      if (!page) return {};
      const baseId = itemId.split('__rep_')[0];
      const idx = page.entries.findIndex((e) => e.instanceId === baseId);
      if (idx === -1) return {};

      const snap = createSnapshot(state);
      const clone: PageEntry = {
        instanceId: uid('inst'),
        assetId: page.entries[idx].assetId,
      };
      const nextEntries = [...page.entries];
      nextEntries.splice(idx + 1, 0, clone);

      const nextShells = state.pages.map((p, i) =>
        i === pageIndex ? { id: p.id, entries: nextEntries } : { id: p.id, entries: p.entries },
      );
      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        state.assets,
        state.assetEdits,
      );
      return {
        ...relaid,
        selectedItemId: clone.instanceId,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  removeItemFromPage: (pageIndex, itemId) =>
    set((state) => {
      const page = state.pages[pageIndex];
      if (!page) return {};
      const baseId = itemId.split('__rep_')[0];
      const snap = createSnapshot(state);
      const nextEntries = page.entries.filter((e) => e.instanceId !== baseId);
      const nextShells = state.pages.map((p, i) =>
        i === pageIndex ? { id: p.id, entries: nextEntries } : { id: p.id, entries: p.entries },
      );
      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        state.assets,
        state.assetEdits,
      );
      return {
        ...relaid,
        selectedItemId: state.selectedItemId === itemId ? null : state.selectedItemId,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  updatePlacedItemEdit: (pageIndex, itemId, updater) =>
    set((state) => {
      const targetPage = state.pages[pageIndex];
      if (!targetPage) return {};
      const targetItem = targetPage.items.find((i) => i.id === itemId);
      if (!targetItem) return {};

      const snap = createSnapshot(state);
      const updatedItem = updater(targetItem);
      const prevEdit = state.assetEdits[targetItem.assetId];
      const prevRot = prevEdit?.rotationDeltaDeg ?? 0;
      const rotDiff = updatedItem.rotationDeg - targetItem.rotationDeg;

      const nextEdits: Record<string, AssetEditPatch> = {
        ...state.assetEdits,
        [targetItem.assetId]: {
          rotationDeltaDeg: (prevRot + rotDiff + 360) % 360,
          flipX: updatedItem.flipX,
          flipY: updatedItem.flipY,
          cropRect: updatedItem.cropRect,
          adjustments: { ...updatedItem.adjustments },
          border: { ...updatedItem.border },
          customCaption: updatedItem.customCaption,
        },
      };

      const relaid = relayoutExistingPages(
        state.pages.map((p) => ({ id: p.id, entries: p.entries })),
        state.paper,
        state.layout,
        state.assets,
        nextEdits,
      );
      return {
        assetEdits: nextEdits,
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  rotatePlacedItem: (pageIndex, itemId, deltaDeg) => {
    get().updatePlacedItemEdit(pageIndex, itemId, (item) => ({
      ...item,
      rotationDeg: (item.rotationDeg + deltaDeg + 360) % 360,
    }));
  },

  flipPlacedItem: (pageIndex, itemId, axis) => {
    get().updatePlacedItemEdit(pageIndex, itemId, (item) => ({
      ...item,
      flipX: axis === 'x' ? !item.flipX : item.flipX,
      flipY: axis === 'y' ? !item.flipY : item.flipY,
    }));
  },

  addBlankPage: () =>
    set((state) => {
      const snap = createSnapshot(state);
      const nextShells = [
        ...state.pages.map((p) => ({ id: p.id, entries: p.entries })),
        { id: uid('page'), entries: [] },
      ];
      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        state.assets,
        state.assetEdits,
      );
      return {
        ...relaid,
        selectedPageIndex: relaid.pages.length - 1,
        selectedItemId: null,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  removePage: (pageIndex) =>
    set((state) => {
      if (state.pages.length <= 1) return {};
      const snap = createSnapshot(state);
      const nextShells = state.pages
        .filter((_, idx) => idx !== pageIndex)
        .map((p) => ({ id: p.id, entries: p.entries }));
      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        state.assets,
        state.assetEdits,
      );
      return {
        ...relaid,
        selectedPageIndex: Math.min(state.selectedPageIndex, relaid.pages.length - 1),
        selectedItemId: null,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  movePage: (fromIndex, toIndex) =>
    set((state) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.pages.length ||
        toIndex >= state.pages.length
      ) {
        return {};
      }
      const snap = createSnapshot(state);
      const nextShells = state.pages.map((p) => ({ id: p.id, entries: p.entries }));
      const [moved] = nextShells.splice(fromIndex, 1);
      nextShells.splice(toIndex, 0, moved);
      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        state.assets,
        state.assetEdits,
      );
      return {
        ...relaid,
        selectedPageIndex: toIndex,
        selectedItemId: null,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  splitPageOverflowToNext: (pageIndex) =>
    set((state) => {
      const target = state.pages[pageIndex];
      if (!target || target.overflowCount <= 0) return {};
      const snap = createSnapshot(state);

      const keepCount = Math.max(0, target.entries.length - target.overflowCount);
      const kept = target.entries.slice(0, keepCount);
      const overflowEntries = target.entries.slice(keepCount);

      const assetsMap = new Map(state.assets.map((a) => [a.id, a]));
      const spilled = paginateEntriesAcrossPages(
        overflowEntries,
        state.paper,
        state.layout,
        assetsMap,
      );

      const nextShells = state.pages.flatMap((p, idx) => {
        if (idx !== pageIndex) return [{ id: p.id, entries: p.entries }];
        return [
          { id: p.id, entries: kept },
          ...spilled.pages.map((sp) => ({ id: sp.id, entries: sp.entries })),
        ];
      });

      const relaid = relayoutExistingPages(
        nextShells,
        state.paper,
        state.layout,
        state.assets,
        state.assetEdits,
      );

      return {
        ...relaid,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  autoPaginateAllAssets: () =>
    set((state) => {
      const snap = createSnapshot(state);
      const assetsMap = new Map(state.assets.map((a) => [a.id, a]));
      const entries: PageEntry[] = state.assets.map((a) => ({
        instanceId: uid('inst'),
        assetId: a.id,
      }));
      const paginated = paginateEntriesAcrossPages(
        entries,
        state.paper,
        state.layout,
        assetsMap,
      );
      return {
        pages: paginated.pages.map((p) => applyAssetEditsToPage(p, state.assetEdits)),
        packingCandidates: paginated.meta.packingCandidates,
        activePackingPlan: paginated.meta.activePackingPlan,
        columnCalc: paginated.meta.columnCalc,
        selectedPageIndex: 0,
        selectedItemId: null,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  undo: () =>
    set((state) => {
      if (state.historyPast.length === 0) return {};
      const previous = state.historyPast[state.historyPast.length - 1];
      const currentSnap = createSnapshot(state);

      const assetById = new Map(state.assets.map((a) => [a.id, a]));
      const restoredAssets = previous.assetsOrderIds
        .map((id) => assetById.get(id))
        .filter((a): a is ImageAsset => Boolean(a));
      // 兜底保留快照外新增但未被移除的资源
      for (const a of state.assets) {
        if (!restoredAssets.some((r) => r.id === a.id)) restoredAssets.push(a);
      }

      const relaid = relayoutExistingPages(
        previous.pageEntriesList,
        previous.paper,
        previous.layout,
        restoredAssets,
        previous.assetEdits,
      );

      return {
        paper: previous.paper,
        layout: previous.layout,
        assets: restoredAssets,
        assetEdits: previous.assetEdits,
        ...relaid,
        selectedPageIndex: Math.min(previous.selectedPageIndex, relaid.pages.length - 1),
        selectedItemId: previous.selectedItemId,
        historyPast: state.historyPast.slice(0, -1),
        historyFuture: [currentSnap, ...state.historyFuture.slice(0, 29)],
      };
    }),

  redo: () =>
    set((state) => {
      if (state.historyFuture.length === 0) return {};
      const next = state.historyFuture[0];
      const currentSnap = createSnapshot(state);

      const assetById = new Map(state.assets.map((a) => [a.id, a]));
      const restoredAssets = next.assetsOrderIds
        .map((id) => assetById.get(id))
        .filter((a): a is ImageAsset => Boolean(a));
      for (const a of state.assets) {
        if (!restoredAssets.some((r) => r.id === a.id)) restoredAssets.push(a);
      }

      const relaid = relayoutExistingPages(
        next.pageEntriesList,
        next.paper,
        next.layout,
        restoredAssets,
        next.assetEdits,
      );

      return {
        paper: next.paper,
        layout: next.layout,
        assets: restoredAssets,
        assetEdits: next.assetEdits,
        ...relaid,
        selectedPageIndex: Math.min(next.selectedPageIndex, relaid.pages.length - 1),
        selectedItemId: next.selectedItemId,
        historyPast: [...state.historyPast, currentSnap],
        historyFuture: state.historyFuture.slice(1),
      };
    }),

  applyTemplate: (template) =>
    set((state) => {
      const snap = createSnapshot(state);
      const nextPaper = structuredClone(template.paper);
      const nextLayout = structuredClone(template.layout);
      const relaid = relayoutExistingPages(
        state.pages.map((p) => ({ id: p.id, entries: p.entries })),
        nextPaper,
        nextLayout,
        state.assets,
        state.assetEdits,
      );
      return {
        paper: nextPaper,
        layout: nextLayout,
        ...relaid,
        selectedItemId: null,
        historyPast: [...state.historyPast.slice(-29), snap],
        historyFuture: [],
      };
    }),

  saveCurrentAsTemplate: (name, description) =>
    set((state) => {
      const tpl: SavedTemplate = {
        id: uid('tpl'),
        name: name.trim() || '自定义模板',
        description: description.trim() || '自定义纸张与排版方案',
        builtin: false,
        paper: structuredClone(state.paper),
        layout: structuredClone(state.layout),
        createdAt: Date.now(),
      };
      const nextTemplates = [...state.templates, tpl];
      persistCustomTemplates(nextTemplates);
      return { templates: nextTemplates };
    }),

  deleteTemplate: (templateId) =>
    set((state) => {
      const nextTemplates = state.templates.filter(
        (t) => t.builtin || t.id !== templateId,
      );
      persistCustomTemplates(nextTemplates);
      return { templates: nextTemplates };
    }),

  startOnboarding: () => {
    set({
      onboardingStatus: 'active',
      onboardingStep: 0,
    });
  },

  skipOnboarding: () => {
    persistOnboardingStatus('skipped');
    set({
      onboardingStatus: 'skipped',
      onboardingStep: 0,
    });
  },

  completeOnboarding: () => {
    persistOnboardingStatus('completed');
    set({
      onboardingStatus: 'completed',
      onboardingStep: 0,
    });
  },

  setOnboardingStep: (step) => {
    set({ onboardingStep: Math.max(0, Math.min(4, step)) });
  },
}));
