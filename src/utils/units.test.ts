import { describe, expect, it } from 'vitest';
import { DEFAULT_PAPER_CONFIG } from '../constants/presets';
import type { ImageAsset } from '../types/layout';
import {
  compareNaturalNames,
  computeEffectivePrintDpi,
  fromMm,
  getCropMarkMetrics,
  getPrintableBounds,
  mmToExportPx,
  mmToPdfPt,
  toMm,
} from './units';

describe('units', () => {
  it('converts mm, cm, and inches accurately', () => {
    expect(fromMm(25.4, 'inch')).toBe(1);
    expect(fromMm(100, 'cm')).toBe(10);
    expect(toMm(2.5, 'cm')).toBe(25);
    expect(Math.round(toMm(1, 'inch') * 10) / 10).toBe(25.4);
  });

  it('computes 300 DPI A4 pixel dimensions accurately', () => {
    expect(mmToExportPx(210, 300)).toBe(2480);
    expect(mmToExportPx(297, 300)).toBe(3508);
    expect(Math.round(mmToPdfPt(210))).toBe(595);
  });

  it('sorts file names naturally', () => {
    const names = ['img_10.jpg', 'img_2.jpg', 'img_1.jpg'];
    expect([...names].sort(compareNaturalNames)).toEqual([
      'img_1.jpg',
      'img_2.jpg',
      'img_10.jpg',
    ]);
  });

  it('calculates printable bounds respecting orientation and page number avoidance', () => {
    const bounds = getPrintableBounds(
      {
        ...DEFAULT_PAPER_CONFIG,
        orientation: 'landscape',
        marginsMm: { top: 4, right: 10, bottom: 4, left: 10, locked: false },
      },
      { showPageNumbers: true, headerText: '标题' },
    );
    expect(bounds.paperWidthMm).toBe(297);
    expect(bounds.paperHeightMm).toBe(210);
    expect(bounds.yMm).toBe(9);
    expect(bounds.widthMm).toBe(277);
    expect(bounds.heightMm).toBe(210 - 9 - 9);
  });

  it('clamps crop mark reach so neighboring marks never collide', () => {
    const tight = getCropMarkMetrics(2);
    expect(tight.offsetMm + tight.lengthMm).toBeLessThanOrEqual(1);
    const wide = getCropMarkMetrics(8);
    expect(wide.offsetMm + wide.lengthMm).toBeLessThanOrEqual(2.6);
  });

  it('calculates effective print DPI accounting for crop and rotation', () => {
    const asset: ImageAsset = {
      id: 'a1',
      name: 'test.jpg',
      relativePath: 'test.jpg',
      folderName: 'f',
      sourceType: 'file',
      file: new File([''], 'test.jpg'),
      naturalWidth: 2540,
      naturalHeight: 1270,
      sizeBytes: 100,
      lastModified: 1,
      thumbnailUrl: '',
      previewUrl: '',
    };

    const dpi = computeEffectivePrintDpi(asset, {
      widthMm: 254,
      heightMm: 127,
      rotationDeg: 0,
    });
    expect(dpi).toBe(254);

    const croppedDpi = computeEffectivePrintDpi(asset, {
      widthMm: 254,
      heightMm: 127,
      rotationDeg: 0,
      cropRect: { x: 0, y: 0, w: 0.5, h: 1 },
    });
    expect(croppedDpi).toBe(127);
  });
});
