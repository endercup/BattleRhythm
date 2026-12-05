import assert from 'node:assert/strict';
import { MESSAGES, t, type Locale, type TranslationKey } from '../src/web/i18n.ts';

Deno.test('i18n: en, zh-TW, and zh-CN dictionaries have identical complete keys', () => {
  const locales: Locale[] = ['en', 'zh-TW', 'zh-CN'];
  const enKeys = Object.keys(MESSAGES.en).sort() as TranslationKey[];

  for (const loc of locales) {
    const keys = Object.keys(MESSAGES[loc]).sort();
    assert.deepEqual(keys, enKeys, `Locale ${loc} key mismatch`);

    for (const k of enKeys) {
      const val = MESSAGES[loc][k];
      assert.ok(typeof val === 'string' && val.trim().length > 0, `Empty translation for ${loc}.${k}`);
    }
  }

  assert.ok(t('zh-TW', 'btn_start_battle').includes('開始'));
  assert.ok(t('zh-CN', 'btn_start_battle').includes('开始'));
  assert.equal(t('en', 'btn_start_battle'), 'START BATTLE');
});
