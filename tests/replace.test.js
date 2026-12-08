import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../src/data/catalog.js';
import { replacementsFor } from '../src/lib/alternatives.js';
import { replaceInWorkout, skipCount } from '../src/lib/workoutEdit.js';
import { createDemoSource } from '../src/lib/sources/demo.js';

const today = '2026-09-13';
const bench = { id: 'x', name: 'Bankdrukken', muscle_groups: ['chest', 'triceps', 'front-deltoids'] };

test('vervangers delen een hoofdspier en volgen het materiaal', () => {
  const all = replacementsFor(bench, { catalog: CATALOG });
  assert.ok(all.length > 0 && all.length <= 6);
  assert.ok(!all.some((e) => e.name === 'Bankdrukken'));
  assert.ok(all.every((e) => e.muscles.includes('chest')), all.map((e) => e.name).join(', '));
  for (const equipment of ['losse-gewichten', 'machine', 'zonder']) {
    const some = replacementsFor(bench, { catalog: CATALOG, equipment });
    assert.ok(some.length > 0, equipment);
    assert.ok(some.every((e) => e.equipment === equipment));
  }
});

test('niet gedaan tellen per sessie', () => {
  const logs = [
    { session_id: 'a', exercise_id: 'e', skipped: true },
    { session_id: 'b', exercise_id: 'e', skipped: false },
    { session_id: 'c', exercise_id: 'e', skipped: true },
    { session_id: 'c', exercise_id: 'f', skipped: true },
  ];
  assert.equal(skipCount(logs, 'e'), 2);
});

test('vervangen: nieuwe oefening op dezelfde plek, oude resultaten blijven', async () => {
  const src = createDemoSource({ today });
  const sessions = await src.fetchSessions();
  const logs = await src.fetchAllLogs();
  const [row] = await src.fetchTemplateExercises('demo-tpl-0');
  const entry = CATALOG.find((c) => c.key === 'push-ups');

  await replaceInWorkout(src, {
    row, entry, existing: null, name: entry.name, target: { target_sets: 3, target_reps_min: 10 },
    templateId: 'demo-tpl-0', sessions, logs,
  });
  const after = await src.fetchTemplateExercises('demo-tpl-0');
  assert.equal(after[0].exercise.name, 'Push-ups');
  assert.equal(after[0].position, row.position);
  assert.ok(!after.some((r) => r.exercise_id === row.exercise_id));
  assert.equal((await src.fetchAllLogs()).filter((l) => l.exercise_id === row.exercise_id).length,
    logs.filter((l) => l.exercise_id === row.exercise_id).length);
});
