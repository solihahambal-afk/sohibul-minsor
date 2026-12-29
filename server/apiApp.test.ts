import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomBytes, scryptSync } from 'node:crypto';
import {
  buildSmtpCandidates,
  createApiApp,
  escapeHtml,
  formatFromAddress,
  isAllowedOrigin,
  TRACKING_CODE_REGEX,
  verifyLegacyPin,
} from './apiApp.js';
import { FirebaseAdminConfigError } from './firebaseAdmin.js';

type DocMap = Map<string, Record<string, any>>;

function createMockDb(seed: Record<string, Record<string, Record<string, any>>> = {}) {
  const collections = new Map<string, DocMap>();
  for (const [colName, docs] of Object.entries(seed)) {
    const map: DocMap = new Map();
    for (const [id, data] of Object.entries(docs)) {
      map.set(id, { ...data });
    }
    collections.set(colName, map);
  }

  let autoId = 1;
  const getColMap = (name: string): DocMap => {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name)!;
  };

  const makeSnap = (colName: string, id: string, data?: Record<string, any>) => ({
    id,
    exists: data !== undefined,
    data: () => (data ? { ...data } : undefined),
    ref: makeDocRef(colName, id),
  });

  const makeDocRef = (colName: string, id: string) => ({
    id,
    collectionName: colName,
    async get() {
      const col = getColMap(colName);
      return makeSnap(colName, id, col.get(id));
    },
    async set(data: Record<string, any>, opts?: { merge?: boolean }) {
      const col = getColMap(colName);
      if (opts?.merge && col.has(id)) {
        col.set(id, { ...col.get(id), ...data });
      } else {
        col.set(id, { ...data });
      }
    },
    async create(data: Record<string, any>) {
      const col = getColMap(colName);
      if (col.has(id)) {
        const err: any = new Error('ALREADY_EXISTS');
        err.code = 6;
        throw err;
      }
      col.set(id, { ...data });
    },
    async update(data: Record<string, any>) {
      const col = getColMap(colName);
      if (!col.has(id)) throw new Error('NOT_FOUND');
      col.set(id, { ...col.get(id), ...data });
    },
    async delete() {
      getColMap(colName).delete(id);
    },
  });

  const makeQuery = (
    colName: string,
    filters: Array<{ field: string; op: string; value: any }> = [],
    max?: number
  ) => ({
    where(field: string, op: string, value: any) {
      return makeQuery(colName, [...filters, { field, op, value }], max);
    },
    orderBy() {
      return makeQuery(colName, filters, max);
    },
    limit(n: number) {
      return makeQuery(colName, filters, n);
    },
    async get() {
      const col = getColMap(colName);
      let entries = Array.from(col.entries()).filter(([, data]) =>
        filters.every((f) => (f.op === '==' ? data[f.field] === f.value : true))
      );
      if (typeof max === 'number') entries = entries.slice(0, max);
      const docs = entries.map(([id, data]) => makeSnap(colName, id, data));
      return { docs, size: docs.length, empty: docs.length === 0 };
    },
  });

  const db = {
    _collections: collections,
    collection(name: string) {
      return {
        ...makeQuery(name),
        doc(id?: string) {
          return makeDocRef(name, id || `auto_${autoId++}`);
        },
        async add(data: Record<string, any>) {
          const ref = makeDocRef(name, `auto_${autoId++}`);
          await ref.set(data);
          return ref;
        },
      };
    },
    batch() {
      const ops: Array<() => Promise<void>> = [];
      return {
        set(ref: any, data: any, opts?: any) {
          ops.push(() => ref.set(data, opts));
        },
        update(ref: any, data: any) {
          ops.push(() => ref.update(data));
        },
        async commit() {
          for (const op of ops) await op();
        },
      };
    },
    async runTransaction(fn: (tx: any) => Promise<void>) {
      const ops: Array<() => Promise<void>> = [];
      const tx = {
        get: (target: any) => target.get(),
        update(ref: any, data: any) {
          ops.push(() => ref.update(data));
        },
        set(ref: any, data: any, opts?: any) {
          ops.push(() => ref.set(data, opts));
        },
        delete(ref: any) {
          ops.push(() => ref.delete());
        },
      };
      await fn(tx);
      for (const op of ops) await op();
    },
  };

  return db;
}

