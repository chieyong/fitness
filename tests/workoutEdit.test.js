import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSource } from '../src/lib/sources/demo.js';
import { addExtraToWorkout, removeFromWorkout } from '../src/lib/workoutEdit.js';
import { extraItems } from '../src/lib/sessionExtras.js';

const today = '2026-09-13';

test('extra oefening vast in de workout zetten, achteraan en met haar target', async () => {
  const src = createDemoSource({ today });
  const [session] = (await src.fetchSessions()).filter((s) => s.template_id === 'demo-tpl-0');
  const rows = await src.fetchTemplateExercises('demo-tpl-0');
  const inWorkout = new Set(rows.map((r) => r.exercise_id));
  const other = (await src.fetchAllExercises()).find((e) => !inWorkout.has(e.id));
  const extra = await src.addSessionExercise({ session_id: session.id, exercise_id: other.id, target_sets: 2, target_reps_min: 12 });

  await addExtraToWorkout(src, { extra, templateId: 'demo-tpl-0', templateRows: rows });
  const after = await src.fetchTemplateExercises('demo-tpl-0');
  assert.equal(after.length, rows.length + 1);
  assert.equal(after.at(-1).exercise_id, other.id);
  assert.equal(after.at(-1).target_sets, 2);
  assert.equal(after.at(-1).target_reps_min, 12);
  // Niet dubbel in de sessie: de extra valt weg achter de workout-oefening.
  const byId = new Map((await src.fetchAllExercises()).map((e) => [e.id, e]));
  assert.equal(extraItems(await src.fetchSessionExercises(session.id), byId, after).length, 0);
});

test('uit de workout halen: sets blijven, en blijven zichtbaar in hun sessies', async () => {
  const src = createDemoSource({ today });
  const sessions = await src.fetchSessions();
  const [row] = await src.fetchTemplateExercises('demo-tpl-0');
  const logs = await src.fetchAllLogs();
  const logged = new Set(logs.filter((l) => l.exercise_id === row.exercise_id
    && sessions.find((s) => s.id === l.session_id)?.template_id === 'demo-tpl-0').map((l) => l.session_id));
  assert.ok(logged.size > 0);

  await removeFromWorkout(src, { row, templateId: 'demo-tpl-0', sessions, logs });
  assert.ok(!(await src.fetchTemplateExercises('demo-tpl-0')).some((r) => r.id === row.id));
  assert.equal((await src.fetchAllLogs()).filter((l) => l.exercise_id === row.exercise_id).length,
    logs.filter((l) => l.exercise_id === row.exercise_id).length);
  for (const id of logged) {
    const extras = await src.fetchSessionExercises(id);
    assert.ok(extras.some((x) => x.exercise_id === row.exercise_id), id);
  }
});
