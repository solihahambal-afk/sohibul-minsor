import express from 'express';
import { readFileSync } from 'node:fs';
import path from 'path';
import cors from 'cors';
import { getApp as getAdminApp, getApps as getAdminApps, initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getFirebaseAdminAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore as getFirebaseAdminFirestore } from 'firebase-admin/firestore';

import { createHash, randomBytes, randomInt } from 'node:crypto';

declare global {
  namespace Express {
    interface Request {
      adminContext?: { uid: string; role: string; name: string; db: any };
    }
  }
}

export function createApiApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', database: 'Connected' });
  });



  // Trusted server-side customer API using Application Default Credentials.
  const loadFirebaseConfig = () => {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    return JSON.parse(readFileSync(configPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
      apiKey?: string;
    };
  };

  const getAdminServices = () => {
    const firebaseConfig = loadFirebaseConfig();
    if (!firebaseConfig.projectId) {
      throw new Error('Firebase projectId is missing in firebase-applet-config.json.');
    }
    const adminApp = getAdminApps().length
      ? getAdminApp()
      : initializeAdminApp({ projectId: firebaseConfig.projectId });
    const databaseId = process.env.FIRESTORE_DATABASE_ID || firebaseConfig.firestoreDatabaseId;
    const db = databaseId && databaseId !== '(default)'
      ? getFirebaseAdminFirestore(adminApp, databaseId)
      : getFirebaseAdminFirestore(adminApp);
    return { auth: getFirebaseAdminAuth(adminApp), db };
  };

  const requireAdmin = async (req, res, next) => {
    try {
      const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) return res.status(401).json({ error: 'Please sign in to continue.' });
      const services = getAdminServices();
      const decoded = await services.auth.verifyIdToken(token);
      const profiles = await services.db.collection('users').where('id', '==', decoded.uid).limit(1).get();
      const profile = profiles.docs[0]?.data();
      const role = profile?.role; // Missing roles are denied; never infer administrator access.
      if (!profile || !['Admin', 'Super Admin'].includes(role) || profile.status === 'suspended' || profile.invitationStatus === 'pending') {
        // Remove any stale browser-rule access mirror when the source profile is
        // missing, suspended, pending, or no longer has an authorised role.
        await services.db.collection('admin_access').doc(decoded.uid).delete().catch((revokeError) => {
          console.error('Could not revoke stale administrator access:', revokeError);
        });
        return res.status(403).json({ error: 'Your account is not authorised to manage customer records.' });
      }
      // Mirror the already-verified profile into a UID-keyed record that Firestore
      // Security Rules can check without querying the legacy users collection.
      await services.db.collection('admin_access').doc(decoded.uid).set({
        uid: decoded.uid,
        role,
        status: 'active',
        syncedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      req.adminContext = { uid: decoded.uid, role, name: profile.name || profile.full_name || decoded.email || 'Administrator', db: services.db };
      return next();
    } catch (error: any) {
      console.error('Admin API authentication failed:', error);
      const message = String(error?.message || '');
      const isPermissionDenied = error?.code === 7 || message.includes('PERMISSION_DENIED');
      const unavailable = message.includes('missing in firebase-applet-config.json');
      if (isPermissionDenied) {
        return res.status(503).json({ error: 'Server database access is temporarily unavailable.' });
      }
      return res.status(unavailable ? 503 : 401).json({ error: unavailable ? 'Server configuration is incomplete.' : 'Your session could not be verified. Please sign in again.' });
    }
  };

  const statuses = ['Received', 'Under Review', 'Processing', 'Awaiting Documents', 'Approved', 'Successful', 'Rejected', 'Cancelled'];
  const toIso = (value) => value?.toDate ? value.toDate().toISOString() : (value ? new Date(value).toISOString() : null);
  const makeReference = (prefix, bytes = 6) => prefix + '-' + new Date().getFullYear() + '-' + randomBytes(bytes).toString('hex').toUpperCase();
  const trackingAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const makeTrackingCode = () => 'SMC-' + Array.from({ length: 5 }, () => trackingAlphabet[randomInt(0, trackingAlphabet.length)]).join('');

  // Invited administrators can activate their own pending profile only after
  // authenticating with the password they set through the private reset link.
  app.post('/api/admin/invitations/activate', async (req, res) => {
    try {
      const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) return res.status(401).json({ error: 'Please sign in to activate your invitation.' });
      const services = getAdminServices();
      const decoded = await services.auth.verifyIdToken(token);
      const email = String(decoded.email || '').trim().toLowerCase();
      if (!email) return res.status(403).json({ error: 'The signed-in account has no email address.' });

      const matches = await services.db.collection('users').where('id', '==', decoded.uid).limit(1).get();
      if (matches.empty) return res.status(403).json({ error: 'No administrator invitation exists for this account.' });
      const profileRef = matches.docs[0].ref;
      const auditRef = services.db.collection('admin_audit_logs').doc();
      await services.db.runTransaction(async (transaction) => {
        const current = await transaction.get(profileRef);
        if (!current.exists) throw new Error('INVITATION_NOT_FOUND');
        const profile = current.data();
        if (String(profile.email || '').trim().toLowerCase() !== email || profile.role !== 'Admin') {
          throw new Error('INVITATION_MISMATCH');
        }
        if (profile.invitationStatus === 'accepted' && profile.status !== 'suspended') return;
        if (profile.invitationStatus !== 'pending') throw new Error('INVITATION_NOT_PENDING');
        transaction.update(profileRef, {
          status: 'active',
          invitationStatus: 'accepted',
          invitationAcceptedAt: FieldValue.serverTimestamp(),
        });
        transaction.set(auditRef, {
          action: 'administrator_invitation_accepted',
          actorUid: decoded.uid,
          targetUid: decoded.uid,
          assignedRole: 'Admin',
          createdAt: FieldValue.serverTimestamp(),
        });
      });
      return res.json({ success: true });
    } catch (error) {
      if (['INVITATION_NOT_FOUND', 'INVITATION_MISMATCH', 'INVITATION_NOT_PENDING'].includes(error?.message)) {
        return res.status(403).json({ error: 'This administrator invitation cannot be activated.' });
      }
      console.error('Administrator invitation activation failed:', error);
      return res.status(401).json({ error: 'Could not verify and activate this invitation.' });
    }
  });

  app.get('/api/admin/session', requireAdmin, (req, res) => {
    return res.json({ uid: req.adminContext.uid, role: req.adminContext.role, name: req.adminContext.name });
  });

  app.get('/api/admin/users', requireAdmin, async (req, res) => {
    try {
      if (req.adminContext.role !== 'Super Admin') return res.status(403).json({ error: 'Only the owner can view administrator accounts.' });
      const snapshot = await req.adminContext.db.collection('users').limit(500).get();
      const byUid = new Map<string, any>();
      for (const item of snapshot.docs) {
        const data = item.data();
        const uid = String(data.id || item.id);
        const candidate = {
          id: uid,
          email: data.email || '',
          name: data.name || data.full_name || 'Admin User',
          role: data.role || 'Unassigned',
          status: data.status || 'active',
          invitationStatus: data.invitationStatus || null,
          avatarUrl: data.avatarUrl || data.avatar_url || null,
        };
        const existing = byUid.get(uid);
        if (
          !existing ||
          (candidate.role === 'Super Admin' && existing.role !== 'Super Admin') ||
          (candidate.name !== 'Admin User' && existing.name === 'Admin User')
        ) {
          byUid.set(uid, candidate);
        }
      }
      const users = Array.from(byUid.values()).sort((a, b) => {
        if (a.role === 'Super Admin' && b.role !== 'Super Admin') return -1;
        if (b.role === 'Super Admin' && a.role !== 'Super Admin') return 1;
        return a.email.localeCompare(b.email);
      });
      return res.json({ users });
    } catch (error) { console.error(error); return res.status(500).json({ error: 'Could not load administrator accounts.' }); }
  });

  app.post('/api/admin/users/invite', requireAdmin, async (req, res) => {
    let createdUid: string | null = null;
    let createdViaAdminAuth = false;
    try {
      const ctx = req.adminContext;
      if (ctx.role !== 'Super Admin') return res.status(403).json({ error: 'Only a Super Admin can invite administrators.' });

      const email = String(req.body.email || '').trim().toLowerCase();
      const name = String(req.body.name || '').trim();
      if (name.length < 2 || name.length > 120 || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return res.status(400).json({ error: 'Enter a valid name and email address.' });
      }

      const existingProfile = await ctx.db.collection('users').where('email', '==', email).limit(1).get();
      if (!existingProfile.empty) {
        return res.status(409).json({ error: 'An administrator account already exists for this email address.' });
      }

      const services = getAdminServices();
      const temporaryPassword = randomBytes(48).toString('base64url');
      const continueUrl = process.env.ADMIN_INVITE_CONTINUE_URL || 'https://sohibulminsorclassic.com/smc-dashboard';
      let setupLink: string | null = null;
      let emailSent = false;

      try {
        try {
          await services.auth.getUserByEmail(email);
          return res.status(409).json({ error: 'An account already exists for this email address.' });
        } catch (lookupError: any) {
          if (lookupError?.code !== 'auth/user-not-found') throw lookupError;
        }
        const invitedUser = await services.auth.createUser({ email, displayName: name, password: temporaryPassword, emailVerified: false, disabled: false });
        createdUid = invitedUser.uid;
        createdViaAdminAuth = true;
        setupLink = await services.auth.generatePasswordResetLink(email, { url: continueUrl, handleCodeInApp: false });
      } catch (adminAuthError: any) {
        const msg = String(adminAuthError?.message || '');
        const isCrossProjectAuthError =
          adminAuthError?.code === 'auth/internal-error' ||
          msg.includes('SERVICE_DISABLED') ||
          msg.includes('PERMISSION_DENIED') ||
          msg.includes('Identity Toolkit API');
        if (!isCrossProjectAuthError) throw adminAuthError;

        // Cross-project fallback using the project's public Auth REST API key.
        const cfg = loadFirebaseConfig();
        if (!cfg.apiKey) throw adminAuthError;

        const signUpResp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${cfg.apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password: temporaryPassword, returnSecureToken: true }),
        });
        const signUpPayload = await signUpResp.json().catch(() => ({}));
        if (!signUpResp.ok) {
          const reason = String(signUpPayload?.error?.message || '');
          if (reason.includes('EMAIL_EXISTS')) {
            return res.status(409).json({ error: 'An account already exists for this email address.' });
          }
          throw new Error(reason || 'Could not create administrator account.');
        }
        createdUid = String(signUpPayload.localId);

        const resetResp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${cfg.apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestType: 'PASSWORD_RESET', email }),
        });
        emailSent = resetResp.ok;
      }

      const profileRef = ctx.db.collection('users').doc(createdUid!);
      const auditRef = ctx.db.collection('admin_audit_logs').doc();
      const batch = ctx.db.batch();
      batch.set(profileRef, {
        id: createdUid,
        email,
        name,
        full_name: name,
        role: 'Admin',
        status: 'pending',
        invitationStatus: 'pending',
        invitedAt: FieldValue.serverTimestamp(),
        invitedBy: ctx.uid,
        created_at: new Date().toISOString(),
        createdAt: FieldValue.serverTimestamp(),
      });
      batch.set(auditRef, {
        action: 'administrator_invited',
        actorUid: ctx.uid,
        targetUid: createdUid,
        assignedRole: 'Admin',
        createdAt: FieldValue.serverTimestamp(),
      });
      await batch.commit();

      return res.status(201).json({ success: true, email, name, role: 'Admin', setupLink, emailSent });
    } catch (error: any) {
      if (createdUid && createdViaAdminAuth) {
        try { await getAdminServices().auth.deleteUser(createdUid); } catch (cleanupError) { console.error('Could not roll back invited account:', cleanupError); }
      }
      if (error?.code === 'auth/email-already-exists') return res.status(409).json({ error: 'An account already exists for this email address.' });
      console.error('Administrator invitation failed:', error);
      return res.status(500).json({ error: 'Could not create the administrator invitation. Please try again.' });
    }
  });

  app.get('/api/admin/customers', requireAdmin, async (req, res) => {
    try {
      const db = req.adminContext.db;
      const snapshot = await db.collection('customers').orderBy('createdAt', 'desc').limit(300).get();
      return res.json({ customers: snapshot.docs.map((item) => ({ id: item.id, ...item.data(), createdAt: toIso(item.data().createdAt) })) });
    } catch (error) { console.error(error); return res.status(500).json({ error: 'Could not load customer records.' }); }
  });

  app.post('/api/admin/customers', requireAdmin, async (req, res) => {
    try {
      const name = String(req.body.name || '').trim();
      const phone = String(req.body.phone || '').trim();
      const email = String(req.body.email || '').trim().toLowerCase();
      const validEmail = !email || (email.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email));
      if (name.length < 2 || name.length > 120 || phone.length < 6 || phone.length > 30 || !validEmail) {
        return res.status(400).json({ error: 'Enter a valid customer name, phone number and email address.' });
      }
      const ctx = req.adminContext;
      const customerCollection = ctx.db.collection('customers');
      const customerRef = customerCollection.doc();
      let customerCode = '';
      // Use a 64-bit random suffix and check for an existing code before saving.
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = makeReference('SMC-C', 8);
        const duplicate = await customerCollection.where('customerCode', '==', candidate).limit(1).get();
        if (duplicate.empty) {
          customerCode = candidate;
          break;
        }
      }
      if (!customerCode) return res.status(503).json({ error: 'Could not generate a unique customer ID. Please try again.' });
      await customerRef.set({ customerCode, name, phone, email: email || null, createdAt: FieldValue.serverTimestamp(), createdBy: ctx.uid, createdByName: ctx.name });
      return res.status(201).json({ id: customerRef.id, customerCode });
    } catch (error) { console.error(error); return res.status(500).json({ error: 'Could not save the customer record.' }); }
  });

  app.get('/api/admin/applications', requireAdmin, async (req, res) => {
    try {
      const db = req.adminContext.db;
      const [apps, customerDocs] = await Promise.all([
        db.collection('service_applications').orderBy('createdAt', 'desc').limit(300).get(),
        db.collection('customers').limit(500).get()
      ]);
      const customerMap = new Map(customerDocs.docs.map((doc) => [doc.id, doc.data()]));
      const applications = apps.docs.map((doc) => {
        const data = doc.data();
        const customer = customerMap.get(data.customerId) || {};
        return { id: doc.id, trackingRef: data.trackingRef, customerId: data.customerId, customerName: customer.name || 'Unknown customer', serviceName: data.serviceName, status: data.status, customerVisibleNote: data.customerVisibleNote || '', createdAt: toIso(data.createdAt), updatedAt: toIso(data.updatedAt) };
      });
      return res.json({ applications });
    } catch (error) { console.error(error); return res.status(500).json({ error: 'Could not load service applications.' }); }
  });

  app.post('/api/admin/applications', requireAdmin, async (req, res) => {
    try {
      const customerId = String(req.body.customerId || '').trim();
      const serviceName = String(req.body.serviceName || '').trim();
      if (!customerId || serviceName.length < 2 || serviceName.length > 120) return res.status(400).json({ error: 'Choose a customer and enter a valid service name.' });
      const ctx = req.adminContext;
      const customer = await ctx.db.collection('customers').doc(customerId).get();
      if (!customer.exists) return res.status(404).json({ error: 'Customer record not found.' });
      const ref = ctx.db.collection('service_applications').doc();
      const applications = ctx.db.collection('service_applications');
      let trackingRef = '';
      // Five random characters from a 32-character alphabet; verify uniqueness before issuing.
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const candidate = makeTrackingCode();
        const duplicate = await applications.where('trackingRef', '==', candidate).limit(1).get();
        if (duplicate.empty) { trackingRef = candidate; break; }
      }
      if (!trackingRef) return res.status(503).json({ error: 'Could not generate a unique tracking code. Please try again.' });
      const note = 'We have received your application.';
      const historyRef = ctx.db.collection('service_history').doc();
      const batch = ctx.db.batch();
      batch.set(ref, { trackingRef, customerId, serviceName, status: 'Received', customerVisibleNote: note, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), createdBy: ctx.uid });
      batch.set(historyRef, { applicationId: ref.id, status: 'Received', customerVisibleNote: note, internalNote: '', createdBy: ctx.uid, createdAt: FieldValue.serverTimestamp() });
      await batch.commit();
      return res.status(201).json({ id: ref.id, trackingRef });
    } catch (error) { console.error(error); return res.status(500).json({ error: 'Could not create the service application.' }); }
  });

  app.patch('/api/admin/applications/:id', requireAdmin, async (req, res) => {
    try {
      const status = String(req.body.status || '');
      const customerVisibleNote = String(req.body.customerVisibleNote || '').trim().slice(0, 500);
      const internalNote = String(req.body.internalNote || '').trim().slice(0, 2000);
      if (!statuses.includes(status)) return res.status(400).json({ error: 'Choose a valid application status.' });
      const ctx = req.adminContext;
      const ref = ctx.db.collection('service_applications').doc(req.params.id);
      const current = await ref.get();
      if (!current.exists) return res.status(404).json({ error: 'Application not found.' });
      const previousStatus = current.data().status || 'Received';
      const historyRef = ctx.db.collection('service_history').doc();
      const batch = ctx.db.batch();
      batch.update(ref, { status, customerVisibleNote, updatedAt: FieldValue.serverTimestamp(), updatedBy: ctx.uid });
      batch.set(historyRef, { applicationId: ref.id, previousStatus, status, customerVisibleNote, internalNote, createdBy: ctx.uid, createdAt: FieldValue.serverTimestamp() });
      await batch.commit();
      return res.json({ success: true });
    } catch (error) { console.error(error); return res.status(500).json({ error: 'Could not update the application.' }); }
  });

  app.patch('/api/admin/users/:uid/role', requireAdmin, async (req, res) => {
    try {
      const ctx = req.adminContext;
      if (ctx.role !== 'Super Admin') return res.status(403).json({ error: 'Only the owner can change administrator roles.' });
      if (req.params.uid === ctx.uid) return res.status(400).json({ error: 'You cannot change your own role.' });
      const role = req.body.role;
      if (!['Admin', 'Super Admin'].includes(role)) return res.status(400).json({ error: 'Invalid role.' });
      const usersQuery = ctx.db.collection('users').where('id', '==', req.params.uid).limit(1);
      const auditRef = ctx.db.collection('admin_audit_logs').doc();
      await ctx.db.runTransaction(async (transaction) => {
        const users = await transaction.get(usersQuery);
        if (users.empty) {
          const missingUser = new Error('USER_NOT_FOUND');
          throw missingUser;
        }
        const target = users.docs[0];
        const targetProfile = target.data();
        const previousRole = targetProfile.role;
        if (targetProfile.invitationStatus === 'pending' && role === 'Super Admin') {
          const pendingInvitation = new Error('PENDING_INVITATION_ROLE_LOCKED');
          throw pendingInvitation;
        }
        if (previousRole === 'Super Admin' && role === 'Admin') {
          const superAdmins = await transaction.get(ctx.db.collection('users').where('role', '==', 'Super Admin'));
          if (superAdmins.size <= 1) {
            const lastSuperAdmin = new Error('LAST_SUPER_ADMIN');
            throw lastSuperAdmin;
          }
        }
        transaction.update(target.ref, { role, roleUpdatedAt: FieldValue.serverTimestamp(), roleUpdatedBy: ctx.uid });
        transaction.set(ctx.db.collection('admin_access').doc(req.params.uid), {
          uid: req.params.uid,
          role,
          status: targetProfile.status === 'suspended' || targetProfile.invitationStatus === 'pending' ? 'inactive' : 'active',
          syncedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
        transaction.set(auditRef, {
          action: 'administrator_role_changed',
          actorUid: ctx.uid,
          targetUid: req.params.uid,
          previousRole: previousRole || null,
          newRole: role,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
      return res.json({ success: true, role });
    } catch (error) {
      if (error?.message === 'USER_NOT_FOUND') return res.status(404).json({ error: 'User not found.' });
      if (error?.message === 'LAST_SUPER_ADMIN') return res.status(409).json({ error: 'At least one Super Admin must remain active.' });
      if (error?.message === 'PENDING_INVITATION_ROLE_LOCKED') return res.status(409).json({ error: 'A pending invitation must be accepted as Admin before any role change.' });
      console.error(error);
      return res.status(500).json({ error: 'Could not update the user role.' });
    }
  });

  const contactAttempts = new Map();
  app.post('/api/public/contact', async (req, res) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const now = Date.now();
      const attempt = contactAttempts.get(ip);
      if (attempt && attempt.resetAt > now && attempt.count >= 6) {
        return res.status(429).json({ error: 'Too many messages. Please wait before sending another.' });
      }
      if (!attempt || attempt.resetAt <= now) contactAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
      else contactAttempts.set(ip, { count: attempt.count + 1, resetAt: attempt.resetAt });

      const name = String(req.body.name || '').trim();
      const email = String(req.body.email || '').trim().toLowerCase();
      const phone = String(req.body.phone || '').trim();
      const subject = String(req.body.subject || '').trim();
      const message = String(req.body.message || '').trim();
      if (name.length < 2 || name.length > 120 || email.length < 5 || email.length > 160
        || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
        || phone.length > 30 || subject.length < 2 || subject.length > 160
        || message.length < 5 || message.length > 5000) {
        return res.status(400).json({ error: 'Please check the contact form fields and try again.' });
      }

      const db = getAdminServices().db;
      await db.collection('messages').add({
        name, email, phone, subject, message,
        status: 'Unread',
        created_at: new Date().toISOString(),
      });
      return res.status(201).json({ success: true });
    } catch (error) {
      console.error('Public contact submission failed:', error);
      return res.status(503).json({ error: 'Your message could not be submitted right now. Please try again later.' });
    }
  });

  const subscriptionAttempts = new Map();
  app.post('/api/public/subscribe', async (req, res) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const now = Date.now();
      const attempt = subscriptionAttempts.get(ip);
      if (attempt && attempt.resetAt > now && attempt.count >= 8) {
        return res.status(429).json({ error: 'Too many subscription attempts. Please wait and try again.' });
      }
      if (!attempt || attempt.resetAt <= now) subscriptionAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
      else subscriptionAttempts.set(ip, { count: attempt.count + 1, resetAt: attempt.resetAt });

      const email = String(req.body.email || '').trim().toLowerCase();
      if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
      }
      const db = getAdminServices().db;
      const existing = await db.collection('subscribers').where('email', '==', email).limit(1).get();
      if (!existing.empty) return res.json({ success: true, alreadySubscribed: true });
      const subscriberId = createHash('sha256').update(email).digest('hex');
      const subscriberRef = db.collection('subscribers').doc(subscriberId);
      let alreadySubscribed = false;
      try {
        await subscriberRef.create({
          email,
          name: '',
          status: 'Active',
          created_at: new Date().toISOString(),
        });
      } catch (writeError) {
        // A deterministic document ID makes repeated subscriptions idempotent.
        if (writeError?.code !== 6 && writeError?.code !== 'already-exists') throw writeError;
        alreadySubscribed = true;
      }
      return res.json({ success: true, alreadySubscribed });
    } catch (error) {
      console.error('Public newsletter subscription failed:', error);
      return res.status(503).json({ error: 'Subscription is temporarily unavailable. Please try again later.' });
    }
  });

  const trackingAttempts = new Map();
  app.post('/api/public/track', async (req, res) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const now = Date.now();
      const attempt = trackingAttempts.get(ip);
      if (attempt && attempt.resetAt > now && attempt.count >= 12) return res.status(429).json({ error: 'Too many attempts. Please wait and try again.' });
      if (!attempt || attempt.resetAt <= now) trackingAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
      else trackingAttempts.set(ip, { count: attempt.count + 1, resetAt: attempt.resetAt });
      const reference = String(req.body.reference || '').trim().toUpperCase();
      if (!/^SMC-[A-HJ-NP-Z2-9]{5}$/.test(reference)) return res.status(400).json({ error: 'Enter your 5-character SMC tracking code.' });
      const db = getAdminServices().db;
      const matches = await db.collection('service_applications').where('trackingRef', '==', reference).limit(1).get();
      const application = matches.docs[0];
      if (!application) return res.status(404).json({ error: 'We could not find an application with that tracking code. Check the code and try again.' });
      const data = application.data();
      const customer = await db.collection('customers').doc(data.customerId).get();
      const displayName = String(customer.data()?.name || 'Customer').trim();
      const historySnapshot = await db.collection('service_history').where('applicationId', '==', application.id).get();
      const history = historySnapshot.docs
        .sort((a, b) => (a.data().createdAt?.toMillis?.() || 0) - (b.data().createdAt?.toMillis?.() || 0))
        .map((item) => ({ status: item.data().status, note: item.data().customerVisibleNote || '', createdAt: toIso(item.data().createdAt) }));
      const existingReview = await db.collection('customer_reviews').doc(application.id).get();
      return res.json({
        trackingRef: data.trackingRef, customerName: displayName, serviceName: data.serviceName,
        status: data.status, customerVisibleNote: data.customerVisibleNote || '', history,
        reviewSubmitted: existingReview.exists,
        canReview: data.status === 'Successful' && !existingReview.exists,
      });
    } catch (error) {
      console.error('Public tracking failed:', error);
      return res.status(503).json({ error: 'Tracking is temporarily unavailable. Please contact our office.' });
    }
  });



  const reviewAttempts = new Map();
  app.post('/api/public/review', async (req, res) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const now = Date.now();
      const attempt = reviewAttempts.get(ip);
      if (attempt && attempt.resetAt > now && attempt.count >= 6) return res.status(429).json({ error: 'Too many review attempts. Please wait and try again.' });
      if (!attempt || attempt.resetAt <= now) reviewAttempts.set(ip, { count: 1, resetAt: now + 60 * 60 * 1000 });
      else reviewAttempts.set(ip, { count: attempt.count + 1, resetAt: attempt.resetAt });

      const reference = String(req.body.reference || '').trim().toUpperCase();
      const rating = Number(req.body.rating);
      const testimonial = String(req.body.testimonial || '').trim();
      if (!/^SMC-[A-HJ-NP-Z2-9]{5}$/.test(reference)) return res.status(400).json({ error: 'Enter your 5-character SMC tracking code.' });
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ error: 'Choose a rating from 1 to 5 stars.' });
      if (testimonial.length < 10 || testimonial.length > 1500) return res.status(400).json({ error: 'Your review must be between 10 and 1,500 characters.' });

      const db = getAdminServices().db;
      const matches = await db.collection('service_applications').where('trackingRef', '==', reference).limit(1).get();
      const application = matches.docs[0];
      if (!application) return res.status(404).json({ error: 'We could not find an application with that tracking code. Check the code and try again.' });
      const data = application.data();
      if (data.status !== 'Successful') return res.status(403).json({ error: 'You can submit a testimonial after your service has been marked Successful.' });

      const customer = await db.collection('customers').doc(data.customerId).get();
      const displayName = String(customer.data()?.name || 'Customer').trim();
      const reviewRef = db.collection('customer_reviews').doc(application.id);
      await reviewRef.create({
        applicationId: application.id, customerId: data.customerId,
        trackingRef: data.trackingRef, author: displayName, serviceName: data.serviceName,
        rating, testimonial, status: 'Pending',
        submittedAt: FieldValue.serverTimestamp(),
      });
      return res.status(201).json({ success: true, message: 'Thank you. Your review has been submitted for approval.' });
    } catch (error) {
      if (error?.code === 6 || error?.code === 'already-exists') return res.status(409).json({ error: 'A review has already been submitted for this service.' });
      console.error('Customer review submission failed:', error);
      return res.status(503).json({ error: 'Review submission is temporarily unavailable. Please try again later.' });
    }
  });

  app.get('/api/admin/customer-reviews', requireAdmin, async (req, res) => {
    try {
      const snapshot = await req.adminContext.db.collection('customer_reviews').limit(500).get();
      const reviews = snapshot.docs.map((doc) => ({
        id: doc.id, ...doc.data(), submittedAt: toIso(doc.data().submittedAt),
        moderatedAt: toIso(doc.data().moderatedAt),
      })).sort((a, b) => new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime());
      return res.json({ reviews });
    } catch (error) { console.error(error); return res.status(500).json({ error: 'Could not load customer reviews.' }); }
  });

  app.patch('/api/admin/customer-reviews/:id', requireAdmin, async (req, res) => {
    try {
      const status = String(req.body.status || '');
      if (!['Approved', 'Rejected'].includes(status)) return res.status(400).json({ error: 'Choose Approved or Rejected.' });
      const db = req.adminContext.db;
      const reviewRef = db.collection('customer_reviews').doc(req.params.id);
      const reviewSnapshot = await reviewRef.get();
      if (!reviewSnapshot.exists) return res.status(404).json({ error: 'Customer review not found.' });
      const review = reviewSnapshot.data();
      const existingPublic = await db.collection('testimonials').where('sourceReviewId', '==', reviewRef.id).limit(1).get();
      const batch = db.batch();
      batch.update(reviewRef, { status, moderatedAt: FieldValue.serverTimestamp(), moderatedBy: req.adminContext.uid });
      if (status === 'Approved') {
        const publicRef = existingPublic.empty
          ? db.collection('testimonials').doc()
          : existingPublic.docs[0].ref;
        // Resolve the current customer record so older reviews created while
        // names were masked are also published with the customer's full name.
        const customerSnapshot = review.customerId
          ? await db.collection('customers').doc(review.customerId).get()
          : null;
        const fullCustomerName = String(customerSnapshot?.data()?.name || review.author || 'Verified customer').trim();
        const publicData = {
          author: fullCustomerName,
          role: review.serviceName || 'Customer',
          content: review.testimonial,
          rating: String(review.rating || 5),
          avatarUrl: null,
          isPublished: true,
          sourceReviewId: reviewRef.id,
          createdAt: existingPublic.empty
            ? FieldValue.serverTimestamp()
            : (existingPublic.docs[0].data().createdAt || FieldValue.serverTimestamp()),
        };
        batch.set(publicRef, publicData, { merge: true });
      } else if (!existingPublic.empty) {
        batch.update(existingPublic.docs[0].ref, { isPublished: false });
      }
      // Keep the moderation decision and its public-facing effect in one atomic write.
      await batch.commit();
      return res.json({ success: true, status });
    } catch (error) { console.error(error); return res.status(500).json({ error: 'Could not moderate this customer review.' }); }
  });

  // Template generator for emails
