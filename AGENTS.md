# AGENTS.md

本文件为 AI 编码助手在 **PicLayoutPrint** 仓库中协作开发时必须遵守的工程规范与架构约束。

## 项目概览

PicLayoutPrint 是一个 **100% 纯前端、零图片上传** 的 React + TypeScript + Vite 网页应用，用于读取本地图片文件或目录，在 A4 等物理纸张上按网格、照片寸数或自定义列宽进行高精度排版，并支持全屏纯净预览、高清图片导出（`PNG` / `JPG` / `.zip`）、矢量 PDF 导出（`pdf-lib`）以及浏览器直接打印（`@media print`）。

项目面向 **Cloudflare Pages** 纯静态托管部署，并全面适配 **PC 桌面端（`>=1200px`）**、**iPad 平板端（`768px–1199px`）** 与 **手机移动端（`<768px`）**。

## 常用开发与验证命令

```bash
npm install      # 安装依赖
npm run dev      # 启动 Vite 本地开发服务器
npm test         # 运行 Vitest 单元测试与状态测试 (src/**/*.test.ts)
npm run build    # 执行 TypeScript 类型检查 (tsc --noEmit) 与 Vite 生产构建 (dist/)
npm run preview  # 本地预览生产构建产物
```

每次修改代码后，**必须**执行 `npm test && npm run build`，确认全部测试通过且 `tsc --noEmit` 零报错。

## Git 提交规范

* **默认使用中文编写 Git 提交信息（Commit Message）**，清晰概括本次改动的目的与内容（例如：`feat: 新增预览内容全屏显示功能`、`fix: 修复多页总览卡片缩放重叠问题`）。
* 除非遇到使用其他语言明显更合适或项目/外部集成明确要求英文的场景，否则均遵循中文提交规范。

## 仓库结构速查

* `src/types/layout.ts` — 核心 TypeScript 类型定义（`PaperConfig`、`LayoutConfig`、`ImageAsset`、`PageEntry`、`PlacedItem`、`PrintPage`、`PackingCandidatePlan`、`ColumnTrackConfig`）。
* `src/constants/presets.ts` — 纸张预设（`A4`、`A3`、`A5`、`B4`、`B5`、`Letter`、`3R`、`4R`、`5R`、`custom`）、照片寸数预设（`1寸`–`8寸`、`身份证/名片`、`custom`）及内置模板（`BUILTIN_TEMPLATES`）。
* `src/utils/units.ts` — 物理单位换算（`mm` / `cm` / `inch`、`mmToScreenPx`、`mmToExportPx`、`mmToPdfPt`）、`getPrintableBounds(paper, decorations)`、`getCropMarkMetrics(gapMm)`、文件名自然排序与有效打印 DPI 计算。
* `src/engine/packingEngine.ts` — 纯函数排版引擎：
  * `computePhotoPackingCandidates`：并行测算正向（`0°`）、横放（`90°`）与 4 种正交二分区混合最密拼版方案。
  * `computeColumnTracks`：解析 `fixed-mm`、`flex-fr` 与 `percent` 列宽并检测总宽溢出。
  * `layoutSinglePage`：仅针对单页的 `entries` 独立排布，绝不破坏其他页面或空白页。
  * `paginateEntriesAcrossPages`：用于显式全局自动分页。
