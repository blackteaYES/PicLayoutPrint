import exifr from 'exifr';
import type { ImageAdjustments, ImageAsset, PlacedItem } from '../types/layout';
import { uid } from '../utils/units';

interface DecodedSource {
  width: number;
  height: number;
  drawToContext: (
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ) => void;
  cleanup: () => void;
}

async function decodeImageFile(file: File): Promise<DecodedSource> {
  if (typeof createImageBitmap === 'function' && file.type !== 'image/svg+xml') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawToContext: (ctx, sx, sy, sw, sh, dx, dy, dw, dh) => {
          ctx.drawImage(bitmap, sx, sy, sw, sh, dx, dy, dw, dh);
        },
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`无法解析图片: ${file.name}`));
      el.src = url;
    });
    return {
      width: img.naturalWidth || 800,
      height: img.naturalHeight || 800,
      drawToContext: (ctx, sx, sy, sw, sh, dx, dy, dw, dh) => {
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
      },
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

async function canvasToBlobUrl(
  source: DecodedSource,
  maxEdge: number,
  mimeType = 'image/webp',
  quality = 0.85,
): Promise<string> {
  const scale = Math.min(1, maxEdge / Math.max(source.width, source.height, 1));
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  source.drawToContext(ctx, 0, 0, source.width, source.height, 0, 0, w, h);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), mimeType, quality);
  });
  if (!blob) {
    return canvas.toDataURL('image/jpeg', 0.82);
  }
  return URL.createObjectURL(blob);
}

export async function processImageFile(
  file: File,
  relativePath: string,
  folderName: string,
  sourceType: ImageAsset['sourceType'],
  isSample = false,
): Promise<ImageAsset> {
  let takenAt: number | undefined;
  try {
    const meta = await exifr.parse(file, {
      pick: ['DateTimeOriginal', 'CreateDate'],
    });
    const rawDate = meta?.DateTimeOriginal ?? meta?.CreateDate;
    if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
      takenAt = rawDate.getTime();
    }
  } catch {
    // 非 JPEG 或无 EXIF 时安全忽略
  }

  const decoded = await decodeImageFile(file);
  const isCompactDevice =
    typeof window !== 'undefined' && window.innerWidth < 1024;
  const previewMaxEdge = isCompactDevice ? 1100 : 1600;

  try {
    const [thumbnailUrl, previewUrl] = await Promise.all([
      canvasToBlobUrl(decoded, 300, 'image/webp', 0.78),
      canvasToBlobUrl(decoded, previewMaxEdge, 'image/webp', 0.88),
    ]);

    return {
      id: uid('asset'),
      name: file.name,
      relativePath,
      folderName,
      sourceType,
      file,
      naturalWidth: decoded.width,
      naturalHeight: decoded.height,
      sizeBytes: file.size,
      lastModified: file.lastModified || Date.now(),
      takenAt,
      thumbnailUrl,
      previewUrl,
      isSample,
    };
  } finally {
    decoded.cleanup();
  }
}

export function revokeAssetUrls(asset: ImageAsset): void {
  if (asset.thumbnailUrl.startsWith('blob:')) {
    URL.revokeObjectURL(asset.thumbnailUrl);
  }
  if (asset.previewUrl.startsWith('blob:')) {
    URL.revokeObjectURL(asset.previewUrl);
  }
}

export function getPreviewCssFilter(adjustments: ImageAdjustments): string {
  const b = adjustments.brightness / 100;
  const c = adjustments.contrast / 100;

  switch (adjustments.filter) {
    case 'grayscale':
      return `grayscale(1) brightness(${b}) contrast(${c})`;
    case 'doc-enhance':
      return `grayscale(1) brightness(${(b * 1.18).toFixed(2)}) contrast(${(c * 1.95).toFixed(2)})`;
    case 'invert':
      return `invert(1) brightness(${b}) contrast(${c})`;
    default:
      return `brightness(${b}) contrast(${c})`;
  }
}

