/**
 * Inloggen met Google via Firebase, en de vraag die erop volgt: mag deze
 * gebruiker de echte gegevens zien? Dat beslissen de Firestore-regels (staat
 * het adres in `owners`?), niet de app -- de app volgt alleen het antwoord.
 */
import {
  GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, isConfigured } from './firebase.js';

/**
 * Wat de app laat zien, afgeleid uit wat er bekend is. Puur, zodat elke tak
 * te testen is. Bij twijfel altijd demo: liever te weinig tonen dan te veel.
 */
export function accessFor({ configured, session, owner, error }) {
  const email = session?.user?.email ?? null;
  if (!configured) return { mode: 'demo', reason: 'niet-geconfigureerd', email: null };
  if (!session) return { mode: 'demo', reason: 'niet-ingelogd', email: null };
  if (error) return { mode: 'demo', reason: 'controle-mislukt', email };
  if (owner !== true) return { mode: 'demo', reason: 'geen-toegang', email };
  return { mode: 'owner', reason: null, email };
}

export async function resolveAccess() {
  if (!isConfigured) return accessFor({ configured: false });

  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user?.email) return accessFor({ configured: true, session: null });

  const session = { user: { email: user.email } };
  try {
    // De regels laten je alleen je eigen eigenaarsdocument lezen.
    const snap = await getDoc(doc(db, 'owners', user.email.toLowerCase()));
    return accessFor({ configured: true, session, owner: snap.exists() });
  } catch (error) {
    return accessFor({ configured: true, session, error });
  }
}

/** Geeft { error } terug, net als voorheen; null als het gelukt is. */
export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(auth, provider);
    return { error: null };
  } catch (error) {
    // Popup geblokkeerd (bijv. als geïnstalleerde app): dan via een redirect.
    if (error?.code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, provider);
      return { error: null };
    }
    if (error?.code === 'auth/popup-closed-by-user' || error?.code === 'auth/cancelled-popup-request') {
      return { error: null };
    }
    return { error };
  }
}

export function signOut() {
  return firebaseSignOut(auth);
}

/** Luistert naar in- en uitloggen; geeft een functie terug om te stoppen. */
export function onAuthChange(callback) {
  if (!isConfigured) return () => {};
  let first = true;
  return onAuthStateChanged(auth, () => {
    // De eerste melding is de begintoestand; die controleert App al zelf.
    if (first) { first = false; return; }
    callback();
  });
}
