import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage';

const previewMode = import.meta.env.VITE_PREVIEW_MODE === 'true';
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
};

if (Object.values(config).some((value) => !value)) {
  throw new Error('Firebase ayarları eksik. .env.local dosyasını kontrol et.');
}

const app = initializeApp(config);
export { app };
export const auth: Auth | null = previewMode ? null : getAuth(app);
export const db: Firestore | null = previewMode ? null : getFirestore(app);
export const storage: FirebaseStorage | null = previewMode ? null : getStorage(app);

if (auth && db && storage && import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
}