* `src/store/useAppStore.ts` — Zustand 全局状态管理，包含完整快照撤销/重做栈（`historyPast` / `historyFuture`）、每页独立 `entries` 模型、素材拖拽排序以及 `localStorage` 引导/模板持久化。
* `src/services/fileIngestion.ts` — 桌面端 `showDirectoryPicker`（含 `rescanDirectoryHandle`）、`<input webkitdirectory>`、递归拖拽目录解析（`DataTransfer`）、剪贴板图片/文件读取及离线 Canvas 演示样图生成（`createSampleAssets`）。
* `src/services/imageProcessing.ts` — `exifr` 元数据解析、EXIF 方向纠偏解码（`createImageBitmap` + 回退）、轻量缩略图/预览图生成，以及导出像素渲染管线（`renderPlacedItemToCanvas`，含 `grayscale`、`doc-enhance` 文档去底灰、`invert`）。
* `src/services/exportService.ts` — 高 DPI 整页图片渲染（`renderPageToImageCanvas`、`exportPagesAsImages`、`bundleImagesToZip`）、`pdf-lib` 矢量 PDF 拼装（`exportPagesAsPdf`，含中文文本高分 PNG 兼容回退）与 `@media print` 动态 `@page` 打印注入（`triggerBrowserPrint`）。
* `src/components/canvas/PageSheet.tsx` & `PaperCanvas.tsx` — 共用所见即所得纸张渲染组件（支持画布直接拖拽换位、纯净预览模式及 `physicalMmUnits={true}` 打印物理毫米模式）。
* `src/components/panels/AssetsPanel.tsx` & `InspectorPanel.tsx` — 支持直接拖拽排序的素材列表、独立页面管理，以及拍平无多层 Tab 的右侧设置面板（`1. 纸张与边距`、`2. 版面怎么排`、`3. 裁切线与页码标注`）。
* `src/components/modals/` — `PrintPreviewModal.tsx`、`ExportModal.tsx`、`CropModal.tsx`、`TemplateModal.tsx`。
* `src/components/onboarding/OnboardingSystem.tsx` — 首次进入可选问询弹窗与 5 步跨端聚光灯交互引导。

## 核心架构约束（严禁破坏）

1. **内部坐标统一以毫米（`mm`）为唯一真实数据源**：
   * 所有纸张宽高、页边距、图片坐标、间距和边框线宽在状态与算法层必须统一保持 `mm`；仅在最终渲染边界按需转换为像素或 PDF 点（`mmToScreenPx`、`mmToExportPx`、`mmToPdfPt`，或打印专用 CSS `mm` 单位）。
2. **按页独立管理，禁止非显式指令破坏空白页**：
   * 每一页独立持有自己的 `entries: PageEntry[]`。修改纸张尺寸、边距、或切换排版模式（`grid` / `photo-size` / `custom-columns`）时，必须调用 `relayoutExistingPages` 保留用户新增的空白页及各页图片分组；仅在初次导入或显式触发 `autoPaginateAllAssets()` 时才重新跨页均分。
3. **禁止自由漂浮叠加与选中态篡改图层层级**：
   * 画布拖拽必须执行格子顺序互换（`swapItemsOnPage` / `moveItemToSlotOrder`），不得破坏网格对齐。
   * `PageSheet.tsx` 中不得因图片处于选中态而抬高图片容器的 `z-index`（仅顶部浮动工具条允许 `z-40`），且单图外框保持透明（`bg-transparent`），确保编辑画布、预览弹窗、导出图片与 PDF 100% 一致。
4. **DOM 预览与图片 / PDF 导出渲染一致**：
   * `PageSheet.tsx`、`renderPlacedItemToCanvas` 与 `exportPagesAsPdf` 在裁剪区域（`cropRect`）、旋转（`rotationDeg`）、镜像、填充方式（`fitMode`）、`getPrintableBounds` 页眉页码避让以及 `getCropMarkMetrics(gapMm)` 上必须严格同步。
   * 向 `pdf-lib` 写入 JPEG 图片切片时，必须先用 `destination-over` 将 `contain` 透明留白填充为纯白底，避免 PDF 出现黑色填充条。
   * 含非 ASCII 字符（如中文）的 PDF 文本必须走 `renderUnicodeTextPng`，因为标准 Helvetica 字体仅支持 WinAnsi 编码。
5. **纯前端隐私安全与移动端内存保护**：
   * 严禁引入远程图片上传接口或服务端依赖，确保应用可直接打包为纯静态资源（`dist/`）部署至 Cloudflare Pages。
   * 临时 `blob:` URL 必须在不再使用时及时 `URL.revokeObjectURL`；离屏导出 Canvas 在 `.toBlob()` 完成后必须及时置零（`canvas.width = 0; canvas.height = 0`），防止 iOS Safari 内存溢出崩溃。
