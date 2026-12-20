import { initializeApp, getApps } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';

/**
 * User-supplied Firebase Web SDK config for ENDERRA (project: rlai-69338).
 * Note: Firebase web configs are public project identifiers — real security
 * is enforced by Firestore Security Rules and our server-authoritative /api/* routes
 * for credits, daily refills, and BYOK secrets.
 */
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyBRKTGz2o4LUg-cx4nNUVxYOIk5s4zNY2s',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'rlai-69338.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'rlai-69338',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'rlai-69338.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '25759083192',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:25759083192:web:c6a8cca46ef236d820a24d',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-76NDXRDZHX',
};

let initialized = false;
export function getFirebaseHandles() {
  try {
    const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    initialized = true;
    return {
      app,
      auth: getAuth(app),
      db: getFirestore(app),
      projectId: firebaseConfig.projectId,
      initialized,
    };
  } catch {
    return {
      app: null,
      auth: null,
      db: null,
      projectId: firebaseConfig.projectId,
      initialized: false,
    };
  }
}
