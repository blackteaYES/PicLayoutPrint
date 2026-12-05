import type {
  LayoutConfig,
  PaperConfig,
  PaperPresetId,
  PhotoSizePreset,
  SavedTemplate,
} from '../types/layout';

export interface PaperPresetDefinition {
  id: PaperPresetId;
  label: string;
  widthMm: number;
  heightMm: number;
  description: string;
}

export const PAPER_PRESETS: PaperPresetDefinition[] = [
  { id: 'A4', label: 'A4', widthMm: 210, heightMm: 297, description: '210 × 297 mm（最常用办公打印）' },
  { id: 'A3', label: 'A3', widthMm: 297, heightMm: 420, description: '297 × 420 mm（大幅面拼版）' },
  { id: 'A5', label: 'A5', widthMm: 148, heightMm: 210, description: '148 × 210 mm（小册/手账）' },
  { id: 'B4', label: 'B4', widthMm: 250, heightMm: 353, description: '250 × 353 mm' },
  { id: 'B5', label: 'B5', widthMm: 176, heightMm: 250, description: '176 × 250 mm（笔记本内页）' },
  { id: 'Letter', label: 'Letter', widthMm: 215.9, heightMm: 279.4, description: '8.5 × 11 in（美标信纸）' },
  { id: '3R', label: '5寸相纸 (3R)', widthMm: 89, heightMm: 127, description: '89 × 127 mm' },
  { id: '4R', label: '6寸相纸 (4R)', widthMm: 102, heightMm: 152, description: '102 × 152 mm' },
  { id: '5R', label: '7寸相纸 (5R)', widthMm: 127, heightMm: 178, description: '127 × 178 mm' },
  { id: 'custom', label: '自定义纸张', widthMm: 210, heightMm: 297, description: '自由输入宽高尺寸' },
];

export const PHOTO_SIZE_PRESETS: PhotoSizePreset[] = [
  { id: '1-inch', label: '1 寸证件照', category: 'id-photo', widthMm: 25, heightMm: 35, description: '25 × 35 mm（标准1寸）' },
  { id: 'small-1-inch', label: '小 1 寸', category: 'id-photo', widthMm: 22, heightMm: 32, description: '22 × 32 mm（驾驶证/社保）' },
  { id: 'large-1-inch', label: '大 1 寸', category: 'id-photo', widthMm: 33, heightMm: 48, description: '33 × 48 mm（护照/签证常用）' },
  { id: '2-inch', label: '2 寸证件照', category: 'id-photo', widthMm: 35, heightMm: 49, description: '35 × 49 mm（标准2寸）' },
  { id: 'small-2-inch', label: '小 2 寸', category: 'id-photo', widthMm: 35, heightMm: 45, description: '35 × 45 mm（赴日/欧洲签证）' },
  { id: '3-inch', label: '3 寸照片', category: 'photo', widthMm: 55, heightMm: 84, description: '55 × 84 mm（钱包照/卡片）' },
  { id: '5-inch', label: '5 寸 (3R)', category: 'photo', widthMm: 89, heightMm: 127, description: '89 × 127 mm（3.5 × 5 英寸）' },
  { id: '6-inch', label: '6 寸 (4R)', category: 'photo', widthMm: 102, heightMm: 152, description: '102 × 152 mm（4 × 6 英寸）' },
  { id: '7-inch', label: '7 寸 (5R)', category: 'photo', widthMm: 127, heightMm: 178, description: '127 × 178 mm（5 × 7 英寸）' },
  { id: '8-inch', label: '8 寸 (6R)', category: 'photo', widthMm: 152, heightMm: 203, description: '152 × 203 mm（6 × 8 英寸）' },
  { id: 'id-card', label: '身份证/名片', category: 'card', widthMm: 85.6, heightMm: 54, description: '85.6 × 54 mm（标准卡面）' },
  { id: 'custom', label: '自定义寸数', category: 'custom', widthMm: 70, heightMm: 100, description: '按毫米/厘米/英寸精确指定' },
];

