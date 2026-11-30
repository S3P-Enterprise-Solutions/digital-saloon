import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app'
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth'
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions'
import type { Messaging } from 'firebase/messaging'
import type { FirebaseStorage } from 'firebase/storage'

import { demoProjectId, emulatorHost, emulatorPorts, functionsRegion } from './data/emulatorPorts'

function readConfig(): FirebaseOptions {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? 'demo-api-key',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? `${demoProjectId}.firebaseapp.com`,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? demoProjectId,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? `${demoProjectId}.appspot.com`,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '0',
    appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '1:0:web:demo',
  }
}

/** True for `pnpm dev:local`; never set this for production builds. */
export const usesEmulators: boolean = import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true'

function createFirestore(app: FirebaseApp): Firestore {
  if (usesEmulators || typeof window === 'undefined' || !('indexedDB' in window)) {
    return getFirestore(app)
  }
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    })
  } catch {
    return getFirestore(app)
  }
}

export const firebaseApp: FirebaseApp = initializeApp(readConfig())
export const firebaseAuth: Auth = getAuth(firebaseApp)
export const firestore: Firestore = createFirestore(firebaseApp)
export const firebaseFunctions: Functions = getFunctions(firebaseApp, functionsRegion)

let storagePromise: Promise<FirebaseStorage> | null = null

/** Lazily loads the Firebase Storage SDK so customer visitors never download it. */
export function getFirebaseStorage(): Promise<FirebaseStorage> {
  if (!storagePromise) {
    storagePromise = import('firebase/storage').then(({ connectStorageEmulator, getStorage }) => {
      const storage = getStorage(firebaseApp)
      if (usesEmulators) {
        connectStorageEmulator(storage, emulatorHost, emulatorPorts.storage)
      }
      return storage
    })
  }
  return storagePromise
}

/** Public Web Push VAPID key (Firebase Console -> Cloud Messaging -> Web Push certificates). */
export const firebaseVapidKey: string = (import.meta.env.VITE_FIREBASE_VAPID_KEY ?? '').trim()

let messagingPromise: Promise<Messaging | null> | null = null

/** Lazily loads Firebase Messaging only for authenticated staff browsers that support Web Push. */
export function getFirebaseMessaging(): Promise<Messaging | null> {
  if (!messagingPromise) {
    messagingPromise = import('firebase/messaging')
      .then(async ({ getMessaging, isSupported }) => {
        const supported = await isSupported()
        if (!supported) return null
        return getMessaging(firebaseApp)
      })
      .catch(() => null)
  }
  return messagingPromise
}

if (usesEmulators) {
  connectAuthEmulator(firebaseAuth, `http://${emulatorHost}:${emulatorPorts.auth}`, {
    disableWarnings: true,
  })
  connectFirestoreEmulator(firestore, emulatorHost, emulatorPorts.firestore)
  connectFunctionsEmulator(firebaseFunctions, emulatorHost, emulatorPorts.functions)
}
