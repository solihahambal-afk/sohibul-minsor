import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cert,
  getApp as getAdminApp,
  getApps as getAdminApps,
  initializeApp as initializeAdminApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth as getFirebaseAdminAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore as getFirebaseAdminFirestore, type Firestore } from 'firebase-admin/firestore';
import bundledFirebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

export interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
  apiKey?: string;
}

export interface ParsedServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export class FirebaseAdminConfigError extends Error {
  readonly code = 'FIREBASE_ADMIN_CONFIG_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'FirebaseAdminConfigError';
  }
}

export const DEFAULT_FIREBASE_CONFIG: FirebaseAppletConfig = {
  projectId: bundledFirebaseConfig.projectId || 'sohibul-minsor-classic',
  firestoreDatabaseId:
    bundledFirebaseConfig.firestoreDatabaseId ||
    'ai-studio-sohibulminsorcla-fa50c062-0168-452c-8692-fd3e5b9caf23',
  apiKey: bundledFirebaseConfig.apiKey,
};

export function loadFirebaseConfig(cwd: string = process.cwd()): FirebaseAppletConfig {
  const candidates = [path.join(cwd, 'firebase-applet-config.json')];
  try {
    const moduleDir = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(path.resolve(moduleDir, '..', 'firebase-applet-config.json'));
  } catch {
    // Ignore when import.meta.url is not a file URL (e.g. CJS bundle).
  }
  if (typeof __dirname !== 'undefined') {
    candidates.push(path.resolve(__dirname, '..', 'firebase-applet-config.json'));
  }
  for (const configPath of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
      return { ...DEFAULT_FIREBASE_CONFIG, ...parsed };
    } catch {
      // Try next candidate path.
    }
  }
  return { ...DEFAULT_FIREBASE_CONFIG };
}

/**
 * Safely parses and validates the Firebase service account JSON string from
 * `process.env.FIREBASE_SERVICE_ACCOUNT_JSON` without leaking secret values in errors.
 */
export function parseServiceAccountJson(
  rawJson: string | undefined,
  expectedProjectId?: string
): ParsedServiceAccount {
  const trimmed = typeof rawJson === 'string' ? rawJson.trim() : '';
  if (!trimmed) {
    throw new FirebaseAdminConfigError('FIREBASE_SERVICE_ACCOUNT_JSON environment variable is not set.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new FirebaseAdminConfigError('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new FirebaseAdminConfigError('FIREBASE_SERVICE_ACCOUNT_JSON must be a JSON object.');
  }

  const record = parsed as Record<string, unknown>;
  const projectId = String(record.project_id ?? record.projectId ?? '').trim();
  const clientEmail = String(record.client_email ?? record.clientEmail ?? '').trim();
  const rawPrivateKey = String(record.private_key ?? record.privateKey ?? '').trim();
  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');

  const missing: string[] = [];
  if (!projectId) missing.push('project_id');
  if (!clientEmail) missing.push('client_email');
  if (!privateKey) missing.push('private_key');
  if (missing.length > 0) {
    throw new FirebaseAdminConfigError(
      `FIREBASE_SERVICE_ACCOUNT_JSON is missing required field(s): ${missing.join(', ')}.`
    );
  }

  if (!clientEmail.includes('@')) {
    throw new FirebaseAdminConfigError('FIREBASE_SERVICE_ACCOUNT_JSON contains an invalid client_email.');
  }

  if (!privateKey.includes('-----BEGIN') || !privateKey.includes('PRIVATE KEY-----')) {
    throw new FirebaseAdminConfigError('FIREBASE_SERVICE_ACCOUNT_JSON contains an invalid private_key.');
  }

  if (expectedProjectId && projectId !== expectedProjectId) {
    throw new FirebaseAdminConfigError(
      `FIREBASE_SERVICE_ACCOUNT_JSON project_id does not match configured Firebase project (${expectedProjectId}).`
    );
  }

  return { projectId, clientEmail, privateKey };
}

export function getOrInitializeAdminApp(
  env: NodeJS.ProcessEnv = process.env,
  firebaseConfig: FirebaseAppletConfig = loadFirebaseConfig()
): App {
  if (getAdminApps().length > 0) {
    return getAdminApp();
  }

  const configuredProjectId = firebaseConfig.projectId?.trim();
  const rawServiceAccount = env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (rawServiceAccount && rawServiceAccount.trim().length > 0) {
    const validated = parseServiceAccountJson(rawServiceAccount, configuredProjectId);
    const serviceAccount: ServiceAccount = {
      projectId: validated.projectId,
      clientEmail: validated.clientEmail,
      privateKey: validated.privateKey,
    };
    return initializeAdminApp({
      credential: cert(serviceAccount),
      projectId: validated.projectId,
    });
  }

  if (env.VERCEL) {
    throw new FirebaseAdminConfigError('FIREBASE_SERVICE_ACCOUNT_JSON must be configured in Vercel environment variables.');
  }

  if (!configuredProjectId) {
    throw new FirebaseAdminConfigError('Firebase projectId is missing in firebase-applet-config.json.');
  }

  // Fallback to Application Default Credentials in Google Cloud / preview environments.
  return initializeAdminApp({ projectId: configuredProjectId });
}

export function getAdminServices(
  env: NodeJS.ProcessEnv = process.env,
  firebaseConfig: FirebaseAppletConfig = loadFirebaseConfig()
): { auth: Auth; db: Firestore } {
  const adminApp = getOrInitializeAdminApp(env, firebaseConfig);
  const rawDatabaseId = (env.FIRESTORE_DATABASE_ID ?? firebaseConfig.firestoreDatabaseId ?? '').trim();
  if (!rawDatabaseId || rawDatabaseId === '(default)') {
    throw new FirebaseAdminConfigError('Configured Firestore database ID is missing or invalid.');
  }
  const db = getFirebaseAdminFirestore(adminApp, rawDatabaseId);
  return { auth: getFirebaseAdminAuth(adminApp), db };
}
