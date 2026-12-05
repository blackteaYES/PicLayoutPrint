import { beforeEach, describe, expect, it } from 'vitest';
import type { ImageAsset } from '../types/layout';
import { useAppStore } from './useAppStore';

function makeAsset(id: string, name: string): ImageAsset {
  return {
    id,
    name,
    relativePath: name,
    folderName: 'test',
    sourceType: 'file',
    file: new File([''], name, { type: 'image/png' }),
    naturalWidth: 1000,
    naturalHeight: 1000,
    sizeBytes: 512,
    lastModified: Date.now(),
    thumbnailUrl: '',
    previewUrl: '',
  };
}

describe('useAppStore V3 independent pages & swap/undo', () => {
  beforeEach(() => {
    useAppStore.getState().clearAssets();
  });

  it('preserves added blank pages and their inserted images when changing layout settings', () => {
    const a1 = makeAsset('a1', '01.png');
    const a2 = makeAsset('a2', '02.png');
    const store = useAppStore.getState();

    store.addAssets([a1, a2], true);
    expect(useAppStore.getState().pages).toHaveLength(1);

    // 新增空白页第 2 页并插入图片 a2
    useAppStore.getState().addBlankPage();
    expect(useAppStore.getState().pages).toHaveLength(2);
    expect(useAppStore.getState().selectedPageIndex).toBe(1);

    useAppStore.getState().addAssetToPage(1, 'a2');
    expect(useAppStore.getState().pages[1].items).toHaveLength(1);

    // 修改网格与切换排版模式，第 2 页不应被删掉或覆盖
    useAppStore.getState().updateLayout({ gridCols: 3, gridRows: 3 });
    useAppStore.getState().setLayoutMode('photo-size');

    const afterPages = useAppStore.getState().pages;
    expect(afterPages).toHaveLength(2);
    expect(afterPages[0].items).toHaveLength(2);
    expect(afterPages[1].items).toHaveLength(1);
    expect(afterPages[1].items[0].assetId).toBe('a2');
  });

  it('swaps two items on canvas and supports undo/redo cleanly', () => {
    const a1 = makeAsset('a1', '01.png');
    const a2 = makeAsset('a2', '02.png');
    useAppStore.getState().addAssets([a1, a2], true);

    const p0 = useAppStore.getState().pages[0];
    const id1 = p0.items[0].id;
    const id2 = p0.items[1].id;
    expect(p0.items.map((i) => i.assetId)).toEqual(['a1', 'a2']);

    useAppStore.getState().swapItemsOnPage(0, id1, id2);
    expect(useAppStore.getState().pages[0].items.map((i) => i.assetId)).toEqual([
      'a2',
      'a1',
    ]);

    useAppStore.getState().undo();
    expect(useAppStore.getState().pages[0].items.map((i) => i.assetId)).toEqual([
      'a1',
      'a2',
    ]);

    useAppStore.getState().redo();
    expect(useAppStore.getState().pages[0].items.map((i) => i.assetId)).toEqual([
      'a2',
      'a1',
    ]);
  });

  it('reorders assets directly by id and syncs page item order while keeping blank pages', () => {
    const a1 = makeAsset('a1', '01.png');
    const a2 = makeAsset('a2', '02.png');
    const a3 = makeAsset('a3', '03.png');
    useAppStore.getState().addAssets([a1, a2, a3], true);
    useAppStore.getState().addBlankPage();

    useAppStore.getState().reorderAssetById('a3', 'a1', false);
    expect(useAppStore.getState().assets.map((a) => a.id)).toEqual(['a3', 'a1', 'a2']);
    expect(useAppStore.getState().pages).toHaveLength(2);
    expect(useAppStore.getState().pages[0].items.map((i) => i.assetId)).toEqual([
      'a3',
      'a1',
      'a2',
    ]);
    expect(useAppStore.getState().pages[1].entries).toHaveLength(0);
  });
});
