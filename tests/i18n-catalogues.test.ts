// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WEAPON_ORDER, WEAPONS } from '../src/core/weapons';
import { LANGUAGES, missingKeys, setLanguage, t, type TextKey } from '../src/ui/i18n';
import { weaponBlurb, weaponName } from '../src/ui/i18nWeapons';

/** The English catalogue is not exported; asking what is missing walks every one of its keys. */
function allKeys(): TextKey[] {
  const spy = vi.spyOn(Object, 'keys');
  missingKeys('en');
  const keys = spy.mock.results.map((r) => r.value as string[]).find((list) => list.includes('title.tagline')) as TextKey[];
  spy.mockRestore();
  return keys;
}

beforeAll(() => {
  vi.stubGlobal('document', { documentElement: { lang: 'en' } });
});
afterAll(() => {
  setLanguage('en');
  vi.unstubAllGlobals();
});

describe.each(LANGUAGES.map((l) => l.value))('the %s catalogue', (lang) => {
  it('has words for every key', () => {
    const keys = allKeys();
    expect(keys.length).toBeGreaterThan(200);
    setLanguage(lang);
    expect(keys.filter((key) => t(key).trim() === '')).toEqual([]);
  });

  it('names and describes every weapon', () => {
    setLanguage(lang);
    expect(WEAPON_ORDER.filter((id) => weaponName(id).trim() === '' || weaponBlurb(id).trim() === '')).toEqual([]);
    // Several names are the same in two languages; a description never is, unless it fell back to English.
    const untranslated = WEAPON_ORDER.filter((id) => weaponBlurb(id) === WEAPONS[id].blurb);
    expect(untranslated).toEqual(lang === 'en' ? [...WEAPON_ORDER] : []);
  });
});
