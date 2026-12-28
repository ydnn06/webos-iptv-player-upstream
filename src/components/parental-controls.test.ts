// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import { Focus } from '../navigation/focus-scope';
import { StorageService } from '../services/storage-service';
import { PlaylistService } from '../services/playlist-service';
import { bindChannelKey, channelKey } from '../utils/channel';
import type { Channel } from '../types';
import { ParentalControlService } from '../services/parental-control';
import * as catalog from '../services/xtream-catalog';
import { ParentalControls } from './parental-controls';

const elementFromPoint = document.elementFromPoint;

afterEach(() => {
  Focus.uninstall();
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.elementFromPoint = elementFromPoint;
  document.body.replaceChildren();
});

it('shows deferred locks and changes only the selected source with the color keys', async () => {
  document.elementFromPoint = () => null;
  vi.spyOn(StorageService, 'getPlaylists').mockReturnValue([
    { id: 'a1', name: 'Account', source: 'xtream', url: 'http://host', xtream: { username: 'u', password: 'p' } },
    { id: 'm', name: 'Manual', url: 'http://host/list' },
  ]);
  vi.spyOn(StorageService, 'setParentalControl').mockImplementation(() => {});
  const first: Channel = { id: 'ch1', url: 'http://host/a', name: 'Alpha', group: 'Group', playlistIds: ['a1'],
    logo: '', extras: null, catchup: '', catchupSource: '', catchupDays: 0 };
  const shared = { ...first, url: 'http://host/b', name: 'Bravo', playlistIds: ['a1', 'm'] };
  const variant = { ...shared, url: 'http://host/b.m3u8' };
  const manual = { kind: 'live-channel', channelKey: channelKey(shared) } as const;
  const legacy = { kind: 'live-channel', channelKey: channelKey(first) } as const;
  bindChannelKey(first, 'xc:a1:101', [legacy.channelKey]);
  bindChannelKey(shared, 'xc:a1:102');
  bindChannelKey(variant, 'xc:a1:102');
  vi.spyOn(PlaylistService, 'getGroupsForPlaylist').mockReturnValue(['Group']);
  vi.spyOn(PlaylistService, 'getGroupKeyForDisplay').mockReturnValue('Group');
  vi.spyOn(PlaylistService, 'getByGroup').mockImplementation((_group, id) =>
    id === 'a1' ? [first, shared, variant] : [shared, variant]);
  ParentalControlService.clearRules();
  ParentalControlService.setItemRule(legacy, 'protect');
  ParentalControlService.setItemRule(manual, 'protect');
  const root = document.createElement('div');
  document.body.appendChild(root);
  const view = new ParentalControls(root, () => {});
  Focus.setBase(() => view.focusScope);
  view.open();
  try {
    expect(root.querySelector('[data-parental-group="0"]')?.textContent).toContain('2 of 2 locked');
    expect(root.querySelector('.parental-column-item')?.textContent).toContain('1 set separately');
    expect(root.querySelector('[data-parental-item="0"] .parental-exception')).not.toBeNull();
    view.handleAction('green');
    expect(ParentalControlService.itemRule(legacy)).toBeNull();
    expect(ParentalControlService.itemRule(manual)).toBe('protect');
    expect(root.querySelector('[data-parental-group="0"]')?.textContent).toContain('1 of 2 locked');
    expect(root.querySelector('[data-parental-action="blue"]')).toBeNull();
    root.querySelector<HTMLElement>('[data-parental-item="1"]')!.click();
    expect(ParentalControlService.itemRule(manual)).toBe('protect');
    ParentalControlService.setItemRule(manual, 'allow');
    root.querySelector('[data-parental-item="0"]')!.dispatchEvent(new Event('nav:hover', { bubbles: true }));
    expect(root.querySelector('[data-parental-action="red"]')?.textContent).toContain('Lock all in');
    view.handleAction('red');
    await Promise.resolve();
    expect(root.querySelectorAll('[data-parental-item] .lock-badge.is-locked')).toHaveLength(2);
    expect(ParentalControlService.itemRule(manual)).toBe('allow');
    view.handleAction('green');
    await Promise.resolve();
    root.querySelector<HTMLElement>('[data-key="live:m"]')!.click();
    expect(root.querySelectorAll('[data-parental-item]')).toHaveLength(2);
    root.querySelector<HTMLElement>('[data-parental-item="0"]')!.click();
    expect(ParentalControlService.itemRule(manual)).toBe('protect');
    expect(ParentalControlService.itemRule({ kind: 'live-channel', channelKey: 'xc:a1:102' })).toBeNull();
  } finally {
    view.close();
    ParentalControlService.reload();
  }
});