const generateEmailTemplate = (title, contentHtml) => {
  return `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    <style>
      body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; background-color: #f4f4f5; margin: 0; padding: 0; }
      .container { max-width: 600px; margin: 40px auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.05); }
      .header { background-color: #1a2332; padding: 30px 40px; text-align: center; }
      .header img { height: 60px; max-width: 100%; }
      .content { padding: 40px; color: #3f3f46; line-height: 1.6; font-size: 16px; }
      .content h1 { color: #1a2332; font-size: 24px; margin-top: 0; margin-bottom: 24px; font-weight: 600; }
      .content h2 { color: #cca352; font-size: 20px; margin-top: 0; margin-bottom: 16px; font-weight: 500; }
      .footer { background-color: #f8fafc; padding: 30px 40px; text-align: center; border-top: 1px solid #e2e8f0; }
      .footer p { color: #64748b; font-size: 14px; margin: 0 0 10px 0; }
      .footer a { color: #cca352; text-decoration: none; font-weight: 500; }
      .btn { display: inline-block; background-color: #cca352; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600; margin-top: 20px; }
      table.data-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
      table.data-table th, table.data-table td { padding: 12px; text-align: left; border-bottom: 1px solid #e2e8f0; }
      table.data-table th { background-color: #f8fafc; color: #475569; font-weight: 600; width: 30%; }
      .img-featured { width: 100%; max-height: 300px; object-fit: cover; border-radius: 8px; margin-bottom: 20px; }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header">
        <h1 style="color:#cca352; margin:0; font-size: 28px; letter-spacing: 1px;">Sohibul Minsor Classic</h1>
      </div>
      <div class="content">
        ${contentHtml}
      </div>
      <div class="footer">
        <p>&copy; ${new Date().getFullYear()} Sohibul Minsor Classic Ltd. All rights reserved.</p>
        <p>Shop B3, Emirate Plaza, Opposite Abanik Filling Station, Saw Mill Area, Ilorin, Kwara State, Nigeria.</p>
        <p><a href="https://sohibulminsorclassic.com">www.sohibulminsorclassic.com</a> | <a href="mailto:info@sohibulminsorclassic.com">info@sohibulminsorclassic.com</a></p>
        <p style="margin-top: 15px; font-size: 12px;">
          <a href="https://sohibulminsorclassic.com/unsubscribe" style="color: #94a3b8; text-decoration: underline;">Unsubscribe from our newsletter</a>
        </p>
      </div>
    </div>
  </body>
  </html>
  `;
};

  // Function Invocation Mock (Email Integration)
  app.post('/api/functions/:functionName', async (req, res) => {
    try {
      const { functionName } = req.params;
      const payload = req.body.body || req.body;
      
      console.log(`Invoked edge function: ${functionName}`);
      
      if (functionName === 'send-mail' || functionName === 'email-handler') {
        const bodyPayload = payload.payload || payload;
        
        const type = bodyPayload.type || payload.type;
        let subject = bodyPayload.subject || 'Notification from Sohibul Minsor Classic';
        
        let to = [];
        if (bodyPayload.subscribers && Array.isArray(bodyPayload.subscribers)) {
          to = bodyPayload.subscribers;
        } else if (bodyPayload.email) {
          to = [bodyPayload.email];
        } else if (type === 'contact') {
          to = ['info@sohibulminsorclassic.com'];
        } else {
           to = ['info@sohibulminsorclassic.com'];
        }
        
        if (to.length === 0) {
          return res.json({ success: false, message: 'No recipients provided' });
        }
        
        // Build responsive HTML based on type
        let finalHtml = '';
        if (type === 'contact') {
          finalHtml = generateEmailTemplate('New Contact Message', `
            <h1>New Contact Message</h1>
            <p>You have received a new message from the website contact form.</p>
            <table class="data-table">
              <tr><th>Name</th><td>${bodyPayload.name || 'N/A'}</td></tr>
              <tr><th>Email</th><td>${bodyPayload.email || 'N/A'}</td></tr>
              <tr><th>Phone</th><td>${bodyPayload.phone || 'N/A'}</td></tr>
              <tr><th>Service</th><td>${bodyPayload.subject || 'N/A'}</td></tr>
            </table>
            <h2>Message Content</h2>
            <div style="background-color: #f8fafc; padding: 20px; border-radius: 8px; border-left: 4px solid #cca352; margin-top:10px;">
              ${(bodyPayload.message || bodyPayload.html || '').replace(/<[^>]+>/g, '')}
            </div>
          `);
        } else if (type === 'welcome') {
          subject = 'Welcome to Sohibul Minsor Classic!';
          finalHtml = generateEmailTemplate(subject, `
            <h1>Welcome to Our Community!</h1>
            <p>Thank you for subscribing to the Sohibul Minsor Classic newsletter.</p>
            <p>We are thrilled to have you with us. You will now receive exclusive updates on our premium travel packages, Hajj & Umrah services, scholarships, and special offers.</p>
            <p>If you have any questions, feel free to reply to this email or contact our support team.</p>
            <center><a href="https://sohibulminsorclassic.com" class="btn">Explore Our Services</a></center>
          `);
        } else if (type === 'newsletter') {
          subject = bodyPayload.subject || 'Latest Updates from Sohibul Minsor Classic';
          finalHtml = generateEmailTemplate(subject, `
            <h1 class="title">${bodyPayload.title || bodyPayload.subject || 'New Update'}</h1>
            ${bodyPayload.image ? `<img src="${bodyPayload.image}" class="img-featured" alt="Featured Image" />` : ''}
            <div class="summary">${bodyPayload.content || ''}</div>
            <div class="btn-container">
              <a href="https://sohibulminsorclassic.com/news" class="btn">Read More</a>
            </div>
          `);
        } else {
           // Fallback to provided HTML but wrapped in template
           finalHtml = generateEmailTemplate(subject, bodyPayload.html || '<p>You have a new notification.</p>');
        }

        
        
        // Helper to send individual email
        const sendIndividualEmail = async (recipient, finalHtml) => {
          if (process.env.RESEND_API_KEY) {
             const { Resend } = await import('resend');
             const resend = new Resend(process.env.RESEND_API_KEY);
             const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
             await resend.emails.send({
               from: `Sohibul Minsor Classic <${fromEmail}>`,
               to: recipient,
               subject: subject,
               html: finalHtml
             });
             return true;
          }
          
          const gmailUser = process.env.GMAIL_USER || 'info@sohibulminsorclassic.com';
          const gmailPass = process.env.GMAIL_APP_PASSWORD;
          if (gmailUser && gmailPass) {
            const nodemailer = (await import('nodemailer')).default;
            const transporter = nodemailer.createTransport({
              service: 'gmail',
              auth: { user: gmailUser, pass: gmailPass }
            });
            await transporter.sendMail({
              from: `"Sohibul Minsor Classic" <${gmailUser}>`,
              to: recipient,
              subject: subject,
              html: finalHtml
            });
            return true;
          }
          
          console.log(`[MOCK] Email sent to ${recipient}`);
          return true;
        };

        let successes = 0;
        let failures = 0;
        
        try {
          if (process.env.RESEND_API_KEY) {
             const { Resend } = await import('resend');
             const resend = new Resend(process.env.RESEND_API_KEY);
             const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
             
             const chunkSize = 50;
             for (let i = 0; i < to.length; i += chunkSize) {
               const chunk = to.slice(i, i + chunkSize);
               await resend.emails.send({
                 from: `Sohibul Minsor Classic <${fromEmail}>`,
                 to: fromEmail,
                 bcc: chunk,
                 subject: subject,
                 html: finalHtml
               });
               successes += chunk.length;
             }
          } else {
            const gmailUser = process.env.GMAIL_USER || 'info@sohibulminsorclassic.com';
            const gmailPass = process.env.GMAIL_APP_PASSWORD;
            
            if (gmailUser && gmailPass) {
              const nodemailer = (await import('nodemailer')).default;
              const transporter = nodemailer.createTransport({
                service: 'gmail',
                auth: { user: gmailUser, pass: gmailPass }
              });
              
              await transporter.sendMail({
                from: `"Sohibul Minsor Classic" <${gmailUser}>`,
                to: gmailUser,
                bcc: to,
                subject: subject,
                html: finalHtml
              });
              successes = to.length;
            } else {
              console.log(`[MOCK] Bulk email sent to ${to.length} recipients via bcc`);
              successes = to.length;
            }
          }
        } catch (err) {
          console.error('Failed bulk email send:', err);
          failures = to.length;
        }

        return res.json({ 
          success: true, 
          message: `Emails processed. Successes: ${successes}, Failures: ${failures}`
        });
      }

      res.json({ success: true, message: `Function ${functionName} executed` });

    } catch (error: any) {
      console.error('Function error:', error);
      res.status(500).json({ error: 'Request could not be completed. Please try again.' });
    }
  });


  // Global error handler for API routes
  app.use('/api', (err, req, res, next) => {
    console.error('API Error:', err);
    const status = err.status || 500;
    res.status(status).json({
      success: false,
      error: status >= 500 ? 'Internal Server Error' : (err.message || 'Request failed')
    });
  });

  return app;
}

async function startServer() {
  const app = createApiApp();
  const PORT = Number(process.env.PORT) || 3000;

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    // Express v5 syntax:
    app.get('*all', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}
