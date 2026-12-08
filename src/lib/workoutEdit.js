/**
 * Vanuit een sessie de workout zelf aanpassen. De bron (`api`) wordt
 * meegegeven, zodat dit met de demo-bron te testen is.
 *
 * Belofte: behaalde resultaten verdwijnen nooit. Sets hangen aan sessie en
 * oefening, niet aan de workout; alleen het tonen hangt aan de workout. Daarom
 * wordt een oefening die uit de workout gaat, in elke sessie waarin ze gelogd
 * is een "extra" van die sessie -- zo blijft ze daar zichtbaar.
 */

const TARGET_FIELDS = [
  'target_sets', 'target_reps_min', 'target_reps_max', 'target_seconds', 'target_seconds_max', 'target_note',
];
const targetsOf = (row) => Object.fromEntries(TARGET_FIELDS.map((f) => [f, row[f] ?? null]));

/** Een extra oefening uit een sessie vast in de workout zetten, achteraan, met hetzelfde target. */
export async function addExtraToWorkout(api, { extra, templateId, templateRows }) {
  const position = Math.max(0, ...templateRows.map((r) => r.position ?? 0)) + 1;
  // De extra zelf blijft bewaard: de workout toont haar nu, en komt ze ooit
  // weer uit de workout, dan staat ze in deze sessie gewoon nog als extra.
  return api.addTemplateExercise({
    template_id: templateId, exercise_id: extra.exercise_id, position, ...targetsOf(extra),
  });
}

/**
 * Een oefening uit de workout halen. Ook een gekozen alternatief telt mee:
 * wie in een sessie naar het alternatief wisselde, houdt die sets ook in beeld.
 */
export async function removeFromWorkout(api, { row, alternativeId = null, templateId, sessions, logs }) {
  const ids = new Set([row.exercise_id, alternativeId].filter(Boolean));
  const ofTemplate = new Set(sessions.filter((s) => s.template_id === templateId).map((s) => s.id));
  const keep = new Map();
  for (const l of logs) {
    if (ids.has(l.exercise_id) && ofTemplate.has(l.session_id)) keep.set(`${l.session_id}|${l.exercise_id}`, l);
  }
  for (const l of keep.values()) {
    try {
      await api.addSessionExercise({ session_id: l.session_id, exercise_id: l.exercise_id, position: row.position ?? 0, ...targetsOf(row) });
    } catch (e) {
      if (!/al in deze sessie/.test(e.message)) throw e;
    }
  }
  await api.deleteTemplateExercise(row.id);
  return keep.size;
}

/** In hoeveel sessies deze oefening op "niet gedaan" stond. */
export function skipCount(logs, exerciseId) {
  const perSession = new Map();
  for (const l of logs) {
    if (l.exercise_id !== exerciseId) continue;
    perSession.set(l.session_id, (perSession.get(l.session_id) ?? true) && Boolean(l.skipped));
  }
  return [...perSession.values()].filter(Boolean).length;
}

/**
 * Een oefening in de workout vervangen door een andere uit de bibliotheek, op
 * dezelfde plek. Bestaat die al in je bibliotheek, dan dezelfde (de geschiedenis
 * loopt door); anders wordt ze aangemaakt. De oude oefening gaat eruit zoals bij
 * removeFromWorkout: haar resultaten blijven zichtbaar in hun sessies.
 */
export async function replaceInWorkout(api, { row, entry, existing, name, target, templateId, sessions, logs }) {
  const exercise = existing ?? await api.createExercise({
    name, muscle_groups: entry.muscles, equipment: entry.equipment, measure: entry.measure, catalog_key: entry.key,
  });
  await removeFromWorkout(api, { row, templateId, sessions, logs });
  return api.addTemplateExercise({ template_id: templateId, exercise_id: exercise.id, position: row.position ?? 0, ...target });
}
