import JSZip from 'jszip';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type {
  ImageAsset,
  LayoutConfig,
  PaperConfig,
  PlacedItem,
  PrintPage,
} from '../types/layout';
import {
  getCropMarkMetrics,
  getOrientedPaperDimensions,
  mmToExportPx,
  mmToPdfPt,
} from '../utils/units';
import { renderPlacedItemToCanvas } from './imageProcessing';

function resolveCaptionText(
  item: PlacedItem,
  asset: ImageAsset | undefined,
  captionField: LayoutConfig['decorations']['captionField'],
  globalIndex: number,
): string {
  if (captionField === 'none') return '';
  if (captionField === 'custom') return item.customCaption?.trim() || '';
  if (captionField === 'index') return `#${globalIndex}`;
  if (captionField === 'name') {
    if (!asset) return '';
    return asset.name.replace(/\.[^/.]+$/, '');
  }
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

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export async function renderPageToImageCanvas(
  page: PrintPage,
  totalPages: number,
  paper: PaperConfig,
  layout: LayoutConfig,
  assetsMap: Map<string, ImageAsset>,
  dpi: number,
): Promise<HTMLCanvasElement> {
  const { widthMm, heightMm } = getOrientedPaperDimensions(paper);
  const pxW = mmToExportPx(widthMm, dpi);
  const pxH = mmToExportPx(heightMm, dpi);

  const canvas = document.createElement('canvas');
  canvas.width = pxW;
  canvas.height = pxH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const mmToPx = (mm: number) => (mm * dpi) / 25.4;

  // 白纸底色
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pxW, pxH);

  // 全局页眉
  if (layout.decorations.headerText.trim()) {
    ctx.save();
    ctx.fillStyle = '#475569';
    ctx.font = `500 ${Math.max(11, Math.round(mmToPx(2.8)))}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(layout.decorations.headerText.trim(), pxW / 2, mmToPx(2.0));
    ctx.restore();
  }

  const cropMetrics = getCropMarkMetrics(layout.gapMm);

  // 绘制图片与单图边框/裁切线/图注
  let globalOffset = page.index * page.items.length;
  for (let i = 0; i < page.items.length; i++) {
    const item = page.items[i];
    const asset = assetsMap.get(item.assetId);
    const x = mmToPx(item.xMm);
    const y = mmToPx(item.yMm);
    const w = mmToPx(item.widthMm);
    const h = mmToPx(item.heightMm);

    if (asset) {
      const itemCanvas = await renderPlacedItemToCanvas(asset, item, w, h);
      ctx.save();
      if (item.border.radiusMm > 0) {
        drawRoundedRectPath(ctx, x, y, w, h, mmToPx(item.border.radiusMm));
        ctx.clip();
      }
      ctx.drawImage(itemCanvas, x, y, w, h);
      ctx.restore();
      // 及时释放临时画布
      itemCanvas.width = 0;
      itemCanvas.height = 0;
    }

    // 边框
    if (item.border.widthMm > 0) {
      ctx.save();
      ctx.strokeStyle = item.border.color || '#cbd5e1';
      ctx.lineWidth = Math.max(1, mmToPx(item.border.widthMm));
      if (item.border.style === 'dashed') {
        ctx.setLineDash([mmToPx(2), mmToPx(1.5)]);
      }
      drawRoundedRectPath(ctx, x, y, w, h, mmToPx(item.border.radiusMm));
      ctx.stroke();
      ctx.restore();
    }

    // 十字裁切线（自适应长度防碰撞）
    if (layout.decorations.showCropMarks) {
      const markLen = mmToPx(cropMetrics.lengthMm);
      const offset = mmToPx(cropMetrics.offsetMm);
      ctx.save();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = Math.max(1, mmToPx(0.22));
      ctx.beginPath();
      // 左上
      ctx.moveTo(x - offset - markLen, y);
      ctx.lineTo(x - offset, y);
      ctx.moveTo(x, y - offset - markLen);
      ctx.lineTo(x, y - offset);
      // 右上
      ctx.moveTo(x + w + offset, y);
      ctx.lineTo(x + w + offset + markLen, y);
      ctx.moveTo(x + w, y - offset - markLen);
      ctx.lineTo(x + w, y - offset);
      // 左下
      ctx.moveTo(x - offset - markLen, y + h);
      ctx.lineTo(x - offset, y + h);
      ctx.moveTo(x, y + h + offset);
      ctx.lineTo(x, y + h + offset + markLen);
      // 右下
      ctx.moveTo(x + w + offset, y + h);
      ctx.lineTo(x + w + offset + markLen, y + h);
      ctx.moveTo(x + w, y + h + offset);
      ctx.lineTo(x + w, y + h + offset + markLen);
      ctx.stroke();
      ctx.restore();
    }

    // 虚线分割网格
    if (layout.decorations.showCutGrid) {
      ctx.save();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = Math.max(1, mmToPx(0.2));
      ctx.setLineDash([mmToPx(2.2), mmToPx(1.8)]);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }

    // 图注
    const caption = resolveCaptionText(
      item,
      asset,
      layout.decorations.captionField,
      globalOffset + i + 1,
    );
    if (caption) {
      ctx.save();
      ctx.fillStyle = '#334155';
      const fontSize = Math.max(10, Math.round(mmToPx(2.7)));
      ctx.font = `400 ${fontSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const maxWidth = w;
      ctx.fillText(caption, x + w / 2, y + h + mmToPx(0.8), maxWidth);
      ctx.restore();
    }
  }

  // 页码
  if (layout.decorations.showPageNumbers) {
    ctx.save();
    ctx.fillStyle = '#64748b';
    ctx.font = `500 ${Math.max(10, Math.round(mmToPx(2.6)))}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(
      `第 ${page.index + 1} 页 / 共 ${totalPages} 页`,
      pxW / 2,
      pxH - mmToPx(2.0),
    );
    ctx.restore();
  }

  // 斜向水印
  if (layout.decorations.watermarkText.trim()) {
    const wm = layout.decorations.watermarkText.trim();
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = '#334155';
    ctx.font = `700 ${Math.max(18, Math.round(mmToPx(7.5)))}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const stepX = mmToPx(75);
    const stepY = mmToPx(65);
    for (let cy = stepY / 2; cy < pxH; cy += stepY) {
      for (let cx = stepX / 2; cx < pxW; cx += stepX) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-Math.PI / 6);
        ctx.fillText(wm, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  return canvas;
}

export interface ExportedPageImage {
  pageIndex: number;
  fileName: string;
  blob: Blob;
  objectUrl: string;
  widthPx: number;
  heightPx: number;
}

export async function exportPagesAsImages(
  pages: PrintPage[],
  paper: PaperConfig,
  layout: LayoutConfig,
  assets: ImageAsset[],
  options: {
    pageIndices: number[];
    format: 'png' | 'jpeg';
    dpi: 150 | 200 | 300;
    jpegQuality?: number;
  },
  onProgress?: (done: number, total: number) => void,
): Promise<ExportedPageImage[]> {
  const assetsMap = new Map(assets.map((a) => [a.id, a]));
  const mime = options.format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = options.format === 'png' ? 'png' : 'jpg';
  const quality = options.jpegQuality ?? 0.92;
  const results: ExportedPageImage[] = [];

  for (let idx = 0; idx < options.pageIndices.length; idx++) {
    const pageIdx = options.pageIndices[idx];
    const page = pages[pageIdx];
    if (!page) continue;

    const canvas = await renderPageToImageCanvas(
      page,
      pages.length,
      paper,
      layout,
      assetsMap,
      options.dpi,
    );

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('生成图片失败'))),
        mime,
        quality,
      );
    });

    const widthPx = canvas.width;
    const heightPx = canvas.height;
    canvas.width = 0;
    canvas.height = 0;

    const numStr = String(page.index + 1).padStart(2, '0');
    const fileName = `PicLayout_Page_${numStr}.${ext}`;
    results.push({
      pageIndex: page.index,
      fileName,
      blob,
      objectUrl: URL.createObjectURL(blob),
      widthPx,
      heightPx,
    });

    onProgress?.(idx + 1, options.pageIndices.length);
  }

  return results;
}

