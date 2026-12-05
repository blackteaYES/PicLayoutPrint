import type { ImageAsset } from '../types/layout';
import { processImageFile } from './imageProcessing';

const IMAGE_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'bmp',
  'gif',
  'svg',
  'avif',
]);

export function isSupportedImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) {
    return true;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return IMAGE_EXTENSIONS.has(ext);
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as Record<string, unknown>).showDirectoryPicker === 'function';
}

export interface DirectoryScanResult {
  assets: ImageAsset[];
  skippedCount: number;
  folderName: string;
  handle?: FileSystemDirectoryHandle;
}

async function collectFilesFromFsHandle(
  dirHandle: FileSystemDirectoryHandle,
  prefixPath: string,
  includeSubfolders: boolean,
  out: Array<{ file: File; relativePath: string }>,
): Promise<void> {
  const iterable = dirHandle as unknown as {
    values: () => AsyncIterable<FileSystemHandle>;
  };
  for await (const entry of iterable.values()) {
    if (entry.kind === 'file') {
      const fileHandle = entry as FileSystemFileHandle;
      const file = await fileHandle.getFile();
      out.push({
        file,
        relativePath: prefixPath ? `${prefixPath}/${file.name}` : file.name,
      });
    } else if (entry.kind === 'directory' && includeSubfolders) {
      const nextPrefix = prefixPath ? `${prefixPath}/${entry.name}` : entry.name;
      await collectFilesFromFsHandle(
        entry as FileSystemDirectoryHandle,
        nextPrefix,
        includeSubfolders,
        out,
      );
    }
  }
}

export async function pickDirectoryWithFsApi(
  includeSubfolders: boolean,
): Promise<DirectoryScanResult | null> {
  const picker = (window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;

  if (!picker) return null;
  const handle = await picker({ mode: 'read' });
  const result = await rescanDirectoryHandle(handle, includeSubfolders);
  return { ...result, handle };
}

export async function rescanDirectoryHandle(
  handle: FileSystemDirectoryHandle,
  includeSubfolders: boolean,
): Promise<DirectoryScanResult> {
  const rawList: Array<{ file: File; relativePath: string }> = [];
  await collectFilesFromFsHandle(handle, '', includeSubfolders, rawList);

  let skippedCount = 0;
  const validEntries = rawList.filter((item) => {
    if (isSupportedImageFile(item.file)) return true;
    skippedCount++;
    return false;
  });

  const assets = await processFilesBatch(
    validEntries.map((entry) => ({
      file: entry.file,
      relativePath: `${handle.name}/${entry.relativePath}`,
      folderName: handle.name,
      sourceType: 'directory' as const,
    })),
  );

  return {
    assets,
    skippedCount,
    folderName: handle.name,
    handle,
  };
}

export async function readFilesFromInput(
  fileList: FileList | File[],
  includeSubfolders: boolean,
  sourceType: 'file' | 'directory',
): Promise<{ assets: ImageAsset[]; skippedCount: number }> {
  const files = Array.from(fileList);
  let skippedCount = 0;
  const entries: Array<{
    file: File;
    relativePath: string;
    folderName: string;
    sourceType: 'file' | 'directory';
  }> = [];

  for (const file of files) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    if (sourceType === 'directory' && !includeSubfolders) {
      const segments = rel.split('/').filter(Boolean);
      if (segments.length > 2) continue;
    }

    if (!isSupportedImageFile(file)) {
      skippedCount++;
      continue;
    }

    const folderName = rel.includes('/') ? rel.split('/')[0] : '本地文件';
    entries.push({
      file,
      relativePath: rel,
      folderName,
      sourceType,
    });
  }

  const assets = await processFilesBatch(entries);
  return { assets, skippedCount };
}

interface WebkitEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: WebkitEntry[]) => void, err?: (e: unknown) => void) => void;
  };
}

