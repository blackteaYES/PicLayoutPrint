import React, { useMemo, useRef, useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { CropRect } from '../../types/layout';

export const CropModal: React.FC = () => {
  const cropTarget = useAppStore((s) => s.cropTarget);
  const pages = useAppStore((s) => s.pages);
  const assets = useAppStore((s) => s.assets);
  const setCropTarget = useAppStore((s) => s.setCropTarget);
  const updatePlacedItemEdit = useAppStore((s) => s.updatePlacedItemEdit);

  const page = cropTarget ? pages[cropTarget.pageIndex] : undefined;
  const item = page?.items.find((i) => i.id === cropTarget?.itemId);
  const asset = item ? assets.find((a) => a.id === item.assetId) : undefined;

  const [rect, setRect] = useState<CropRect>(() =>
    item?.cropRect ? { ...item.cropRect } : { x: 0.05, y: 0.05, w: 0.9, h: 0.9 },
  );

  const frameRef = useRef<HTMLDivElement>(null);

  const aspect = useMemo(() => {
    if (!asset) return 1;
    return asset.naturalWidth / Math.max(1, asset.naturalHeight);
  }, [asset]);

  if (!cropTarget || !item || !asset) return null;

  const startDrag = (
    e: React.PointerEvent,
    handle: 'move' | 'nw' | 'ne' | 'sw' | 'se',
  ) => {
    e.stopPropagation();
    const frame = frameRef.current;
    if (!frame) return;
    const box = frame.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { ...rect };

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / Math.max(1, box.width);
      const dy = (ev.clientY - startY) / Math.max(1, box.height);
      const minSize = 0.08;

      if (handle === 'move') {
        const nx = Math.max(0, Math.min(1 - orig.w, orig.x + dx));
        const ny = Math.max(0, Math.min(1 - orig.h, orig.y + dy));
        setRect({ ...orig, x: nx, y: ny });
        return;
      }

      let x = orig.x;
      let y = orig.y;
      let w = orig.w;
      let h = orig.h;

      if (handle.includes('w')) {
        const nextX = Math.max(0, Math.min(orig.x + orig.w - minSize, orig.x + dx));
        w = orig.x + orig.w - nextX;
        x = nextX;
      }
      if (handle.includes('e')) {
        w = Math.max(minSize, Math.min(1 - orig.x, orig.w + dx));
      }
      if (handle.includes('n')) {
        const nextY = Math.max(0, Math.min(orig.y + orig.h - minSize, orig.y + dy));
        h = orig.y + orig.h - nextY;
        y = nextY;
      }
      if (handle.includes('s')) {
        h = Math.max(minSize, Math.min(1 - orig.y, orig.h + dy));
      }

      setRect({ x, y, w, h });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const applyAspectPreset = (targetRatio: number | null) => {
    if (targetRatio === null) {
      setRect({ x: 0, y: 0, w: 1, h: 1 });
      return;
    }
    // 归一化坐标系下的比例换算
    const normRatio = targetRatio / aspect;
    let w = 0.84;
    let h = w / normRatio;
    if (h > 0.84) {
      h = 0.84;
      w = h * normRatio;
    }
    setRect({
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      w,
      h,
    });
  };

  const handleConfirm = () => {
    const isFull =
      rect.x <= 0.005 &&
      rect.y <= 0.005 &&
      rect.w >= 0.99 &&
      rect.h >= 0.99;

    updatePlacedItemEdit(cropTarget.pageIndex, cropTarget.itemId, (it) => ({
      ...it,
      cropRect: isFull ? undefined : rect,
    }));
    setCropTarget(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">局部裁剪（不修改原图文件）</h3>
            <p className="text-[11px] text-slate-500">{asset.name}</p>
          </div>
          <button
            type="button"
            onClick={() => setCropTarget(null)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 items-center justify-center bg-slate-900 p-4 overflow-hidden">
          <div
            ref={frameRef}
            className="relative max-h-[58vh] select-none touch-none"
            style={{ aspectRatio: `${asset.naturalWidth} / ${asset.naturalHeight}` }}
          >
            <img
              src={asset.previewUrl || asset.thumbnailUrl}
              alt={asset.name}
              draggable={false}
              className="block h-full max-h-[58vh] w-auto object-contain opacity-45"
            />

            {/* 裁剪高亮窗口 */}
            <div
              onPointerDown={(e) => startDrag(e, 'move')}
              className="absolute cursor-move overflow-hidden ring-2 ring-white shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]"
              style={{
                left: `${rect.x * 100}%`,
                top: `${rect.y * 100}%`,
                width: `${rect.w * 100}%`,
                height: `${rect.h * 100}%`,
              }}
            >
              <img
                src={asset.previewUrl || asset.thumbnailUrl}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none"
                style={{
                  left: `${(-rect.x / rect.w) * 100}%`,
                  top: `${(-rect.y / rect.h) * 100}%`,
                  width: `${(1 / rect.w) * 100}%`,
                  height: `${(1 / rect.h) * 100}%`,
                }}
              />
              {/* 三分辅助线 */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div key={idx} className="border border-white/25" />
                ))}
              </div>
            </div>

            {/* 四角控制手柄 */}
            {(
              [
                { key: 'nw', x: rect.x, y: rect.y, cursor: 'cursor-nwse-resize' },
                { key: 'ne', x: rect.x + rect.w, y: rect.y, cursor: 'cursor-nesw-resize' },
                { key: 'sw', x: rect.x, y: rect.y + rect.h, cursor: 'cursor-nesw-resize' },
                { key: 'se', x: rect.x + rect.w, y: rect.y + rect.h, cursor: 'cursor-nwse-resize' },
              ] as const
            ).map((h) => (
              <div
                key={h.key}
                onPointerDown={(e) => startDrag(e, h.key)}
                className={`absolute z-10 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-blue-600 bg-white shadow ${h.cursor}`}
                style={{ left: `${h.x * 100}%`, top: `${h.y * 100}%` }}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => applyAspectPreset(null)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3 w-3" />
              全图重置
            </button>
            <button
              type="button"
              onClick={() => applyAspectPreset(1)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-700 hover:bg-slate-100"
            >
              1:1
            </button>
            <button
              type="button"
              onClick={() => applyAspectPreset(4 / 3)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-700 hover:bg-slate-100"
            >
              4:3
            </button>
            <button
              type="button"
              onClick={() => applyAspectPreset(3 / 2)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-700 hover:bg-slate-100"
            >
              3:2
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCropTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Check className="h-3.5 w-3.5" />
              应用裁剪
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