function createMockAuth(tokens: Record<string, { uid: string; email: string }>) {
  const createdUsers: Record<string, { uid: string; email: string }> = {};
  return {
    async verifyIdToken(token: string) {
      if (!tokens[token]) throw new Error('Invalid ID token');
      return tokens[token];
    },
    async getUserByEmail(email: string) {
      const existing = Object.values(createdUsers).find((u) => u.email === email);
      if (existing) return existing;
      const err: any = new Error('User not found');
      err.code = 'auth/user-not-found';
      throw err;
    },
    async createUser({ email }: { email: string }) {
      const uid = `invited_${Object.keys(createdUsers).length + 1}`;
      createdUsers[uid] = { uid, email };
      return { uid, email };
    },
    async generatePasswordResetLink(email: string) {
      return `https://sohibul-minsor-classic.firebaseapp.com/__/auth/action?mode=resetPassword&email=${encodeURIComponent(email)}`;
    },
    async deleteUser(uid: string) {
      delete createdUsers[uid];
    },
  };
}

async function withServer(app: any, fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('security helpers: escapeHtml, isAllowedOrigin, and verifyLegacyPin', () => {
  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  assert.equal(isAllowedOrigin(undefined), true);
  assert.equal(isAllowedOrigin('https://www.sohibulminsorclassic.com'), true);
  assert.equal(isAllowedOrigin('https://sohibulminsorclassic.com'), true);
  assert.equal(isAllowedOrigin('http://localhost:3000'), true);
  assert.equal(isAllowedOrigin('https://evil.example.com'), false);

  const salt = randomBytes(16).toString('hex');
  const pinHash = scryptSync('12345678', salt, 64).toString('hex');
  assert.equal(verifyLegacyPin('12345678', pinHash, salt), true);
  assert.equal(verifyLegacyPin('00000000', pinHash, salt), false);
});

test('GET /api/health verifies database connectivity and returns 503 when unavailable', async () => {
  const healthyDb = createMockDb({ settings: { global: { siteName: 'SMC' } } });
  const healthyApp = createApiApp({
    getAdminServices: () => ({ auth: createMockAuth({}) as any, db: healthyDb as any }),
  });

  await withServer(healthyApp, async (base) => {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok', database: 'Connected' });
  });

  const brokenApp = createApiApp({
    getAdminServices: () => {
      throw new FirebaseAdminConfigError('Missing service account');
    },
  });

  await withServer(brokenApp, async (base) => {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { status: 'degraded', database: 'Unavailable' });
  });
});