it('updates an item exception without checking every title or category again', async () => {
  vi.useFakeTimers();
  document.elementFromPoint = () => null;
  vi.spyOn(StorageService, 'getPlaylists').mockReturnValue([{
    id: 'a1', name: 'Account', source: 'xtream', url: 'http://host', xtream: { username: 'u', password: 'p' },
  }]);
  vi.spyOn(StorageService, 'setParentalControl').mockImplementation(() => {});
  ParentalControlService.clearRules();
  vi.spyOn(catalog, 'loadVodCategories').mockResolvedValue(
    Array.from({ length: 1000 }, (_, i) => ({ id: String(i), name: 'Group ' + i })),
  );
  const load = vi.spyOn(catalog, 'loadVodStreams').mockResolvedValue(Array.from({ length: 1000 }, (_, i) => ({
    accountId: 'a1', streamId: String(i), categoryId: '0', name: 'Title ' + i,
    poster: '', rating: '', containerExtension: 'mp4',
  })));
  const root = document.createElement('div');
  document.body.appendChild(root);
  const view = new ParentalControls(root, () => {});
  Focus.setBase(() => view.focusScope);
  view.open();
  try {
    const groups = vi.spyOn(ParentalControlService, 'groupProtectedByKey');
    const suggestions = vi.spyOn(ParentalControlService, 'aiSuggestion');
    root.querySelector<HTMLElement>('[data-key="parental-kind:vod"]')!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(groups.mock.calls.length).toBeLessThan(200);
    expect(suggestions.mock.calls.length).toBeLessThan(200);
    groups.mockClear();
    const items = vi.spyOn(ParentalControlService, 'itemRuleByKey');
    root.querySelector<HTMLElement>('[data-parental-item="0"]')!.click();
    expect(root.querySelector('[data-parental-group="0"]')?.textContent).toContain('Partly locked');
    expect(root.querySelector('.parental-column-item')?.textContent).toContain('1 set separately');
    expect(items.mock.calls.length).toBeLessThan(200);
    expect(groups.mock.calls.length).toBeLessThan(200);

    load.mockRejectedValueOnce(new Error('offline'));
    root.querySelector<HTMLElement>('[data-parental-group="1"]')!.click();
    await vi.advanceTimersByTimeAsync(CONFIG.PARENTAL_ITEMS_DELAY_MS);
    expect(load).toHaveBeenLastCalledWith(expect.anything(), '1', expect.anything());
    expect(root.querySelector('.parental-column-item')?.textContent).not.toContain('1 set separately');
  } finally {
    view.close();
    ParentalControlService.reload();
  }
});

it('renders once per mounted VOD group step and loads only the final category', async () => {
  vi.useFakeTimers();
  document.elementFromPoint = () => null;
  vi.spyOn(StorageService, 'getPlaylists').mockReturnValue([{
    id: 'a1', name: 'Account', source: 'xtream', url: 'http://host', xtream: { username: 'u', password: 'p' },
  }]);
  vi.spyOn(catalog, 'loadVodCategories').mockResolvedValue(
    Array.from({ length: 50 }, (_, i) => ({ id: String(i), name: `Group ${i}` })),
  );
  const load = vi.spyOn(catalog, 'loadVodStreams').mockResolvedValue([]);
  const root = document.createElement('div');
  document.body.appendChild(root);
  const view = new ParentalControls(root, () => {});
  Focus.setBase(() => view.focusScope);
  view.open();
  root.querySelector<HTMLElement>('[data-key="parental-kind:vod"]')!.click();
  await vi.advanceTimersByTimeAsync(0);
  root.querySelector<HTMLElement>('[data-parental-group="1"]')!.click();
  await vi.advanceTimersByTimeAsync(0);
  load.mockClear();
  const rendered = vi.spyOn(Focus, 'afterMorph');
  const summaries = vi.spyOn(ParentalControlService, 'suggestionsRevision', 'get');
  for (let index = 2; index <= 15; index++) {
    rendered.mockClear();
    summaries.mockClear();
    view.handleAction('down');
    expect(summaries.mock.calls.length).toBeLessThan(10);
    expect(rendered.mock.calls.filter(([node]) => node === root)).toHaveLength(1);
    expect(root.querySelector('[data-parental-group].active.focused')?.getAttribute('data-parental-group')).toBe(String(index));
  }
  expect(root.querySelector('[data-parental-list="group"]')!.scrollTop).toBeGreaterThan(0);
  expect(load).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(CONFIG.PARENTAL_ITEMS_DELAY_MS);
  expect(load).toHaveBeenCalledOnce();
  expect(load.mock.calls[0][1]).toBe('15');
  view.close();
});