function applyPixelFilters(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  adjustments: ImageAdjustments,
): void {
  const needsFilter =
    adjustments.filter !== 'none' ||
    adjustments.brightness !== 100 ||
    adjustments.contrast !== 100;

  if (!needsFilter || width <= 0 || height <= 0) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  const brightnessOffset = ((adjustments.brightness - 100) / 100) * 255;
  const contrastFactor = Math.pow(adjustments.contrast / 100, 1.35);

  const adjustChannel = (v: number): number => {
    const next = (v - 128) * contrastFactor + 128 + brightnessOffset;
    return Math.max(0, Math.min(255, next));
  };

  for (let i = 0; i < data.length; i += 4) {
    let r = adjustChannel(data[i]);
    let g = adjustChannel(data[i + 1]);
    let b = adjustChannel(data[i + 2]);

    if (adjustments.filter === 'grayscale') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      r = g = b = lum;
    } else if (adjustments.filter === 'doc-enhance') {
      // 自适应文档去底灰增强：将灰白纸底推向纯白，深色笔迹锐黑化
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      let enhanced: number;
      if (lum > 185) {
        enhanced = 255;
      } else if (lum < 75) {
        enhanced = Math.max(0, lum * 0.45);
      } else {
        // S 型拉伸中间灰度
        const t = (lum - 75) / (185 - 75);
        const s = t * t * (3 - 2 * t);
        enhanced = Math.round(34 + s * (255 - 34));
      }
      r = g = b = enhanced;
    } else if (adjustments.filter === 'invert') {
      r = 255 - r;
      g = 255 - g;
      b = 255 - b;
    }

    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * 为导出高清图片或矢量 PDF 按目标物理像素渲染单张已编辑图像（支持裁剪、旋转、翻转、填充模式与省墨滤镜）
 */
export async function renderPlacedItemToCanvas(
  asset: ImageAsset,
  item: PlacedItem,
  targetW: number,
  targetH: number,
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(targetW));
  canvas.height = Math.max(1, Math.round(targetH));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const decoded = await decodeImageFile(asset.file);
  try {
    const crop = item.cropRect ?? { x: 0, y: 0, w: 1, h: 1 };
    const sx = Math.max(0, Math.round(crop.x * decoded.width));
    const sy = Math.max(0, Math.round(crop.y * decoded.height));
    const sw = Math.max(1, Math.round(crop.w * decoded.width));
    const sh = Math.max(1, Math.round(crop.h * decoded.height));

    // 先将裁剪后的源切片绘制到临时画布，便于精确旋转与滤镜
    const rotatedQuarter = Math.abs(item.rotationDeg % 180) === 90;
    const rad = (item.rotationDeg * Math.PI) / 180;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.clip();

    // 旋转后的源有效尺寸
    const effSrcW = rotatedQuarter ? sh : sw;
    const effSrcH = rotatedQuarter ? sw : sh;

    let drawBoxW = canvas.width;
    let drawBoxH = canvas.height;

    if (item.fitMode === 'contain') {
      const scale = Math.min(canvas.width / effSrcW, canvas.height / effSrcH);
      drawBoxW = effSrcW * scale;
      drawBoxH = effSrcH * scale;
    } else if (item.fitMode === 'cover') {
      const scale = Math.max(canvas.width / effSrcW, canvas.height / effSrcH);
      drawBoxW = effSrcW * scale;
      drawBoxH = effSrcH * scale;
    }

    const preRotW = rotatedQuarter ? drawBoxH : drawBoxW;
    const preRotH = rotatedQuarter ? drawBoxW : drawBoxH;

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    ctx.scale(item.flipX ? -1 : 1, item.flipY ? -1 : 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    decoded.drawToContext(
      ctx,
      sx,
      sy,
      sw,
      sh,
      -preRotW / 2,
      -preRotH / 2,
      preRotW,
      preRotH,
    );
    ctx.restore();

    applyPixelFilters(ctx, canvas.width, canvas.height, item.adjustments);
    return canvas;
  } finally {
    decoded.cleanup();
  }
}