async function readEntryRecursively(
  entry: WebkitEntry,
  includeSubfolders: boolean,
  depth: number,
  out: Array<{ file: File; relativePath: string; folderName: string; sourceType: 'file' | 'directory' }>,
): Promise<void> {
  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((resolve, reject) => {
      entry.file!(resolve, reject);
    });
    const rel = entry.fullPath.replace(/^\/+/, '') || file.name;
    const parts = rel.split('/');
    const folderName = parts.length > 1 ? parts[0] : '拖拽文件';
    out.push({
      file,
      relativePath: rel,
      folderName,
      sourceType: depth > 0 ? 'directory' : 'file',
    });
    return;
  }

  if (entry.isDirectory && entry.createReader) {
    if (depth >= 1 && !includeSubfolders) return;
    const reader = entry.createReader();
    const readBatch = (): Promise<WebkitEntry[]> =>
      new Promise((resolve, reject) => {
        reader.readEntries(resolve, reject);
      });

    let batch = await readBatch();
    while (batch.length > 0) {
      for (const child of batch) {
        await readEntryRecursively(child, includeSubfolders, depth + 1, out);
      }
      batch = await readBatch();
    }
  }
}

export async function readFilesFromDataTransfer(
  dataTransfer: DataTransfer,
  includeSubfolders: boolean,
): Promise<{ assets: ImageAsset[]; skippedCount: number }> {
  const items = Array.from(dataTransfer.items || []);
  const collected: Array<{
    file: File;
    relativePath: string;
    folderName: string;
    sourceType: 'file' | 'directory';
  }> = [];

  const entries = items
    .map((item) =>
      typeof item.webkitGetAsEntry === 'function'
        ? (item.webkitGetAsEntry() as unknown as WebkitEntry | null)
        : null,
    )
    .filter((e): e is WebkitEntry => Boolean(e));

  if (entries.length > 0) {
    for (const entry of entries) {
      await readEntryRecursively(entry, includeSubfolders, 0, collected);
    }
  } else {
    for (const file of Array.from(dataTransfer.files || [])) {
      collected.push({
        file,
        relativePath: file.name,
        folderName: '拖拽文件',
        sourceType: 'file',
      });
    }
  }

  let skippedCount = 0;
  const valid = collected.filter((c) => {
    if (isSupportedImageFile(c.file)) return true;
    skippedCount++;
    return false;
  });

  const assets = await processFilesBatch(valid);
  return { assets, skippedCount };
}

async function processFilesBatch(
  entries: Array<{
    file: File;
    relativePath: string;
    folderName: string;
    sourceType: ImageAsset['sourceType'];
    isSample?: boolean;
  }>,
): Promise<ImageAsset[]> {
  const results: ImageAsset[] = [];
  const concurrency = 4;

  for (let i = 0; i < entries.length; i += concurrency) {
    const chunk = entries.slice(i, i + concurrency);
    const processed = await Promise.all(
      chunk.map((item) =>
        processImageFile(
          item.file,
          item.relativePath,
          item.folderName,
          item.sourceType,
          item.isSample,
        ).catch(() => null),
      ),
    );
    for (const asset of processed) {
      if (asset) results.push(asset);
    }
  }

  return results;
}

/**
 * 本地离线生成 6 张多比例高保真演示图片，用于零素材时体验引导和排版测试
 */
