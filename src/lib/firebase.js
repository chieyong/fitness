import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';

// In de browser levert Vite import.meta.env; onder Node (tests) valt dit terug
// op process.env, zodat dezelfde datalaag buiten de app importeerbaar blijft.
const env = import.meta.env ?? process.env;

const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

/** Zonder .env draait de app in demo, maar hij moet dat wel netjes kunnen zeggen. */
export const isConfigured = Boolean(config.apiKey && config.projectId);

const app = isConfigured ? initializeApp(config) : null;

export const auth = app ? getAuth(app) : null;
// Lege velden die als undefined binnenkomen gewoon overslaan in plaats van te weigeren.
export const db = app ? initializeFirestore(app, { ignoreUndefinedProperties: true }) : null;
