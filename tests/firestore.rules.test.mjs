import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const projectId = 'demo-sohibul-minsor';
let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'news/published'), { status: 'Published', title: 'Public news' });
    await setDoc(doc(db, 'news/draft'), { status: 'Draft', title: 'Private draft' });
    await setDoc(doc(db, 'services/active'), { status: 'Active' });
    await setDoc(doc(db, 'services/inactive'), { status: 'Inactive' });
    await setDoc(doc(db, 'hajj_umrah_packages/open'), { status: 'Open' });
    await setDoc(doc(db, 'scholarships/open'), { status: 'Open' });
    await setDoc(doc(db, 'testimonials/published'), { isPublished: true });
    await setDoc(doc(db, 'testimonials/pending'), { isPublished: false });
    await setDoc(doc(db, 'users/user-1'), {
      id: 'user-1',
      full_name: 'Test User',
      email: 'user@example.test',
      role: 'Admin',
    });
    await setDoc(doc(db, 'admin_access/admin-1'), { role: 'Admin', status: 'active' });
    await setDoc(doc(db, 'admin_access/inactive-admin'), { role: 'Admin', status: 'inactive' });
    await setDoc(doc(db, 'admin_access/invalid-role'), { role: 'Owner', status: 'active' });
    await setDoc(doc(db, 'customers/customer-1'), { name: 'Private Customer' });
    await setDoc(doc(db, 'service_applications/application-1'), { trackingRef: 'PRIVATE' });
    await setDoc(doc(db, 'service_history/history-1'), { note: 'Private' });
    await setDoc(doc(db, 'customer_reviews/review-1'), { testimonial: 'Private' });
    await setDoc(doc(db, 'admin_audit_logs/log-1'), { action: 'role-change' });
    await setDoc(doc(db, 'messages/message-1'), { subject: 'Contact' });
    await setDoc(doc(db, 'subscribers/subscriber-1'), { email: 'person@example.test' });
  });
});

after(async () => {
  await testEnv.cleanup();
});

describe('public content reads', () => {
  it('allows public reads only for published or active content', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(db, 'news/published')));
    await assertFails(getDoc(doc(db, 'news/draft')));
    await assertSucceeds(getDoc(doc(db, 'services/active')));
    await assertFails(getDoc(doc(db, 'services/inactive')));
    await assertSucceeds(getDoc(doc(db, 'hajj_umrah_packages/open')));
    await assertSucceeds(getDoc(doc(db, 'scholarships/open')));
    await assertSucceeds(getDoc(doc(db, 'testimonials/published')));
    await assertFails(getDoc(doc(db, 'testimonials/pending')));
  });

  it('denies public content writes', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(db, 'news/attacker'), { status: 'Published' }));
    await assertFails(updateDoc(doc(db, 'news/published'), { title: 'Tampered' }));
    await assertFails(deleteDoc(doc(db, 'services/active')));
  });
});

describe('administrator access', () => {
  it('allows an active Admin to manage content', async () => {
    const db = testEnv.authenticatedContext('admin-1').firestore();
    await assertSucceeds(getDoc(doc(db, 'news/draft')));
    await assertSucceeds(setDoc(doc(db, 'news/new-draft'), { status: 'Draft' }));
    await assertSucceeds(updateDoc(doc(db, 'services/active'), { status: 'Inactive' }));
  });

  it('denies access without an active, valid admin access record', async () => {
    const missing = testEnv.authenticatedContext('no-record').firestore();
    const inactive = testEnv.authenticatedContext('inactive-admin').firestore();
    const invalid = testEnv.authenticatedContext('invalid-role').firestore();
    for (const db of [missing, inactive, invalid]) {
      await assertFails(getDoc(doc(db, 'news/draft')));
      await assertFails(setDoc(doc(db, 'gallery/image-1'), { url: 'https://example.test/image.jpg' }));
      await assertFails(getDoc(doc(db, 'settings/site')));
    }
  });

  it('keeps access mirrors, audit logs and customer records server-only', async () => {
    const db = testEnv.authenticatedContext('admin-1').firestore();
    for (const path of [
      'admin_access/admin-1',
      'admin_audit_logs/log-1',
      'customers/customer-1',
      'service_applications/application-1',
      'service_history/history-1',
      'customer_reviews/review-1',
    ]) {
      await assertFails(getDoc(doc(db, path)));
      await assertFails(deleteDoc(doc(db, path)));
    }
  });

  it('denies browser writes to contact messages and subscribers', async () => {
    const adminDb = testEnv.authenticatedContext('admin-1').firestore();
    const publicDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(publicDb, 'messages/spam'), { subject: 'Spam' }));
    await assertFails(setDoc(doc(publicDb, 'subscribers/spam'), { email: 'spam@example.test' }));
    await assertSucceeds(getDoc(doc(adminDb, 'messages/message-1')));
    await assertSucceeds(getDoc(doc(adminDb, 'subscribers/subscriber-1')));
  });
});

describe('user profile access', () => {
  it('allows users to read and update only their own permitted profile fields', async () => {
    const ownDb = testEnv.authenticatedContext('user-1').firestore();
    const otherDb = testEnv.authenticatedContext('someone-else').firestore();
    await assertSucceeds(getDoc(doc(ownDb, 'users/user-1')));
    await assertFails(getDoc(doc(otherDb, 'users/user-1')));
    await assertSucceeds(updateDoc(doc(ownDb, 'users/user-1'), { full_name: 'Updated Name' }));
    await assertFails(updateDoc(doc(ownDb, 'users/user-1'), { role: 'Super Admin' }));
    await assertFails(setDoc(doc(ownDb, 'users/new-user'), { id: 'user-1', role: 'Admin' }));
  });
});