test('Auth, RBAC, duplicate user doc role updates, and closed email relay', async () => {
  const db = createMockDb({
    users: {
      'super-1': { id: 'super-1', email: 'solihahambal@gmail.com', name: 'Super One', role: 'Super Admin', status: 'active' },
      'admin-1': { id: 'admin-1', email: 'staff@sohibulminsorclassic.com', name: 'Staff Admin', role: 'Admin', status: 'active' },
      'dup-doc-a': { id: 'helpdesk-1', email: 'sohibulminsorhelpdesk@gmail.com', name: 'Helpdesk', role: 'Admin' },
      'dup-doc-b': { id: 'helpdesk-1', email: 'sohibulminsorhelpdesk@gmail.com', name: 'Helpdesk', role: 'Admin' },
      'regular-1': { id: 'regular-1', email: 'user@example.com', name: 'Regular', role: 'Customer', status: 'active' },
    },
  });
  const auth = createMockAuth({
    'token-super': { uid: 'super-1', email: 'solihahambal@gmail.com' },
    'token-admin': { uid: 'admin-1', email: 'staff@sohibulminsorclassic.com' },
    'token-regular': { uid: 'regular-1', email: 'user@example.com' },
  });

  const app = createApiApp({
    getAdminServices: () => ({ auth: auth as any, db: db as any }),
  });

  await withServer(app, async (base) => {
    // 1. Unauthenticated admin session -> 401
    const unauth = await fetch(`${base}/api/admin/session`);
    assert.equal(unauth.status, 401);

    // 2. Invalid token -> 401
    const badTok = await fetch(`${base}/api/admin/session`, { headers: { Authorization: 'Bearer invalid' } });
    assert.equal(badTok.status, 401);

    // 3. Non-admin role -> 403
    const forbidden = await fetch(`${base}/api/admin/session`, { headers: { Authorization: 'Bearer token-regular' } });
    assert.equal(forbidden.status, 403);

    // 4. Valid Admin -> 200, but blocked from Super Admin routes
    const adminSession = await fetch(`${base}/api/admin/session`, { headers: { Authorization: 'Bearer token-admin' } });
    assert.equal(adminSession.status, 200);
    assert.equal((await adminSession.json()).role, 'Admin');

    const adminInvite = await fetch(`${base}/api/admin/users/invite`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-admin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'New Person', email: 'new@example.com' }),
    });
    assert.equal(adminInvite.status, 403);

    const selfPromote = await fetch(`${base}/api/admin/users/admin-1/role`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer token-admin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'Super Admin' }),
    });
    assert.equal(selfPromote.status, 403);

    // 5. Super Admin invites a new Admin -> always assigned role: 'Admin'
    const superInvite = await fetch(`${base}/api/admin/users/invite`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-super', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Invited Staff', email: 'invited@example.com', role: 'Super Admin' }),
    });
    assert.equal(superInvite.status, 201);
    const inviteJson = await superInvite.json();
    assert.equal(inviteJson.role, 'Admin');

    // 6. Super Admin promotes duplicate-doc user -> ALL duplicate docs updated together
    const promoteDup = await fetch(`${base}/api/admin/users/helpdesk-1/role`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer token-super', 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'Super Admin' }),
    });
    assert.equal(promoteDup.status, 200);
    assert.equal(db._collections.get('users')?.get('dup-doc-a')?.role, 'Super Admin');
    assert.equal(db._collections.get('users')?.get('dup-doc-b')?.role, 'Super Admin');

    // 7. Super Admin cannot change own role
    const selfChange = await fetch(`${base}/api/admin/users/super-1/role`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer token-super', 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'Admin' }),
    });
    assert.equal(selfChange.status, 400);

    // 8. Closed email relay: unauthenticated POST /api/functions/send-mail -> 401
    const relayAttack = await fetch(`${base}/api/functions/send-mail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'newsletter', payload: { subscribers: ['victim@example.com'], subject: 'Spam' } }),
    });
    assert.equal(relayAttack.status, 401);

    // 9. CORS blocks untrusted origin
    const evilCors = await fetch(`${base}/api/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(evilCors.headers.get('access-control-allow-origin'), null);

    const trustedCors = await fetch(`${base}/api/health`, {
      headers: { Origin: 'https://www.sohibulminsorclassic.com' },
    });
    assert.equal(trustedCors.headers.get('access-control-allow-origin'), 'https://www.sohibulminsorclassic.com');
  });
});

