import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT_CONFIG, DEFAULT_PAPER_CONFIG } from '../constants/presets';
import type { ImageAsset, PageEntry, PaperConfig } from '../types/layout';
import {
  computeColumnTracks,
  computeLayoutMetadata,
  computePhotoPackingCandidates,
  layoutSinglePage,
  paginateEntriesAcrossPages,
  selectBestPhotoPackingPlan,
} from './packingEngine';

function makeA4WithMargins(marginMm: number): PaperConfig {
  return {
    ...DEFAULT_PAPER_CONFIG,
    marginsMm: {
      top: marginMm,
      right: marginMm,
      bottom: marginMm,
      left: marginMm,
      locked: true,
    },
  };
}

function makeFakeAsset(id: string, w: number, h: number): ImageAsset {
  return {
    id,
    name: `${id}.jpg`,
    relativePath: `${id}.jpg`,
    folderName: 'test',
    sourceType: 'file',
    file: new File([''], `${id}.jpg`, { type: 'image/jpeg' }),
    naturalWidth: w,
    naturalHeight: h,
    sizeBytes: 1000,
    lastModified: Date.now(),
    thumbnailUrl: '',
    previewUrl: '',
  };
}

describe('packingEngine V3', () => {
  it('computes exact portrait, landscape, and hybrid capacity for 3-inch (55x84mm) on A4', () => {
    const paper = makeA4WithMargins(5);
    const candidates = computePhotoPackingCandidates(paper, 55, 84, 2);

    const portrait = candidates.find((c) => c.strategy === 'portrait')!;
    const landscape = candidates.find((c) => c.strategy === 'landscape')!;
    const hybrid = candidates.find((c) => c.strategy === 'hybrid')!;

    expect(portrait.maxItemsPerPage).toBe(9);
    expect(landscape.maxItemsPerPage).toBe(10);
    expect(hybrid.maxItemsPerPage).toBe(11);

    const best = selectBestPhotoPackingPlan(candidates, 'auto-best');
    expect(best.strategy).toBe('hybrid');
    expect(best.maxItemsPerPage).toBe(11);
  });

  it('reserves safe padding when page numbers are enabled so footer never collides', () => {
    const paper = makeA4WithMargins(4);
    const candidates = computePhotoPackingCandidates(paper, 89, 127, 4, {
      showPageNumbers: true,
    });
    const portrait = candidates.find((c) => c.strategy === 'portrait')!;
    const maxBottom = Math.max(...portrait.slots.map((s) => s.yMm + s.heightMm));
    expect(maxBottom).toBeLessThanOrEqual(297 - 9 + 0.01);
  });

  it('computes custom fixed-mm + flex-fr column widths accurately', () => {
    const paper = makeA4WithMargins(10);
    const calc = computeColumnTracks(
      paper,
      10,
      [
        { id: 'c1', label: 'Left', mode: 'fixed-mm', value: 60 },
        { id: 'c2', label: 'Right', mode: 'flex-fr', value: 1 },
      ],
      'column-flow',
    );

    expect(calc.overflowMm).toBe(0);
    expect(calc.tracks[0].computedXMm).toBe(10);
    expect(calc.tracks[0].computedWidthMm).toBe(60);
    expect(calc.tracks[1].computedXMm).toBe(80);
    expect(calc.tracks[1].computedWidthMm).toBe(120);
  });

  it('preserves blank pages and per-page entries independently on re-layout', () => {
    const paper = makeA4WithMargins(8);
    const a1 = makeFakeAsset('a1', 1000, 1000);
    const a2 = makeFakeAsset('a2', 1000, 1000);
    const assetsMap = new Map([
      ['a1', a1],
      ['a2', a2],
    ]);
    const layout = {
      ...DEFAULT_LAYOUT_CONFIG,
      mode: 'grid' as const,
      gridRows: 2,
      gridCols: 2,
    };
    const meta = computeLayoutMetadata(paper, layout);

    const blankPage = layoutSinglePage('p-blank', 1, [], paper, layout, assetsMap, meta);
    const customPage = layoutSinglePage(
      'p-custom',
      2,
      [{ instanceId: 'i2', assetId: 'a2' }],
      paper,
      layout,
      assetsMap,
      meta,
    );

    expect(blankPage.entries).toHaveLength(0);
    expect(blankPage.items).toHaveLength(0);
    expect(blankPage.previewSlots).toHaveLength(4);
    expect(customPage.items).toHaveLength(1);
    expect(customPage.items[0].assetId).toBe('a2');
  });

  it('paginates assets across multiple pages in column-flow mode', () => {
    const paper = makeA4WithMargins(10);
    const layout = {
      ...DEFAULT_LAYOUT_CONFIG,
      mode: 'custom-columns' as const,
      gapMm: 10,
      columns: [
        { id: 'c1', label: 'Col1', mode: 'fixed-mm' as const, value: 90 },
        { id: 'c2', label: 'Col2', mode: 'fixed-mm' as const, value: 90 },
      ],
      columnFillStrategy: 'column-flow' as const,
      decorations: { ...DEFAULT_LAYOUT_CONFIG.decorations, showPageNumbers: false },
    };

    const assets = Array.from({ length: 6 }, (_, i) => makeFakeAsset(`img-${i}`, 1000, 1000));
    const assetsMap = new Map(assets.map((a) => [a.id, a]));
    const entries: PageEntry[] = assets.map((a, i) => ({
      instanceId: `inst-${i}`,
      assetId: a.id,
    }));

    const result = paginateEntriesAcrossPages(entries, paper, layout, assetsMap);
    expect(result.pages).toHaveLength(2);
    expect(result.pages[0].items).toHaveLength(4);
    expect(result.pages[1].items).toHaveLength(2);
  });
});
