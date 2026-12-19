import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { en } from '../src/translations/en.ts';
import { fr } from '../src/translations/fr.ts';
import { rw } from '../src/translations/rw.ts';
import { sw } from '../src/translations/sw.ts';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): Map<string, string> {
  const result = new Map<string, string>();
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [ck, cv] of flattenKeys(v as Record<string, unknown>, key)) {
        result.set(ck, cv);
      }
    } else {
      result.set(key, String(v ?? ''));
    }
  }
  return result;
}

describe('Translation Parity (en, rw, fr, sw)', () => {
  it('maintains identical non-empty keys across all four languages', () => {
    const base = flattenKeys(en as unknown as Record<string, unknown>);
    const baseKeys = [...base.keys()].sort();
    assert.ok(baseKeys.length > 1000);

    for (const [lang, dict] of [
      ['en', en],
      ['rw', rw],
      ['fr', fr],
      ['sw', sw],
    ] as const) {
      const current = flattenKeys(dict as unknown as Record<string, unknown>);
      assert.deepEqual(
        [...current.keys()].sort(),
        baseKeys,
        `Key mismatch in ${lang} translation`
      );
      for (const [k, val] of current) {
        assert.ok(val.trim().length > 0, `Empty translation value for ${lang}.${k}`);
      }
    }
  });
});