test('Customer creation, SMC-XXXXX application creation, public tracking privacy, and legacy PIN compatibility', async () => {
  const legacySalt = randomBytes(16).toString('hex');
  const legacyPinHash = scryptSync('87654321', legacySalt, 64).toString('hex');

  const db = createMockDb({
    users: {
      'super-1': { id: 'super-1', email: 'solihahambal@gmail.com', name: 'Super Admin', role: 'Super Admin', status: 'active' },
    },
    customers: {
      'legacy-cust': { customerCode: 'SMC-C-2025-LEGACY', name: 'Legacy Applicant', phone: '08099999999', email: 'legacy@private.test' },
    },
    service_applications: {
      'legacy-app': {
        trackingRef: 'SMC-2025-LEGACY01',
        customerId: 'legacy-cust',
        serviceName: 'Umrah Package',
        status: 'Processing',
        customerVisibleNote: 'Documents verified.',
        pinHash: legacyPinHash,
        pinSalt: legacySalt,
      },
    },
    service_history: {
      'legacy-hist': {
        applicationId: 'legacy-app',
        status: 'Processing',
        customerVisibleNote: 'Documents verified.',
        internalNote: 'SECRET INTERNAL STAFF NOTE',
      },
    },
  });
  const auth = createMockAuth({
    'token-super': { uid: 'super-1', email: 'solihahambal@gmail.com' },
  });

  const app = createApiApp({
    getAdminServices: () => ({ auth: auth as any, db: db as any }),
  });

  await withServer(app, async (base) => {
    // 1. Create customer
    const custRes = await fetch(`${base}/api/admin/customers`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-super', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Amina Bello', phone: '+2348012345678', email: 'amina@private.test' }),
    });
    assert.equal(custRes.status, 201);
    const custData = await custRes.json();
    assert.ok(custData.id);
    assert.ok(custData.customerCode.startsWith('SMC-C-'));

    // 2. Create service application -> generates valid SMC-XXXXX tracking code
    const appRes = await fetch(`${base}/api/admin/applications`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-super', 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerId: custData.id, serviceName: 'UK Student Visa' }),
    });
    assert.equal(appRes.status, 201);
    const appData = await appRes.json();
    assert.match(appData.trackingRef, TRACKING_CODE_REGEX);

    // 3. Invalid tracking code -> 400
    const badTrack = await fetch(`${base}/api/public/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: 'NOT-VALID' }),
    });
    assert.equal(badTrack.status, 400);

    // 4. Valid format unknown tracking code -> 404
    const missingTrack = await fetch(`${base}/api/public/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: 'SMC-23456' }),
    });
    assert.equal(missingTrack.status, 404);

    // 5. Valid known tracking code -> 200 with NO private PII (phone/email/customerId/internalNote)
    const okTrack = await fetch(`${base}/api/public/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: appData.trackingRef }),
    });
    assert.equal(okTrack.status, 200);
    const tracked = await okTrack.json();
    assert.equal(tracked.trackingRef, appData.trackingRef);
    assert.equal(tracked.customerName, 'Amina Bello');
    assert.equal(tracked.serviceName, 'UK Student Visa');
    assert.equal('phone' in tracked, false);
    assert.equal('email' in tracked, false);
    assert.equal('customerId' in tracked, false);
    assert.equal('customerCode' in tracked, false);

    // 6. Legacy PIN record requires valid PIN
    const legacyWrongPin = await fetch(`${base}/api/public/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: 'SMC-2025-LEGACY01', pin: '00000000' }),
    });
    assert.equal(legacyWrongPin.status, 401);

    const legacyRightPin = await fetch(`${base}/api/public/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: 'SMC-2025-LEGACY01', pin: '87654321' }),
    });
    assert.equal(legacyRightPin.status, 200);
    const legacyPayload = await legacyRightPin.json();
    assert.equal(legacyPayload.trackingRef, 'SMC-2025-LEGACY01');
    assert.equal(JSON.stringify(legacyPayload).includes('SECRET INTERNAL STAFF NOTE'), false);
    assert.equal(JSON.stringify(legacyPayload).includes('08099999999'), false);
    assert.equal(JSON.stringify(legacyPayload).includes('legacy@private.test'), false);
  });
});

test('Admin invitations automatically send direct email via branded mailer or built-in auth email, and support resend-invite', async () => {
  const db = createMockDb({
    users: {
      'super-1': { id: 'super-1', email: 'solihahambal@gmail.com', name: 'Super Admin', role: 'Super Admin', status: 'active' },
      'admin-1': { id: 'admin-1', email: 'staff@sohibulminsorclassic.com', name: 'Staff Admin', role: 'Admin', status: 'active' },
    },
  });
  const auth = createMockAuth({
    'token-super': { uid: 'super-1', email: 'solihahambal@gmail.com' },
    'token-admin': { uid: 'admin-1', email: 'staff@sohibulminsorclassic.com' },
  });

  // Case 1: Zero-config built-in Firebase Auth email delivery (accounts:sendOobCode)
  const oobCalls: Array<{ url: string; body: any }> = [];
  const appWithAuthEmail = createApiApp({
    getAdminServices: () => ({ auth: auth as any, db: db as any }),
    loadFirebaseConfig: () => ({ projectId: 'sohibul-minsor-classic', firestoreDatabaseId: 'test-db', apiKey: 'test-web-key' }),
    fetchImpl: (async (url: any, init: any) => {
      oobCalls.push({ url: String(url), body: JSON.parse(String(init?.body || '{}')) });
      return new Response(JSON.stringify({ email: 'newstaff@gmail.com' }), { status: 200 });
    }) as any,
  });

  await withServer(appWithAuthEmail, async (base) => {
    const inviteRes = await fetch(`${base}/api/admin/users/invite`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-super', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'New Staff', email: 'newstaff@gmail.com' }),
    });
    assert.equal(inviteRes.status, 201);
    const inviteData = await inviteRes.json();
    assert.equal(inviteData.emailSent, true);
    assert.equal(inviteData.deliveryMethod, 'auth_email');
    assert.equal(inviteData.setupLink, null);
    assert.equal(oobCalls.length, 1);
    assert.ok(oobCalls[0].url.includes('accounts:sendOobCode?key=test-web-key'));
    assert.equal(oobCalls[0].body.requestType, 'PASSWORD_RESET');
    assert.equal(oobCalls[0].body.email, 'newstaff@gmail.com');

    // Non-super admin cannot resend
    const forbiddenResend = await fetch(`${base}/api/admin/users/invited_1/resend-invite`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-admin' },
    });
    assert.equal(forbiddenResend.status, 403);

    // Active account cannot be resent
    const activeResend = await fetch(`${base}/api/admin/users/admin-1/resend-invite`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-super' },
    });
    assert.equal(activeResend.status, 409);

    // Pending account CAN be resent by Super Admin
    const okResend = await fetch(`${base}/api/admin/users/invited_1/resend-invite`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-super' },
    });
    assert.equal(okResend.status, 200);
    const resendData = await okResend.json();
    assert.equal(resendData.emailSent, true);
    assert.equal(oobCalls.length, 2);
  });

  // Case 2: Branded HTML email delivery when mailer is configured
  const sentEmails: Array<{ to: string[]; subject: string; html: string; direct?: boolean }> = [];
  const appWithBrandedMailer = createApiApp({
    getAdminServices: () => ({ auth: auth as any, db: db as any }),
    dispatchEmail: async (params) => {
      sentEmails.push(params);
      return { successes: 1, failures: 0, sent: true, provider: 'gmail' };
    },
  });

  await withServer(appWithBrandedMailer, async (base) => {
    const inviteRes = await fetch(`${base}/api/admin/users/invite`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-super', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Second Staff', email: 'second@gmail.com' }),
    });
    assert.equal(inviteRes.status, 201);
    const inviteData = await inviteRes.json();
    assert.equal(inviteData.emailSent, true);
    assert.equal(inviteData.deliveryMethod, 'branded_email');
    assert.ok(String(inviteData.setupLink || '').includes('resetPassword'));
    assert.equal(sentEmails.length, 1);
    assert.deepEqual(sentEmails[0].to, ['second@gmail.com']);
    assert.equal(sentEmails[0].direct, true);
    assert.ok(sentEmails[0].html.includes('Second Staff'));
    assert.ok(sentEmails[0].html.includes('Official Staff Invitation'));
    assert.ok(sentEmails[0].html.includes('Set Your Password'));
    assert.ok(sentEmails[0].html.includes('https://www.sohibulminsorclassic.com/new_logo.png'));
    assert.ok(!sentEmails[0].html.includes('Unsubscribe from our newsletter'));
  });
});

test('Public newsletter subscribe sends direct branded welcome email, supports unsubscribe, and reactivates on re-subscribe', async () => {
  const db = createMockDb({});
  const auth = createMockAuth({});
  const sentEmails: Array<{ to: string[]; subject: string; html: string; direct?: boolean }> = [];

  const app = createApiApp({
    getAdminServices: () => ({ auth: auth as any, db: db as any }),
    dispatchEmail: async (params) => {
      sentEmails.push(params);
      return { successes: 1, failures: 0, sent: true, provider: 'resend' };
    },
  });

  await withServer(app, async (base) => {
    // 1. Initial subscribe
    const sub1 = await fetch(`${base}/api/public/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'Traveler@Gmail.com' }),
    });
    assert.equal(sub1.status, 200);
    const sub1Data = await sub1.json();
    assert.equal(sub1Data.success, true);
    assert.equal(sub1Data.alreadySubscribed, false);
    assert.equal(sub1Data.welcomeEmailSent, true);
    assert.equal(sentEmails.length, 1);
    assert.deepEqual(sentEmails[0].to, ['traveler@gmail.com']);
    assert.equal(sentEmails[0].direct, true);
    assert.ok(sentEmails[0].html.includes('https://www.sohibulminsorclassic.com/new_logo.png'));
    assert.ok(sentEmails[0].html.includes('https://www.sohibulminsorclassic.com/unsubscribe?email=traveler%40gmail.com'));

    // 2. Duplicate subscribe while active does not resend email
    const sub2 = await fetch(`${base}/api/public/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'traveler@gmail.com' }),
    });
    assert.equal(sub2.status, 200);
    const sub2Data = await sub2.json();
    assert.equal(sub2Data.alreadySubscribed, true);
    assert.equal(sentEmails.length, 1);

    // 3. Unsubscribe updates Firestore status to Unsubscribed
    const unsub = await fetch(`${base}/api/public/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'traveler@gmail.com' }),
    });
    assert.equal(unsub.status, 200);
    const afterUnsub = await db.collection('subscribers').where('email', '==', 'traveler@gmail.com').get();
    assert.equal(afterUnsub.docs.length, 1);
    assert.equal(afterUnsub.docs[0].data().status, 'Unsubscribed');

    // 4. Re-subscribing reactivates subscriber to Active and sends welcome email again
    const resub = await fetch(`${base}/api/public/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'traveler@gmail.com' }),
    });
    assert.equal(resub.status, 200);
    const resubData = await resub.json();
    assert.equal(resubData.alreadySubscribed, false);
    assert.equal(resubData.welcomeEmailSent, true);
    assert.equal(sentEmails.length, 2);
    const afterResub = await db.collection('subscribers').where('email', '==', 'traveler@gmail.com').get();
    assert.equal(afterResub.docs[0].data().status, 'Active');

    // 5. Invalid email rejected on unsubscribe
    const badUnsub = await fetch(`${base}/api/public/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' }),
    });
    assert.equal(badUnsub.status, 400);
  });
});

