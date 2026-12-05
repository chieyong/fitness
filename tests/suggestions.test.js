import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestionsFor } from '../src/lib/suggestions.js';
import { KNOWN_MUSCLES } from '../src/lib/muscleLabels.js';

test('voorstellen: hoofdspier eerst, hooguit vijf', () => {
  const s = suggestionsFor('calves');
  assert.ok(s.length > 0 && s.length <= 5);
  assert.ok(s.every((x) => x.muscles.includes('calves')));
  assert.equal(s[0].primary, true);
  const firstSecondary = s.findIndex((x) => !x.primary);
  if (firstSecondary >= 0) assert.ok(s.slice(firstSecondary).every((x) => !x.primary));
});

test('voor elke spier op het lichaam is er minstens één voorstel', () => {
  for (const m of KNOWN_MUSCLES) assert.ok(suggestionsFor(m).length > 0, m);
});