export async function bundleImagesToZip(
  images: ExportedPageImage[],
): Promise<Blob> {
  const zip = new JSZip();
  for (const img of images) {
    zip.file(img.fileName, img.blob);
  }
  return zip.generateAsync({ type: 'blob' });
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return [r, g, b];
  }
  return [0.4, 0.45, 0.52];
}

function isPureAscii(text: string): boolean {
  return /^[\x20-\x7E]*$/.test(text);
}

/**
 * 将含中文/Unicode 文本按高分透明 Canvas 转为 PNG 字节流，解决 pdf-lib 标准字体不支持中文的问题
 */
async function renderUnicodeTextPng(
  text: string,
  fontSizePt: number,
  colorHex: string,
  maxWidthPt?: number,
  opacity = 1,
): Promise<{ pngBytes: Uint8Array; widthPt: number; heightPt: number } | null> {
  const scale = 3.5;
  const fontPx = fontSizePt * scale;
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return null;

  const fontSpec = `500 ${fontPx}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  mCtx.font = fontSpec;
  const measured = mCtx.measureText(text).width;
  const targetWidthPx = maxWidthPt
    ? Math.min(measured + 8, maxWidthPt * scale)
    : measured + 8;
  const targetHeightPx = fontPx * 1.45;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(4, Math.ceil(targetWidthPx));
  canvas.height = Math.max(4, Math.ceil(targetHeightPx));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.globalAlpha = opacity;
  ctx.fillStyle = colorHex;
  ctx.font = fontSpec;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 4);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) return null;

  return {
    pngBytes: new Uint8Array(await blob.arrayBuffer()),
    widthPt: canvas.width ? targetWidthPx / scale : fontSizePt * text.length,
    heightPt: targetHeightPx / scale,
  };
}

export async function exportPagesAsPdf(
  pages: PrintPage[],
  paper: PaperConfig,
  layout: LayoutConfig,
  assets: ImageAsset[],
  options: {
    pageIndices: number[];
    dpi: 150 | 300;
  },
  onProgress?: (done: number, total: number) => void,
): Promise<{ blob: Blob; objectUrl: string; fileName: string }> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const assetsMap = new Map(assets.map((a) => [a.id, a]));
  const { widthMm, heightMm } = getOrientedPaperDimensions(paper);
  const pageWpt = mmToPdfPt(widthMm);
  const pageHpt = mmToPdfPt(heightMm);

  const drawLabelCentered = async (
    pdfPage: ReturnType<PDFDocument['addPage']>,
    text: string,
    centerXpt: number,
    baselineYpt: number,
    fontSizePt: number,
    colorHex: string,
    maxWidthPt?: number,
  ) => {
    if (!text) return;
    if (isPureAscii(text)) {
      const [r, g, b] = hexToRgbTuple(colorHex);
      const tw = font.widthOfTextAtSize(text, fontSizePt);
      pdfPage.drawText(text, {
        x: centerXpt - tw / 2,
        y: baselineYpt,
        size: fontSizePt,
        font,
        color: rgb(r, g, b),
      });
      return;
    }

    const badge = await renderUnicodeTextPng(text, fontSizePt, colorHex, maxWidthPt);
    if (!badge) return;
    const img = await pdfDoc.embedPng(badge.pngBytes);
    pdfPage.drawImage(img, {
      x: centerXpt - badge.widthPt / 2,
      y: baselineYpt - badge.heightPt * 0.2,
      width: badge.widthPt,
      height: badge.heightPt,
    });
  };

  for (let idx = 0; idx < options.pageIndices.length; idx++) {
    const pageIdx = options.pageIndices[idx];
    const page = pages[pageIdx];
    if (!page) continue;

    const pdfPage = pdfDoc.addPage([pageWpt, pageHpt]);
    const globalOffset = page.index * page.items.length;

    // 1. 嵌入每张图片与矢量裁切线/边框
    for (let i = 0; i < page.items.length; i++) {
      const item = page.items[i];
      const asset = assetsMap.get(item.assetId);

      const xPt = mmToPdfPt(item.xMm);
      const wPt = mmToPdfPt(item.widthMm);
      const hPt = mmToPdfPt(item.heightMm);
      const yPt = pageHpt - mmToPdfPt(item.yMm) - hPt;

      if (asset) {
        const pxW = mmToExportPx(item.widthMm, options.dpi);
        const pxH = mmToExportPx(item.heightMm, options.dpi);
        const itemCanvas = await renderPlacedItemToCanvas(asset, item, pxW, pxH);

        const usePng = item.adjustments.filter === 'doc-enhance' || item.border.radiusMm > 0;
        if (!usePng) {
          const itemCtx = itemCanvas.getContext('2d');
          if (itemCtx) {
            itemCtx.save();
            itemCtx.globalCompositeOperation = 'destination-over';
            itemCtx.fillStyle = '#ffffff';
            itemCtx.fillRect(0, 0, itemCanvas.width, itemCanvas.height);
            itemCtx.restore();
          }
        }
        const blob = await new Promise<Blob | null>((resolve) =>
          itemCanvas.toBlob(
            (b) => resolve(b),
            usePng ? 'image/png' : 'image/jpeg',
            0.92,
          ),
        );
        itemCanvas.width = 0;
        itemCanvas.height = 0;

        if (blob) {
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const embedded = usePng
            ? await pdfDoc.embedPng(bytes)
            : await pdfDoc.embedJpg(bytes);
          pdfPage.drawImage(embedded, {
            x: xPt,
            y: yPt,
            width: wPt,
            height: hPt,
          });
        }
      }

      // 矢量边框
      if (item.border.widthMm > 0) {
        const [r, g, b] = hexToRgbTuple(item.border.color || '#cbd5e1');
        pdfPage.drawRectangle({
          x: xPt,
          y: yPt,
          width: wPt,
          height: hPt,
          borderColor: rgb(r, g, b),
          borderWidth: mmToPdfPt(item.border.widthMm),
          borderDashArray: item.border.style === 'dashed' ? [4, 3] : undefined,
        });
      }

      // 矢量虚线分割网格
      if (layout.decorations.showCutGrid) {
        pdfPage.drawRectangle({
          x: xPt,
          y: yPt,
          width: wPt,
          height: hPt,
          borderColor: rgb(0.58, 0.64, 0.72),
          borderWidth: mmToPdfPt(0.2),
          borderDashArray: [5, 4],
        });
      }

      // 矢量十字裁切准星（自适应长度防碰撞）
      if (layout.decorations.showCropMarks) {
        const pdfCrop = getCropMarkMetrics(layout.gapMm);
        const mLen = mmToPdfPt(pdfCrop.lengthMm);
        const off = mmToPdfPt(pdfCrop.offsetMm);
        const lineColor = rgb(0.39, 0.45, 0.55);
        const lw = mmToPdfPt(0.22);

        const segs: Array<[number, number, number, number]> = [
          // 左下 (PDF坐标系)
          [xPt - off - mLen, yPt, xPt - off, yPt],
          [xPt, yPt - off - mLen, xPt, yPt - off],
          // 右下
          [xPt + wPt + off, yPt, xPt + wPt + off + mLen, yPt],
          [xPt + wPt, yPt - off - mLen, xPt + wPt, yPt - off],
          // 左上
          [xPt - off - mLen, yPt + hPt, xPt - off, yPt + hPt],
          [xPt, yPt + hPt + off, xPt, yPt + hPt + off + mLen],
          // 右上
          [xPt + wPt + off, yPt + hPt, xPt + wPt + off + mLen, yPt + hPt],
          [xPt + wPt, yPt + hPt + off, xPt + wPt, yPt + hPt + off + mLen],
        ];
        for (const [x1, y1, x2, y2] of segs) {
          pdfPage.drawLine({
            start: { x: x1, y: y1 },
            end: { x: x2, y: y2 },
            thickness: lw,
            color: lineColor,
          });
        }
      }

      // 图注
      const caption = resolveCaptionText(
        item,
        asset,
        layout.decorations.captionField,
        globalOffset + i + 1,
      );
      if (caption) {
        await drawLabelCentered(
          pdfPage,
          caption,
          xPt + wPt / 2,
          yPt - mmToPdfPt(3.4),
          8,
          '#334155',
          wPt,
        );
      }
    }

    // 页眉
    if (layout.decorations.headerText.trim()) {
      await drawLabelCentered(
        pdfPage,
        layout.decorations.headerText.trim(),
        pageWpt / 2,
        pageHpt - mmToPdfPt(5.8),
        9.5,
        '#475569',
      );
    }

    // 页码
    if (layout.decorations.showPageNumbers) {
      await drawLabelCentered(
        pdfPage,
        `第 ${page.index + 1} 页 / 共 ${pages.length} 页`,
        pageWpt / 2,
        mmToPdfPt(3.2),
        8.5,
        '#64748b',
      );
    }

    // 水印
    if (layout.decorations.watermarkText.trim()) {
      const badge = await renderUnicodeTextPng(
        layout.decorations.watermarkText.trim(),
        20,
        '#334155',
        undefined,
        0.14,
      );
      if (badge) {
        const img = await pdfDoc.embedPng(badge.pngBytes);
        const stepX = mmToPdfPt(80);
        const stepY = mmToPdfPt(70);
        for (let wy = stepY / 2; wy < pageHpt; wy += stepY) {
          for (let wx = stepX / 2; wx < pageWpt; wx += stepX) {
            pdfPage.drawImage(img, {
              x: wx - badge.widthPt / 2,
              y: wy - badge.heightPt / 2,
              width: badge.widthPt,
              height: badge.heightPt,
            });
          }
        }
      }
    }

    onProgress?.(idx + 1, options.pageIndices.length);
  }

  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
  const fileName = `PicLayout_${paper.presetId}_${options.pageIndices.length}页.pdf`;

  return {
    blob,
    objectUrl: URL.createObjectURL(blob),
    fileName,
  };
}

export function triggerDownload(blobOrUrl: Blob | string, fileName: string): void {
  const url =
    typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (typeof blobOrUrl !== 'string') {
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

export function triggerBrowserPrint(paper: PaperConfig): void {
  const { widthMm, heightMm } = getOrientedPaperDimensions(paper);
  const styleId = 'piclayout-dynamic-page-style';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`;
  window.print();
}