export const DEFAULT_PAPER_CONFIG: PaperConfig = {
  presetId: 'A4',
  widthMm: 210,
  heightMm: 297,
  orientation: 'portrait',
  marginsMm: {
    top: 8,
    right: 8,
    bottom: 8,
    left: 8,
    locked: true,
  },
  showSafeMarginGuide: false,
  safeMarginMm: 4,
};

export const DEFAULT_LAYOUT_CONFIG: LayoutConfig = {
  mode: 'grid',
  gapMm: 4,
  fitMode: 'contain',
  autoRotateToFit: true,

  photoPresetId: '5-inch',
  photoWidthMm: 89,
  photoHeightMm: 127,
  packingStrategy: 'auto-best',
  repeatSingleToFill: false,

  columns: [
    { id: 'col-1', label: '第 1 列', mode: 'fixed-mm', value: 65 },
    { id: 'col-2', label: '第 2 列', mode: 'flex-fr', value: 1 },
  ],
  columnFillStrategy: 'column-flow',
  columnRowHeightMm: 60,
  columnPreviewAspect: 1.25,

  gridRows: 2,
  gridCols: 2,

  decorations: {
    showCropMarks: false,
    showCutGrid: false,
    captionField: 'none',
    headerText: '',
    showPageNumbers: true,
    watermarkText: '',
  },
};

export const BUILTIN_TEMPLATES: SavedTemplate[] = [
  {
    id: 'tpl-a4-2x2-grid',
    name: 'A4 四宫格拼版（2×2 默认）',
    description: 'A4 均分 4 格，自动旋转横竖方向匹配格子，适合发票、证件、相册',
    builtin: true,
    paper: DEFAULT_PAPER_CONFIG,
    layout: DEFAULT_LAYOUT_CONFIG,
    createdAt: 1,
  },
  {
    id: 'tpl-a4-5inch',
    name: 'A4 排 5 寸照片（智能拼版）',
    description: 'A4 纵向，自动测算 5 寸照片最优摆法并附自适应裁切线',
    builtin: true,
    paper: DEFAULT_PAPER_CONFIG,
    layout: {
      ...DEFAULT_LAYOUT_CONFIG,
      mode: 'photo-size',
      photoPresetId: '5-inch',
      photoWidthMm: 89,
      photoHeightMm: 127,
      decorations: {
        ...DEFAULT_LAYOUT_CONFIG.decorations,
        showCropMarks: true,
      },
    },
    createdAt: 2,
  },
  {
    id: 'tpl-a4-1inch-sheet',
    name: 'A4 1 寸证件照铺满（单图平铺）',
    description: '单张证件照自动重复铺满整页 A4，带十字裁切线方便剪裁',
    builtin: true,
    paper: {
      ...DEFAULT_PAPER_CONFIG,
      marginsMm: { top: 6, right: 6, bottom: 6, left: 6, locked: true },
    },
    layout: {
      ...DEFAULT_LAYOUT_CONFIG,
      mode: 'photo-size',
      photoPresetId: '1-inch',
      photoWidthMm: 25,
      photoHeightMm: 35,
      gapMm: 4,
      fitMode: 'cover',
      repeatSingleToFill: true,
      decorations: {
        showCropMarks: true,
        showCutGrid: true,
        captionField: 'none',
        headerText: '',
        showPageNumbers: false,
        watermarkText: '',
      },
    },
    createdAt: 3,
  },
  {
    id: 'tpl-a4-custom-cols-notes',
    name: 'A4 不等宽双栏（左窄65mm + 右宽自适应）',
    description: '适合左侧放小卡片/标签、右侧放错题/长图瀑布流省纸打印',
    builtin: true,
    paper: DEFAULT_PAPER_CONFIG,
    layout: {
      ...DEFAULT_LAYOUT_CONFIG,
      mode: 'custom-columns',
      gapMm: 6,
      columns: [
        { id: 'col-a', label: '左栏 (窄)', mode: 'fixed-mm', value: 65 },
        { id: 'col-b', label: '右栏 (主区)', mode: 'flex-fr', value: 1 },
      ],
      columnFillStrategy: 'column-flow',
      decorations: {
        showCropMarks: false,
        showCutGrid: false,
        captionField: 'name',
        headerText: '',
        showPageNumbers: true,
        watermarkText: '',
      },
    },
    createdAt: 4,
  },
];
