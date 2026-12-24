import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage } from '../../test/fakeStorage';
import { exportKeys, forgetSettings, getSettings, parseExportedKeys, reloadSettings, updateSettings } from './settings';

const KEY = 'setlistify:settings';
const login = { accessToken: 'a', refreshToken: 'r', expiresAt: 1, approvedAt: 1, accountName: 'Sam' };

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage());
  vi.stubGlobal('sessionStorage', fakeStorage());
  reloadSettings();
});

describe('settings', () => {
  it('survives a reload', () => {
    updateSettings({ setlistfmKey: 'k' });
    expect(reloadSettings()).toMatchObject({ setlistfmKey: 'k', remember: true });
  });

  it('keeps settings out of localStorage when not remembering', () => {
    updateSettings({ setlistfmKey: 'k' });
    updateSettings({ remember: false });
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(reloadSettings()).toMatchObject({ setlistfmKey: 'k', remember: false });
  });

  it('drops the Spotify login when the client ID changes', () => {
    updateSettings({ spotifyClientId: 'one', spotify: login });
    updateSettings({ spotifyClientId: 'one' });
    expect(getSettings().spotify).toEqual(login);
    updateSettings({ spotifyClientId: 'two' });
    expect(getSettings().spotify).toBeNull();
  });

  it('forgets everything', () => {
    updateSettings({ setlistfmKey: 'k', spotify: login });
    forgetSettings();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(getSettings()).toMatchObject({ setlistfmKey: '', spotify: null });
  });

  it('exports keys without the login, and reads them back', () => {
    updateSettings({ spotifyClientId: 'id', setlistfmKey: 'k', spotify: { ...login, refreshToken: 'private' } });
    expect(exportKeys()).not.toContain('private');
    expect(parseExportedKeys(exportKeys())).toEqual({ spotifyClientId: 'id', setlistfmKey: 'k' });
  });

  it.each(['', 'nope', '{}', '[]', 'null'])('rejects %j as an import', (text) => {
    expect(() => parseExportedKeys(text)).toThrow("isn't a Setlistify settings file");
  });

  it('starts fresh when stored data is damaged', () => {
    localStorage.setItem(KEY, '{broken');
    expect(reloadSettings().setlistfmKey).toBe('');
  });
});
