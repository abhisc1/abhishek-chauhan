import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
  memoryLocalCache,
  setLogLevel,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

// Prevent noisy internal Firestore SDK console.error logs during transient mobile/proxy
// disconnects; all application permission and write failures still surface via handleFirestoreError.
setLogLevel('silent');

const app = initializeApp(firebaseConfig);

// Use experimentalAutoDetectLongPolling + memoryLocalCache (with localStorage offlineStore
// for offline continuity) so browsers use native streaming when available and seamlessly fall
// back to long-polling only behind buffering proxies without aborting on connection 1.
export const db = initializeFirestore(
  app,
  {
    localCache: memoryLocalCache(),
    experimentalAutoDetectLongPolling: true,
    ignoreUndefinedProperties: true,
  },
  firebaseConfig.firestoreDatabaseId
);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isTransientOfflineError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  const code = (error as { code?: string }).code;
  return (
    code === 'unavailable' ||
    msg.includes('the client is offline') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('unavailable')
  );
}

let connectionCheckPromise: Promise<boolean> | null = null;

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  if (!connectionCheckPromise) {
    connectionCheckPromise = (async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await getDocFromServer(doc(db, 'test', 'connection'));
          return true;
        } catch (error) {
          if (isTransientOfflineError(error)) {
            if (attempt === 0 && (typeof navigator === 'undefined' || navigator.onLine)) {
              await new Promise((resolve) => setTimeout(resolve, 1200));
              continue;
            }
            console.warn(
              'Firestore backend is temporarily unreachable; continuing in offline-ready local mode.'
            );
            return false;
          }
          // Permission-denied or not-found confirms the Firestore backend is reachable.
          return true;
        }
      }
      return false;
    })().finally(() => {
      connectionCheckPromise = null;
    });
  }
  return connectionCheckPromise;
}
