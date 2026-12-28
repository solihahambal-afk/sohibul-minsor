import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { deleteApp, getApps } from 'firebase-admin/app';
import {
  FirebaseAdminConfigError,
  getAdminServices,
  getOrInitializeAdminApp,
  loadFirebaseConfig,
  parseServiceAccountJson,
} from './firebaseAdmin.js';

const { privateKey: TEST_PEM_PRIVATE_KEY } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const SAMPLE_SERVICE_ACCOUNT = {
  type: 'service_account',
  project_id: 'sohibul-minsor-classic',
  client_email: 'firebase-adminsdk-test@sohibul-minsor-classic.iam.gserviceaccount.com',
  private_key: TEST_PEM_PRIVATE_KEY.replace(/\n/g, '\\n'),
};

async function clearAdminApps() {
  for (const app of getApps()) {
    await deleteApp(app);
  }
}

test('parseServiceAccountJson parses valid JSON and normalizes escaped newlines', () => {
  const parsed = parseServiceAccountJson(
    JSON.stringify(SAMPLE_SERVICE_ACCOUNT),
    'sohibul-minsor-classic'
  );

  assert.equal(parsed.projectId, 'sohibul-minsor-classic');
  assert.equal(parsed.clientEmail, SAMPLE_SERVICE_ACCOUNT.client_email);
  assert.equal(parsed.privateKey, TEST_PEM_PRIVATE_KEY);
});

test('parseServiceAccountJson rejects empty, malformed, and non-object values without leaking secrets', () => {
  assert.throws(
    () => parseServiceAccountJson(undefined, 'sohibul-minsor-classic'),
    (err: unknown) => err instanceof FirebaseAdminConfigError && /not set/i.test(err.message)
  );

  const secretLikeGarbage = '{not-json-SUPER_SECRET_TOKEN_12345';
  assert.throws(
    () => parseServiceAccountJson(secretLikeGarbage, 'sohibul-minsor-classic'),
    (err: unknown) =>
      err instanceof FirebaseAdminConfigError &&
      /not valid JSON/i.test(err.message) &&
      !err.message.includes('SUPER_SECRET_TOKEN_12345')
  );

  assert.throws(
    () => parseServiceAccountJson('["array"]', 'sohibul-minsor-classic'),
    (err: unknown) => err instanceof FirebaseAdminConfigError && /JSON object/i.test(err.message)
  );
});

test('parseServiceAccountJson validates required fields and project_id match', () => {
  assert.throws(
    () => parseServiceAccountJson(JSON.stringify({ project_id: 'sohibul-minsor-classic' })),
    (err: unknown) =>
      err instanceof FirebaseAdminConfigError &&
      err.message.includes('client_email') &&
      err.message.includes('private_key')
  );

  assert.throws(
    () =>
      parseServiceAccountJson(
        JSON.stringify({
          ...SAMPLE_SERVICE_ACCOUNT,
          private_key: 'not-a-valid-pem-key',
        }),
        'sohibul-minsor-classic'
      ),
    (err: unknown) => err instanceof FirebaseAdminConfigError && /invalid private_key/i.test(err.message)
  );

  assert.throws(
    () =>
      parseServiceAccountJson(
        JSON.stringify({
          ...SAMPLE_SERVICE_ACCOUNT,
          project_id: 'different-project',
        }),
        'sohibul-minsor-classic'
      ),
    (err: unknown) => err instanceof FirebaseAdminConfigError && /does not match/i.test(err.message)
  );
});

test('getOrInitializeAdminApp initializes with FIREBASE_SERVICE_ACCOUNT_JSON and reuses existing app', async () => {
  await clearAdminApps();
  try {
    const config = loadFirebaseConfig();
    assert.equal(config.projectId, 'sohibul-minsor-classic');
    assert.equal(config.firestoreDatabaseId, 'ai-studio-sohibulminsorcla-fa50c062-0168-452c-8692-fd3e5b9caf23');

    const env = {
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(SAMPLE_SERVICE_ACCOUNT),
      VERCEL: '1',
    } as NodeJS.ProcessEnv;

    const app1 = getOrInitializeAdminApp(env, config);
    const app2 = getOrInitializeAdminApp(env, config);
    assert.strictEqual(app1, app2);
    assert.equal(getApps().length, 1);

    const services = getAdminServices(env, config);
    assert.ok(services.auth);
    assert.ok(services.db);
  } finally {
    await clearAdminApps();
  }
});

test('getOrInitializeAdminApp requires FIREBASE_SERVICE_ACCOUNT_JSON on Vercel', async () => {
  await clearAdminApps();
  try {
    const config = loadFirebaseConfig();
    assert.throws(
      () => getOrInitializeAdminApp({ VERCEL: '1' } as NodeJS.ProcessEnv, config),
      (err: unknown) => err instanceof FirebaseAdminConfigError && /Vercel/i.test(err.message)
    );
  } finally {
    await clearAdminApps();
  }
});