test('DELETE /api/admin/users/:uid enforces Super Admin RBAC, blocks self-delete and last Super Admin delete, and cleans up duplicate docs and Auth', async () => {
  const deletedAuthUids: string[] = [];
  const db = createMockDb({
    users: {
      'super-1': { id: 'super-1', email: 'solihahambal@gmail.com', name: 'Super One', role: 'Super Admin', status: 'active' },
      'super-2': { id: 'super-2', email: 'testadmin@sohibulminsorclassic.com', name: 'Super Two', role: 'Super Admin', status: 'active' },
      'admin-1': { id: 'admin-1', email: 'staff@sohibulminsorclassic.com', name: 'Staff Admin', role: 'Admin', status: 'active' },
      'pending-a': { id: 'pending-1', email: 'imamtech567@gmail.com', name: 'imam tech', role: 'Admin', status: 'pending', invitationStatus: 'pending' },
      'pending-b': { id: 'pending-1', email: 'imamtech567@gmail.com', name: 'imam tech', role: 'Admin', status: 'pending', invitationStatus: 'pending' },
    },
    admin_access: {
      'pending-1': { uid: 'pending-1', role: 'Admin', status: 'inactive' },
      'super-2': { uid: 'super-2', role: 'Super Admin', status: 'active' },
    },
  });
  const baseAuth = createMockAuth({
    'token-super': { uid: 'super-1', email: 'solihahambal@gmail.com' },
    'token-admin': { uid: 'admin-1', email: 'staff@sohibulminsorclassic.com' },
  });
  const auth = {
    ...baseAuth,
    async deleteUser(uid: string) {
      deletedAuthUids.push(uid);
      return baseAuth.deleteUser(uid);
    },
  };

  const app = createApiApp({
    getAdminServices: () => ({ auth: auth as any, db: db as any }),
  });

  await withServer(app, async (base) => {
    // 1. Unauthenticated -> 401
    const unauth = await fetch(`${base}/api/admin/users/pending-1`, { method: 'DELETE' });
    assert.equal(unauth.status, 401);

    // 2. Regular Admin -> 403
    const forbidden = await fetch(`${base}/api/admin/users/pending-1`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer token-admin' },
    });
    assert.equal(forbidden.status, 403);

    // 3. Super Admin deleting self -> 400
    const selfDel = await fetch(`${base}/api/admin/users/super-1`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer token-super' },
    });
    assert.equal(selfDel.status, 400);

    // 4. Deleting unknown user -> 404
    const missing = await fetch(`${base}/api/admin/users/does-not-exist`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer token-super' },
    });
    assert.equal(missing.status, 404);

    // 5. Super Admin deletes pending Admin with duplicate docs -> 200, both docs & admin_access & Auth removed, audit logged
    const delPending = await fetch(`${base}/api/admin/users/pending-1`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer token-super' },
    });
    assert.equal(delPending.status, 200);
    const delData = await delPending.json();
    assert.equal(delData.success, true);
    assert.equal(delData.deletedUid, 'pending-1');
    assert.equal(db._collections.get('users')?.has('pending-a'), false);
    assert.equal(db._collections.get('users')?.has('pending-b'), false);
    assert.equal(db._collections.get('admin_access')?.has('pending-1'), false);
    assert.ok(deletedAuthUids.includes('pending-1'));

    const auditLogs = Array.from(db._collections.get('admin_audit_logs')?.values() || []);
    assert.ok(auditLogs.some((entry) => entry.action === 'administrator_deleted' && entry.targetUid === 'pending-1'));

    // 6. Super Admin deletes second Super Admin while super-1 still remains -> 200
    const delSecondSuper = await fetch(`${base}/api/admin/users/super-2`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer token-super' },
    });
    assert.equal(delSecondSuper.status, 200);
    assert.equal(db._collections.get('users')?.has('super-2'), false);
  });
});

