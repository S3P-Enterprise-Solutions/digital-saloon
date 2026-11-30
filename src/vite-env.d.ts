/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_USE_FIREBASE_EMULATORS?: string
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
  readonly VITE_FIREBASE_VAPID_KEY?: string
  /** Deployment surface mode: `'customer'`, `'admin'`, or `'all'` (default for local dev/E2E). */
  readonly VITE_APP_MODE?: string
  /** E2E-only override for Employee Management (brand flag remains source of truth in deploys). */
  readonly VITE_EMPLOYEE_MANAGEMENT_ENABLED?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
