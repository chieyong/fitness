/**
 * Echte gegevens in Firestore. Eén collectie per vroegere Supabase-tabel, met
 * dezelfde veldnamen; elk document draagt zijn id als document-id.
 *
 * Firestore kent geen joins en geen unieke sleutels. Daarom:
 * - koppelingen (oefening bij een schema) worden hier in de code samengevoegd;
 * - een set heeft als id `sessie_oefening_setnummer`, feedback en extra
 *   oefeningen `sessie_oefening` -- zo is "bijwerken of aanmaken" gewoon één
 *   document schrijven, en kan er nooit een dubbele rij ontstaan.
 * Sorteren gebeurt hier ook, zodat er geen samengestelde indexen nodig zijn.
 */
import {
  collection, doc, documentId, getDoc, getDocs, query, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { normalizeScheduleSettings, scheduleOptions } from '../scheduleSettings.js';
import { planNextSessions, sessionsToAutoClose } from '../schedule.js';

/** Hoeveel sessies er altijd vooruit klaar moeten staan. */
const HORIZON = 6;

/** Wat de database vroeger zelf invulde: elk veld bestaat, desnoods als null. */
const DEFAULTS = {
  exercises: {
    name: null, muscle_groups: [], video_urls: null, notes: null, equipment: null,
    measure: null, catalog_key: null, alternative_id: null, created_at: null,
  },
  workout_templates: { label: null, active: true, position: 0 },
  template_exercises: {
    template_id: null, exercise_id: null, position: 0, target_sets: null, target_reps_min: null,
    target_reps_max: null, target_seconds: null, target_seconds_max: null, target_note: null,
  },
  sessions: {
    template_id: null, planned_date: null, actual_date: null, cycle: null, notes: null, status: 'gepland',
  },
  exercise_logs: {
    session_id: null, exercise_id: null, set_number: null, reps: null, weight_kg: null,
    seconds: null, skipped: false, note: null, logged_at: null,
  },
  session_exercises: {
    session_id: null, exercise_id: null, position: 0, target_sets: null, target_reps_min: null,
    target_reps_max: null, target_seconds: null, target_seconds_max: null, target_note: null,
  },
  exercise_feedback: { session_id: null, exercise_id: null, rating: null, comment: null, updated_at: null },
};

export const logId = (sessionId, exerciseId, setNumber) => `${sessionId}_${exerciseId}_${setNumber}`;
export const pairId = (sessionId, exerciseId) => `${sessionId}_${exerciseId}`;

const now = () => new Date().toISOString();
const ref = (name, id) => doc(db, name, String(id));
const toRow = (snap) => ({ ...snap.data(), id: snap.id });
const byKey = (key) => (a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0);
const pick = (row, fields) => Object.fromEntries(fields.map((f) => [f, row[f] ?? null]));

/** Alle documenten van een collectie, eventueel met gelijkheidsfilters. */
async function list(name, filters = {}) {
  const clauses = Object.entries(filters).map(([field, value]) => where(field, '==', value));
  const snap = await getDocs(query(collection(db, name), ...clauses));
  return snap.docs.map(toRow);
}

/** Documenten waarvan `field` in `values` zit; Firestore wil hooguit 30 per keer. */
async function listIn(name, field, values) {
  const unique = [...new Set(values)];
  const chunks = [];
  for (let i = 0; i < unique.length; i += 30) chunks.push(unique.slice(i, i + 30));
  const key = field === 'id' ? documentId() : field;
  const parts = await Promise.all(chunks.map((c) => getDocs(query(collection(db, name), where(key, 'in', c)))));
  return parts.flatMap((snap) => snap.docs.map(toRow));
}

async function get(name, id) {
  const snap = await getDoc(ref(name, id));
  return snap.exists() ? toRow(snap) : null;
}

/** Nieuw document met de standaardwaarden; id optioneel (anders een nieuwe). */
async function insert(name, row, id) {
  const target = id ? ref(name, id) : doc(collection(db, name));
  const { id: _ignored, ...fields } = row;
  const data = { ...DEFAULTS[name], ...fields };
  await setDoc(target, data);
  return { ...data, id: target.id };
}

async function update(name, id, changes) {
  const { id: _ignored, ...fields } = changes;
  await updateDoc(ref(name, id), fields);
  return get(name, id);
}

/** Verwijdert documenten in porties van 450 (een batch mag er 500). */
async function removeAll(name, ids) {
  for (let i = 0; i < ids.length; i += 450) {
    const batch = writeBatch(db);
    for (const id of ids.slice(i, i + 450)) batch.delete(ref(name, id));
    await batch.commit();
  }
}

/** Sessies weg, met alles wat eraan hangt -- zoals de cascade in Postgres deed. */
async function deleteSessions(ids) {
  if (ids.length === 0) return;
  for (const name of ['exercise_logs', 'exercise_feedback', 'session_exercises']) {
    const rows = await listIn(name, 'session_id', ids);
    await removeAll(name, rows.map((r) => r.id));
  }
  await removeAll('sessions', ids);
}

/** Voegt bij elke rij `key` het bijbehorende document uit `name` toe, met alleen `fields`. */
async function attach(rows, foreignKey, key, name, fields) {
  const found = await listIn(name, 'id', rows.map((r) => r[foreignKey]).filter(Boolean));
  const byId = new Map(found.map((x) => [x.id, x]));
  return rows.map((r) => {
    const hit = byId.get(r[foreignKey]);
    return { ...r, [key]: hit ? pick(hit, fields) : null };
  });
}

const EXERCISE_FIELDS = ['id', 'name', 'muscle_groups', 'notes', 'video_urls', 'catalog_key'];
const LOG_FIELDS = ['id', 'session_id', 'exercise_id', 'set_number', 'reps', 'weight_kg', 'seconds', 'skipped', 'note'];

async function fetchTemplates() {
  return (await list('workout_templates', { active: true })).sort(byKey('position'));
}

async function fetchSessions() {
  return (await list('sessions')).sort(byKey('planned_date'));
}

/** Oefeningen van één schema, in de volgorde waarin ze gedaan worden. */
async function fetchTemplateExercises(templateId) {
  const rows = (await list('template_exercises', { template_id: templateId })).sort(byKey('position'));
  return attach(rows, 'exercise_id', 'exercise', 'exercises', EXERCISE_FIELDS);
}

/**
 * Zorgt dat er genoeg sessies vooruit gepland staan en geeft de volledige,
 * actuele lijst terug. Idempotent: staat het er al, dan schrijft dit niets.
 */
async function ensureUpcomingSessions(templates, sessions, today, settings) {
  const toCreate = planNextSessions(templates, sessions, today, HORIZON, scheduleOptions(settings));
  if (toCreate.length === 0) return sessions;
  for (const row of toCreate) await insert('sessions', row);
  return fetchSessions();
}

/** Extra oefeningen van één sessie. */
async function fetchSessionExercises(sessionId) {
  return (await list('session_exercises', { session_id: sessionId })).sort(byKey('position'));
}

/** Eenmalige extra oefening in een sessie; het workoutschema blijft zoals het is. */
async function addSessionExercise(row) {
  const id = pairId(row.session_id, row.exercise_id);
  if (await get('session_exercises', id)) throw new Error('Deze oefening staat al in deze sessie');
  return insert('session_exercises', row, id);
}

/** Extra oefening weer uit de sessie halen. */
async function deleteSessionExercise(id) {
  await removeAll('session_exercises', [id]);
  return [];
}

/** Alle gelogde sets van een reeks oefeningen — voedt ook "vorige keer". */
async function fetchLogsForExercises(exerciseIds) {
  if (exerciseIds.length === 0) return [];
  return (await listIn('exercise_logs', 'exercise_id', exerciseIds)).map((l) => pick(l, LOG_FIELDS));
}

/**
 * Schrijft één set weg. Het id (sessie, oefening, setnummer) zorgt dat een
 * tweede invoer dezelfde set bijwerkt in plaats van te verdubbelen.
 */
async function saveSet(row) {
  const id = logId(row.session_id, row.exercise_id, row.set_number);
  const existing = await get('exercise_logs', id);
  // logged_at = laatst bijgewerkt: daarop rondt closeStaleSessions een sessie af.
  return insert('exercise_logs', { ...existing, ...row, logged_at: now() }, id);
}

/** Wist één set (leeggemaakt veld). */
async function deleteSet(id) {
  await removeAll('exercise_logs', [id]);
  return [];
}

/** Markeert een oefening binnen een sessie als overgeslagen, of maakt dat ongedaan. */
async function setExerciseSkipped(sessionId, exerciseId, skipped) {
  const rows = await list('exercise_logs', { session_id: sessionId, exercise_id: exerciseId });
  await removeAll('exercise_logs', rows.map((r) => r.id));
  if (!skipped) return null;
  return saveSet({ session_id: sessionId, exercise_id: exerciseId, set_number: 1, skipped: true });
}

/** Rondt een sessie af of slaat 'm over; de datumlogica pakt daarna de volgende op. */
function closeSession(sessionId, { status, actualDate, notes }) {
  return update('sessions', sessionId, { status, actual_date: actualDate, notes: notes || null });
}

/**
 * Rondt open sessies af waarin op een eerdere dag iets gelogd of beoordeeld is,
 * maar die niemand met de knop heeft afgerond. Geeft het aantal terug.
 */
async function closeStaleSessions(today) {
  const open = await list('sessions', { status: 'gepland' });
  if (open.length === 0) return 0;
  const ids = open.map((x) => x.id);
  const logged = (await listIn('exercise_logs', 'session_id', ids)).filter((l) => !l.skipped);
  const rated = await listIn('exercise_feedback', 'session_id', ids);
  const activity = [
    ...logged.map((l) => ({ session_id: l.session_id, at: l.logged_at })),
    ...rated.map((f) => ({ session_id: f.session_id, at: f.updated_at })),
  ];
  const stale = sessionsToAutoClose(open, activity, today);
  for (const { id, actualDate } of stale) {
    await update('sessions', id, { status: 'voltooid', actual_date: actualDate });
  }
  return stale.length;
}

/** Zet een afgeronde sessie weer open; ze blijft op de dag waarop ze gedaan is. */
function reopenSession(sessionId) {
  return update('sessions', sessionId, { status: 'gepland' });
}

/**
 * Een training die je vergat in te vullen alsnog op een eerdere dag zetten. Ze
 * blijft open (invulbaar) op die dag, en schuift dus niet meer door.
 */
function logSessionOnDate(sessionId, date) {
  return update('sessions', sessionId, { status: 'gepland', actual_date: date });
}

/** Opmerking bij de hele sessie. */
function saveSessionNote(sessionId, notes) {
  return update('sessions', sessionId, { notes: notes || null });
}

/** Eén oefening uit de bibliotheek. */
async function fetchExercise(id) {
  const e = await get('exercises', id);
  return e ? pick(e, ['id', 'name', 'muscle_groups', 'notes', 'catalog_key']) : null;
}

/** In welke schema's een oefening voorkomt, met het target per schema. */
async function fetchExerciseTemplates(exerciseId) {
  const rows = await list('template_exercises', { exercise_id: exerciseId });
  return attach(rows, 'template_id', 'template', 'workout_templates', ['id', 'label', 'position']);
}

/** Alle oefeningen die in een schema voorkomen, voor het voortgangsoverzicht. */
async function fetchAllTemplateExercises() {
  const rows = (await list('template_exercises'))
    .sort(byKey('position'))
    .map((r) => pick(r, ['exercise_id', 'position', 'template_id']));
  return attach(rows, 'exercise_id', 'exercise', 'exercises', ['id', 'name', 'muscle_groups', 'catalog_key']);
}

/** Alle oefeningen uit de bibliotheek. */
async function fetchAllExercises() {
  return (await list('exercises')).map((e) => ({ ...DEFAULTS.exercises, ...e })).sort(byKey('name'));
}

/** Alle gelogde sets — basis voor de spiergroep-aggregatie. */
async function fetchAllLogs() {
  return (await list('exercise_logs')).map((l) => pick(l, LOG_FIELDS.filter((f) => f !== 'note')));
}

/** Nieuwe oefening in de bibliotheek. */
function createExercise(row) {
  return insert('exercises', { ...row, created_at: now() });
}

/** Oefening aan een workout koppelen. */
function addTemplateExercise(row) {
  return insert('template_exercises', row);
}

/** Target van een koppeling wijzigen. */
function updateTemplateExercise(id, changes) {
  return update('template_exercises', id, changes);
}

/** Oefening uit een workout halen. De oefening en haar logs blijven bestaan. */
async function deleteTemplateExercise(id) {
  await removeAll('template_exercises', [id]);
  return [];
}

/** Nieuwe volgorde binnen een workout: [{ id, position }]. */
async function updateTemplateExercisePositions(changes) {
  const batch = writeBatch(db);
  for (const { id, position } of changes) batch.update(ref('template_exercises', id), { position });
  await batch.commit();
  return changes;
}

/** Nieuwe workout. */
function createTemplate({ label, position }) {
  return insert('workout_templates', { label, position, active: true });
}

function renameTemplate(id, label) {
  return update('workout_templates', id, { label });
}

/**
 * Workout verwijderen = archiveren. Afgeronde trainingen blijven bewaard; alleen
 * de nog geplande sessies van deze workout vervallen, zodat de planning opnieuw
 * rond de overgebleven workouts roteert.
 */
async function archiveTemplate(id) {
  const planned = await list('sessions', { template_id: id, status: 'gepland' });
  await deleteSessions(planned.map((s) => s.id));
  return update('workout_templates', id, { active: false });
}

/** Sterren en opmerkingen bij een reeks oefeningen. */
async function fetchFeedbackForExercises(exerciseIds) {
  if (exerciseIds.length === 0) return [];
  return (await listIn('exercise_feedback', 'exercise_id', exerciseIds))
    .map((f) => pick(f, ['id', 'session_id', 'exercise_id', 'rating', 'comment']));
}

/** Hoe het ging bij één oefening in één sessie; één document per combinatie. */
async function saveFeedback({ session_id, exercise_id, rating, comment }) {
  const text = String(comment ?? '').trim();
  const saved = await insert('exercise_feedback', {
    session_id, exercise_id, rating: rating ?? null, comment: text || null, updated_at: now(),
  }, pairId(session_id, exercise_id));
  return pick(saved, ['id', 'session_id', 'exercise_id', 'rating', 'comment']);
}

/** Een oefening zelf aanpassen, bijvoorbeeld haar video's. */
function updateExercise(id, changes) {
  return update('exercises', id, changes);
}

/** Trainingsdagen en volgorde; de standaard als er nog niets bewaard is. */
async function fetchScheduleSettings() {
  return normalizeScheduleSettings(await get('schedule_settings', '1'));
}

async function saveScheduleSettings(settings) {
  const clean = normalizeScheduleSettings(settings);
  await setDoc(ref('schedule_settings', '1'), { ...clean, updated_at: now() });
  return clean;
}

/**
 * Na een andere planning: geplande trainingen vanaf vandaag opnieuw indelen.
 * Trainingen waarin al iets gelogd, beoordeeld of extra toegevoegd is, blijven altijd staan.
 */
async function replanUpcoming(today) {
  const open = (await list('sessions', { status: 'gepland' })).filter((s) => s.planned_date >= today);
  if (open.length === 0) return 0;
  const ids = open.map((x) => x.id);
  const busy = await Promise.all(
    ['exercise_logs', 'exercise_feedback', 'session_exercises'].map((name) => listIn(name, 'session_id', ids)),
  );
  const keep = new Set(busy.flat().map((x) => x.session_id));
  const remove = ids.filter((id) => !keep.has(id));
  await removeAll('sessions', remove);
  return remove.length;
}

/** Echte gegevens, voor de ingelogde eigenaar. */
export const firebaseSource = {
  fetchScheduleSettings,
  saveScheduleSettings,
  replanUpcoming,
  fetchFeedbackForExercises,
  saveFeedback,
  updateExercise,
  createExercise,
  addTemplateExercise,
  updateTemplateExercise,
  deleteTemplateExercise,
  updateTemplateExercisePositions,
  createTemplate,
  renameTemplate,
  archiveTemplate,
  fetchTemplates,
  fetchSessions,
  fetchTemplateExercises,
  fetchSessionExercises,
  addSessionExercise,
  deleteSessionExercise,
  ensureUpcomingSessions,
  fetchLogsForExercises,
  saveSet,
  deleteSet,
  setExerciseSkipped,
  closeSession,
  closeStaleSessions,
  reopenSession,
  logSessionOnDate,
  saveSessionNote,
  fetchExercise,
  fetchExerciseTemplates,
  fetchAllTemplateExercises,
  fetchAllExercises,
  fetchAllLogs,
};
