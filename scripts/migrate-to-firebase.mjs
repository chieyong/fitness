/**
 * Zet alle gegevens eenmalig over van Supabase naar Firestore.
 * Draaien met: npm run migrate            (proefdraai: telt alleen)
 *              npm run migrate -- --write (schrijft echt)
 *
 * Nodig in .env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * GOOGLE_APPLICATION_CREDENTIALS (pad naar service-account-JSON van Firebase)
 * en OWNER_EMAIL (wordt eigenaar in Firestore).
 *
 * Id's blijven gelijk, zodat alle verwijzingen kloppen. Alleen sets, feedback en
 * extra oefeningen krijgen een id uit hun sleutel (zie sources/firebase.js).
 * Opnieuw draaien is veilig: het overschrijft dezelfde documenten.
 */
import { readFileSync } from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const write = process.argv.includes('--write');
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GOOGLE_APPLICATION_CREDENTIALS, OWNER_EMAIL } = process.env;
for (const [k, v] of Object.entries({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GOOGLE_APPLICATION_CREDENTIALS, OWNER_EMAIL })) {
  if (!v) { console.error(`Ontbreekt in .env: ${k}`); process.exit(1); }
}

/** Een hele tabel via de REST-API van Supabase, in pagina's van 1000. */
async function table(name) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${name}?select=*`, {
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        Range: `${from}-${from + 999}`,
      },
    });
    if (res.status === 404) return rows; // tabel bestaat niet (migratie nooit gedraaid)
    if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

const idFor = {
  exercise_logs: (r) => `${r.session_id}_${r.exercise_id}_${r.set_number}`,
  exercise_feedback: (r) => `${r.session_id}_${r.exercise_id}`,
  session_exercises: (r) => `${r.session_id}_${r.exercise_id}`,
};

const TABLES = [
  'exercises', 'workout_templates', 'template_exercises', 'sessions',
  'session_exercises', 'exercise_logs', 'exercise_feedback', 'schedule_settings',
];

const app = initializeApp({ credential: cert(JSON.parse(readFileSync(GOOGLE_APPLICATION_CREDENTIALS, 'utf8'))) });
const db = getFirestore(app);

console.log(write ? '\nOverzetten naar Firestore…\n' : '\nProefdraai (niets geschreven). Echt: npm run migrate -- --write\n');

for (const name of TABLES) {
  const rows = await table(name);
  console.log(`  ${name.padEnd(20)} ${rows.length}`);
  if (!write) continue;
  for (let i = 0; i < rows.length; i += 450) {
    const batch = db.batch();
    for (const row of rows.slice(i, i + 450)) {
      const id = String(idFor[name]?.(row) ?? row.id);
      const { id: _old, ...fields } = row;
      // Postgres "numeric" kan als tekst binnenkomen; Firestore wil een getal.
      if (fields.weight_kg != null) fields.weight_kg = Number(fields.weight_kg);
      batch.set(db.collection(name).doc(id), fields);
    }
    await batch.commit();
  }
}

if (write) {
  await db.collection('owners').doc(OWNER_EMAIL.trim().toLowerCase()).set({ added_at: new Date().toISOString() });
  console.log(`\n  eigenaar: ${OWNER_EMAIL}\n\nKlaar.\n`);
}