export async function createSampleAssets(): Promise<ImageAsset[]> {
  const specs: Array<{
    name: string;
    width: number;
    height: number;
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  }> = [
    {
      name: '01_证件照示例_竖版.png',
      width: 600,
      height: 840,
      draw: (ctx, w, h) => {
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#eff6ff';
        ctx.beginPath();
        ctx.arc(w / 2, h * 0.36, w * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(w / 2, h * 0.88, w * 0.36, h * 0.32, 0, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('1寸 / 2寸 证件照样张', w / 2, h - 42);
      },
    },
    {
      name: '02_风景相片_横版.png',
      width: 1200,
      height: 800,
      draw: (ctx, w, h) => {
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#0284c7');
        grad.addColorStop(0.65, '#bae6fd');
        grad.addColorStop(1, '#fef3c7');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(w * 0.78, h * 0.24, 72, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f766e';
        ctx.beginPath();
        ctx.moveTo(0, h);
        ctx.lineTo(w * 0.32, h * 0.42);
        ctx.lineTo(w * 0.65, h);
        ctx.fill();
        ctx.fillStyle = '#115e59';
        ctx.beginPath();
        ctx.moveTo(w * 0.38, h);
        ctx.lineTo(w * 0.72, h * 0.34);
        ctx.lineTo(w, h);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 42px sans-serif';
        ctx.fillText('3:2 风景照片 (横版)', 48, 72);
      },
    },
    {
      name: '03_报销发票扫描_灰底.png',
      width: 1280,
      height: 760,
      draw: (ctx, w, h) => {
        // 故意用较暗的灰底模拟手机拍发票，便于演示“文档去底灰增强”效果
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 6;
        ctx.strokeRect(48, 48, w - 96, h - 96);
        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 46px sans-serif';
        ctx.fillText('电子发票 / 报销单据示例', 92, 130);
        ctx.font = '32px monospace';
        ctx.fillText('发票代码: 031002600111   日期: 2026-12-04', 92, 220);
        ctx.fillText('项目: 办公打印耗材        金额: ¥ 248.00', 92, 290);
        ctx.fillText('提示: 选中后可试"文档去底灰"省墨打印', 92, 410);
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(w - 240, h - 180, 110, 72, -0.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#dc2626';
        ctx.font = 'bold 30px sans-serif';
        ctx.fillText('发票专用章', w - 315, h - 170);
      },
    },
    {
      name: '04_错题手写笔记_竖版.png',
      width: 900,
      height: 1350,
      draw: (ctx, w, h) => {
        ctx.fillStyle = '#d6d3d1';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#78716c';
        ctx.lineWidth = 2;
        for (let y = 160; y < h - 80; y += 85) {
          ctx.beginPath();
          ctx.moveTo(60, y);
          ctx.lineTo(w - 60, y);
          ctx.stroke();
        }
        ctx.fillStyle = '#1c1917';
        ctx.font = 'bold 42px sans-serif';
        ctx.fillText('错题整理 #14 (竖版文档)', 72, 110);
        ctx.font = '34px sans-serif';
        ctx.fillText('已知函数 f(x) = x² - 4x + 5，求最小值：', 72, 230);
        ctx.fillText('解：f(x) = (x - 2)² + 1 >= 1', 72, 320);
        ctx.fillText('当且仅当 x = 2 时取得最小值 1。', 72, 410);
        ctx.fillStyle = '#0f766e';
        ctx.fillText('适合在“自定义列宽”下瀑布流排版', 72, 580);
      },
    },
    {
      name: '05_长截图示例_竖长.png',
      width: 720,
      height: 1560,
      draw: (ctx, w, h) => {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, 120);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 38px sans-serif';
        ctx.fillText('聊天记录 / 长截图示例', 42, 76);

        const bubbles = [
          { y: 180, left: true, text: '下午 3 点需要打印 A4 资料' },
          { y: 340, left: false, text: '好，把截图拼在一页最省纸' },
          { y: 500, left: true, text: '可以用双栏瀑布流自动续页' },
          { y: 660, left: false, text: '还可以加十字裁切线和页码！' },
          { y: 820, left: true, text: '导出 300DPI 图片或 PDF 直接送印' },
        ];
        for (const b of bubbles) {
          ctx.fillStyle = b.left ? '#e2e8f0' : '#2563eb';
          ctx.beginPath();
          ctx.roundRect(b.left ? 40 : 120, b.y, w - 160, 110, 22);
          ctx.fill();
          ctx.fillStyle = b.left ? '#0f172a' : '#ffffff';
          ctx.font = '28px sans-serif';
          ctx.fillText(b.text, b.left ? 70 : 150, b.y + 66);
        }
      },
    },
    {
      name: '06_方形卡片_1比1.png',
      width: 900,
      height: 900,
      draw: (ctx, w, h) => {
        ctx.fillStyle = '#faf5ff';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#9333ea';
        ctx.lineWidth = 16;
        ctx.strokeRect(48, 48, w - 96, h - 96);
        ctx.fillStyle = '#6b21a8';
        ctx.font = 'bold 54px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('1:1 正方形贴纸/卡片', w / 2, h / 2 - 20);
        ctx.fillStyle = '#9333ea';
        ctx.font = '32px sans-serif';
        ctx.fillText('支持混合寸数或网格铺满', w / 2, h / 2 + 54);
      },
    },
  ];

  const entries: Array<{
    file: File;
    relativePath: string;
    folderName: string;
    sourceType: ImageAsset['sourceType'];
    isSample: boolean;
  }> = [];

  for (const spec of specs) {
    const canvas = document.createElement('canvas');
    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    spec.draw(ctx, spec.width, spec.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    if (!blob) continue;
    const file = new File([blob], spec.name, {
      type: 'image/png',
      lastModified: Date.now(),
    });
    entries.push({
      file,
      relativePath: `演示图库/${spec.name}`,
      folderName: '演示图库',
      sourceType: 'sample',
      isSample: true,
    });
  }

  return processFilesBatch(entries);
}