test('Email helpers normalize From headers, pair SMTP credentials cleanly, and retry reset links without continueUrl', async () => {
  assert.equal(
    formatFromAddress('info@sohibulminsorclassic.com'),
    'Sohibul Minsor Classic <info@sohibulminsorclassic.com>'
  );
  assert.equal(
    formatFromAddress('Sohibul Minsor Classic <info@sohibulminsorclassic.com>'),
    'Sohibul Minsor Classic <info@sohibulminsorclassic.com>'
  );

  const candidates = buildSmtpCandidates({
    GMAIL_USER: 'solihahambal@gmail.com',
    SMTP_USER: 'sohibulminsorhelpdesk@gmail.com',
    SMTP_PASS: 'abcd efgh ijkl mnop',
  });
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].user, 'sohibulminsorhelpdesk@gmail.com');
  assert.equal(candidates[0].pass, 'abcdefghijklmnop');
  assert.equal(candidates[1].user, 'solihahambal@gmail.com');
  assert.equal(candidates[1].pass, 'abcdefghijklmnop');

  const db = createMockDb({
    users: {
      'super-1': { id: 'super-1', email: 'solihahambal@gmail.com', name: 'Super Admin', role: 'Super Admin', status: 'active' },
    },
  });
  const baseAuth = createMockAuth({
    'token-super': { uid: 'super-1', email: 'solihahambal@gmail.com' },
  });
  let linkCalls = 0;
  const auth = {
    ...baseAuth,
    async generatePasswordResetLink(email: string, settings?: any) {
      linkCalls += 1;
      if (settings?.url) {
        const err: any = new Error('Domain not whitelisted');
        err.code = 'auth/unauthorized-continue-uri';
        throw err;
      }
      return `https://sohibul-minsor-classic.firebaseapp.com/__/auth/action?mode=resetPassword&email=${encodeURIComponent(email)}`;
    },
  };
  const sentEmails: any[] = [];
  const app = createApiApp({
    getAdminServices: () => ({ auth: auth as any, db: db as any }),
    dispatchEmail: async (params) => {
      sentEmails.push(params);
      return { successes: 1, failures: 0, sent: true, provider: 'resend' };
    },
  });

  await withServer(app, async (base) => {
    const res = await fetch(`${base}/api/admin/users/invite`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-super', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Fallback Test', email: 'fallback@gmail.com' }),
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(linkCalls, 2);
    assert.equal(data.deliveryMethod, 'branded_email');
    assert.equal(data.provider, 'resend');
    assert.equal(sentEmails.length, 1);
  });
});





