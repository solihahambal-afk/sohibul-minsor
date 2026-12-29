// server/apiApp.ts (Vercel ESM bundle)
import express from "express";
import cors from "cors";
import { FieldValue } from "firebase-admin/firestore";

// server/firebaseAdmin.ts
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  cert,
  getApp as getAdminApp,
  getApps as getAdminApps,
  initializeApp as initializeAdminApp
} from "firebase-admin/app";
import { getAuth as getFirebaseAdminAuth } from "firebase-admin/auth";
import { getFirestore as getFirebaseAdminFirestore } from "firebase-admin/firestore";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "sohibul-minsor-classic",
  appId: "1:746643541652:web:258b5160c6ffee86822e81",
  apiKey: "AIzaSyBzlcXWpg-diY1TpxkLoUo9U9QodhG2xi8",
  authDomain: "sohibul-minsor-classic.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-sohibulminsorcla-fa50c062-0168-452c-8692-fd3e5b9caf23",
  storageBucket: "sohibul-minsor-classic.firebasestorage.app",
  messagingSenderId: "746643541652",
  measurementId: "",
  oAuthClientId: "746643541652-q5cqvpcbhnivhd83g2tchpcnm9eoscrj.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// server/firebaseAdmin.ts
var FirebaseAdminConfigError = class extends Error {
  constructor(message) {
    super(message);
    this.code = "FIREBASE_ADMIN_CONFIG_ERROR";
    this.name = "FirebaseAdminConfigError";
  }
};
var DEFAULT_FIREBASE_CONFIG = {
  projectId: firebase_applet_config_default.projectId || "sohibul-minsor-classic",
  firestoreDatabaseId: firebase_applet_config_default.firestoreDatabaseId || "ai-studio-sohibulminsorcla-fa50c062-0168-452c-8692-fd3e5b9caf23",
  apiKey: firebase_applet_config_default.apiKey
};
function loadFirebaseConfig(cwd = process.cwd()) {
  const candidates = [path.join(cwd, "firebase-applet-config.json")];
  try {
    const moduleDir = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(path.resolve(moduleDir, "..", "firebase-applet-config.json"));
  } catch {
  }
  if (typeof __dirname !== "undefined") {
    candidates.push(path.resolve(__dirname, "..", "firebase-applet-config.json"));
  }
  for (const configPath of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(configPath, "utf8"));
      return { ...DEFAULT_FIREBASE_CONFIG, ...parsed };
    } catch {
    }
  }
  return { ...DEFAULT_FIREBASE_CONFIG };
}
function parseServiceAccountJson(rawJson, expectedProjectId) {
  const trimmed = typeof rawJson === "string" ? rawJson.trim() : "";
  if (!trimmed) {
    throw new FirebaseAdminConfigError("FIREBASE_SERVICE_ACCOUNT_JSON environment variable is not set.");
  }
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new FirebaseAdminConfigError("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new FirebaseAdminConfigError("FIREBASE_SERVICE_ACCOUNT_JSON must be a JSON object.");
  }
  const record = parsed;
  const projectId = String(record.project_id ?? record.projectId ?? "").trim();
  const clientEmail = String(record.client_email ?? record.clientEmail ?? "").trim();
  const rawPrivateKey = String(record.private_key ?? record.privateKey ?? "").trim();
  const privateKey = rawPrivateKey.replace(/\\n/g, "\n");
  const missing = [];
  if (!projectId) missing.push("project_id");
  if (!clientEmail) missing.push("client_email");
  if (!privateKey) missing.push("private_key");
  if (missing.length > 0) {
    throw new FirebaseAdminConfigError(
      `FIREBASE_SERVICE_ACCOUNT_JSON is missing required field(s): ${missing.join(", ")}.`
    );
  }
  if (!clientEmail.includes("@")) {
    throw new FirebaseAdminConfigError("FIREBASE_SERVICE_ACCOUNT_JSON contains an invalid client_email.");
  }
  if (!privateKey.includes("-----BEGIN") || !privateKey.includes("PRIVATE KEY-----")) {
    throw new FirebaseAdminConfigError("FIREBASE_SERVICE_ACCOUNT_JSON contains an invalid private_key.");
  }
  if (expectedProjectId && projectId !== expectedProjectId) {
    throw new FirebaseAdminConfigError(
      `FIREBASE_SERVICE_ACCOUNT_JSON project_id does not match configured Firebase project (${expectedProjectId}).`
    );
  }
  return { projectId, clientEmail, privateKey };
}
function getOrInitializeAdminApp(env = process.env, firebaseConfig = loadFirebaseConfig()) {
  if (getAdminApps().length > 0) {
    return getAdminApp();
  }
  const configuredProjectId = firebaseConfig.projectId?.trim();
  const rawServiceAccount = env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawServiceAccount && rawServiceAccount.trim().length > 0) {
    const validated = parseServiceAccountJson(rawServiceAccount, configuredProjectId);
    const serviceAccount = {
      projectId: validated.projectId,
      clientEmail: validated.clientEmail,
      privateKey: validated.privateKey
    };
    return initializeAdminApp({
      credential: cert(serviceAccount),
      projectId: validated.projectId
    });
  }
  if (env.VERCEL) {
    throw new FirebaseAdminConfigError("FIREBASE_SERVICE_ACCOUNT_JSON must be configured in Vercel environment variables.");
  }
  if (!configuredProjectId) {
    throw new FirebaseAdminConfigError("Firebase projectId is missing in firebase-applet-config.json.");
  }
  return initializeAdminApp({ projectId: configuredProjectId });
}
function getAdminServices(env = process.env, firebaseConfig = loadFirebaseConfig()) {
  const adminApp = getOrInitializeAdminApp(env, firebaseConfig);
  const rawDatabaseId = (env.FIRESTORE_DATABASE_ID ?? firebaseConfig.firestoreDatabaseId ?? "").trim();
  if (!rawDatabaseId || rawDatabaseId === "(default)") {
    throw new FirebaseAdminConfigError("Configured Firestore database ID is missing or invalid.");
  }
  const db = getFirebaseAdminFirestore(adminApp, rawDatabaseId);
  return { auth: getFirebaseAdminAuth(adminApp), db };
}

// server/apiApp.ts
import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
function formatFromAddress(rawFrom, defaultName = "Sohibul Minsor Classic") {
  const cleaned = String(rawFrom || "").trim();
  if (!cleaned) return `${defaultName} <onboarding@resend.dev>`;
  if (cleaned.includes("<") && cleaned.includes(">")) {
    return cleaned;
  }
  return `${defaultName} <${cleaned}>`;
}
function extractBareEmail(rawFrom) {
  const cleaned = String(rawFrom || "").trim();
  const match = cleaned.match(/<([^>]+)>/);
  return (match ? match[1] : cleaned).trim();
}
function buildSmtpCandidates(env = process.env) {
  const gmailUser = String(env.GMAIL_USER || "").trim();
  const gmailPass = String(env.GMAIL_APP_PASSWORD || "").trim().replace(/\s+/g, "");
  const smtpUser = String(env.SMTP_USER || "").trim();
  const smtpPassRaw = String(env.SMTP_PASS || "").trim();
  const smtpHost = String(env.SMTP_HOST || "").trim();
  const smtpPort = Number(env.SMTP_PORT || 465);
  const candidates = [];
  const seen = /* @__PURE__ */ new Set();
  const pushUnique = (user, pass, host, port) => {
    if (!user || !pass) return;
    const normalizedPass = !host && /^[a-z0-9]{4}(?:\s+[a-z0-9]{4}){3}$/i.test(pass) ? pass.replace(/\s+/g, "") : pass;
    const key = `${user.toLowerCase()}|${host.toLowerCase()}|${port}|${normalizedPass.length}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ user, pass: normalizedPass, host, port });
  };
  if (gmailUser && gmailPass) {
    pushUnique(gmailUser, gmailPass, "", 465);
  }
  if (smtpUser && smtpPassRaw) {
    pushUnique(smtpUser, smtpPassRaw, smtpHost, smtpPort);
  }
  if (gmailUser && smtpPassRaw) {
    pushUnique(gmailUser, smtpPassRaw, "", 465);
  }
  return candidates;
}
function sanitizeMailError(err) {
  const raw = err instanceof Error ? err.message : String(err || "");
  return raw.replace(/re_[A-Za-z0-9_-]{8,}/g, "[redacted]").replace(/\b[a-z0-9]{16}\b/gi, (m) => /[a-z]/i.test(m) && /\d/.test(m) ? "[redacted]" : m).replace(/\s+/g, " ").trim().slice(0, 220);
}
var TRACKING_CODE_REGEX = /^SMC-[A-HJ-NP-Z2-9]{5}$/;
var LEGACY_TRACKING_REF_REGEX = /^SMC-[A-Z0-9-]{4,32}$/;
function escapeHtml(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function isAllowedOrigin(origin, env = process.env) {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, "");
  const allowed = /* @__PURE__ */ new Set([
    "https://sohibulminsorclassic.com",
    "https://www.sohibulminsorclassic.com",
    "http://localhost:3000",
    "http://127.0.0.1:3000"
  ]);
  if (env.VERCEL_URL) {
    allowed.add(`https://${env.VERCEL_URL.trim().replace(/^https?:\/\//, "")}`);
  }
  if (env.APP_URL) {
    allowed.add(env.APP_URL.trim().replace(/\/+$/, ""));
  }
  if (env.ALLOWED_ORIGINS) {
    for (const item of env.ALLOWED_ORIGINS.split(",")) {
      const cleaned = item.trim().replace(/\/+$/, "");
      if (cleaned) allowed.add(cleaned);
    }
  }
  if (allowed.has(normalized)) return true;
  if (/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(normalized)) return true;
  if (/^https:\/\/[a-z0-9-]+-sohibul[a-z0-9-]*\.vercel\.app$/i.test(normalized)) return true;
  return false;
}
function verifyLegacyPin(pin, pinHash, pinSalt) {
  try {
    const cleanPin = String(pin || "").trim();
    if (!cleanPin || !pinHash || !pinSalt) return false;
    const expected = Buffer.from(pinHash, "hex");
    const derived = scryptSync(cleanPin, pinSalt, expected.length);
    return expected.length === derived.length && timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}
function checkRateLimit(store, key, maxAttempts, windowMs, now = Date.now()) {
  if (store.size > 1e3) {
    for (const [entryKey, entry] of store.entries()) {
      if (entry.resetAt <= now) store.delete(entryKey);
    }
  }
  const attempt = store.get(key);
  if (attempt && attempt.resetAt > now && attempt.count >= maxAttempts) {
    return false;
  }
  if (!attempt || attempt.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
  } else {
    store.set(key, { count: attempt.count + 1, resetAt: attempt.resetAt });
  }
  return true;
}
function resolveUserProfileDocs(docs, uid) {
  if (!docs || docs.length === 0) return { primary: null, isSuspended: false };
  const isSuspended = docs.some((doc) => doc.data()?.status === "suspended");
  const exactDoc = docs.find((doc) => doc.id === uid);
  if (exactDoc) return { primary: exactDoc.data(), isSuspended };
  const superAdminDoc = docs.find((doc) => doc.data()?.role === "Super Admin");
  if (superAdminDoc) return { primary: superAdminDoc.data(), isSuspended };
  const adminDoc = docs.find((doc) => doc.data()?.role === "Admin");
  return { primary: (adminDoc || docs[0]).data(), isSuspended };
}
function createApiApp(deps = {}) {
  const resolveAdminServices = deps.getAdminServices ?? getAdminServices;
  const resolveFirebaseConfig = deps.loadFirebaseConfig ?? loadFirebaseConfig;
  const fetchFn = deps.fetchImpl ?? fetch;
  const app = express();
  app.set("trust proxy", 1);
  app.use(
    cors({
      origin(origin, callback) {
        if (isAllowedOrigin(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"]
    })
  );
  app.use(express.json({ limit: "5mb" }));
  app.use(express.urlencoded({ limit: "5mb", extended: true }));
  app.get("/api/health", async (req, res) => {
    try {
      const services = resolveAdminServices();
      await services.db.collection("settings").limit(1).get();
      return res.status(200).json({ status: "ok", database: "Connected" });
    } catch (error) {
      console.error("Health check failed:", error instanceof FirebaseAdminConfigError ? error.message : error?.message || error);
      return res.status(503).json({ status: "degraded", database: "Unavailable" });
    }
  });
  const requireAdmin = async (req, res, next) => {
    try {
      const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
      if (!token) return res.status(401).json({ error: "Please sign in to continue." });
      const services = resolveAdminServices();
      const decoded = await services.auth.verifyIdToken(token);
      const profiles = await services.db.collection("users").where("id", "==", decoded.uid).get();
      const { primary: profile, isSuspended } = resolveUserProfileDocs(profiles.docs, decoded.uid);
      const role = profile?.role;
      if (!profile || !["Admin", "Super Admin"].includes(role) || isSuspended || profile.invitationStatus === "pending") {
        await services.db.collection("admin_access").doc(decoded.uid).delete().catch((revokeError) => {
          console.error("Could not revoke stale administrator access:", revokeError);
        });
        return res.status(403).json({ error: "Your account is not authorised to manage customer records." });
      }
      await services.db.collection("admin_access").doc(decoded.uid).set({
        uid: decoded.uid,
        role,
        status: "active",
        syncedAt: FieldValue.serverTimestamp()
      }, { merge: true });
      req.adminContext = { uid: decoded.uid, role, name: profile.name || profile.full_name || decoded.email || "Administrator", db: services.db };
      return next();
    } catch (error) {
      console.error("Admin API authentication failed:", error instanceof FirebaseAdminConfigError ? error.message : error?.message || error);
      const message = String(error?.message || "");
      const isPermissionDenied = error?.code === 7 || message.includes("PERMISSION_DENIED");
      const unavailable = error instanceof FirebaseAdminConfigError || error?.code === "FIREBASE_ADMIN_CONFIG_ERROR" || message.includes("missing in firebase-applet-config.json");
      if (isPermissionDenied) {
        return res.status(503).json({ error: "Server database access is temporarily unavailable." });
      }
      return res.status(unavailable ? 503 : 401).json({ error: unavailable ? "Server configuration is incomplete." : "Your session could not be verified. Please sign in again." });
    }
  };
  const statuses = ["Received", "Under Review", "Processing", "Awaiting Documents", "Approved", "Successful", "Rejected", "Cancelled"];
  const toIso = (value) => {
    if (!value) return null;
    if (typeof value?.toDate === "function") {
      const d2 = value.toDate();
      return Number.isNaN(d2?.getTime?.()) ? null : d2.toISOString();
    }
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };
  const makeReference = (prefix, bytes = 6) => prefix + "-" + (/* @__PURE__ */ new Date()).getFullYear() + "-" + randomBytes(bytes).toString("hex").toUpperCase();
  const trackingAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const makeTrackingCode = () => "SMC-" + Array.from({ length: 5 }, () => trackingAlphabet[randomInt(0, trackingAlphabet.length)]).join("");
  app.post("/api/admin/invitations/activate", async (req, res) => {
    try {
      const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
      if (!token) return res.status(401).json({ error: "Please sign in to activate your invitation." });
      const services = resolveAdminServices();
      const decoded = await services.auth.verifyIdToken(token);
      const email = String(decoded.email || "").trim().toLowerCase();
      if (!email) return res.status(403).json({ error: "The signed-in account has no email address." });
      const matches = await services.db.collection("users").where("id", "==", decoded.uid).limit(1).get();
      if (matches.empty) return res.status(403).json({ error: "No administrator invitation exists for this account." });
      const profileRef = matches.docs[0].ref;
      const auditRef = services.db.collection("admin_audit_logs").doc();
      await services.db.runTransaction(async (transaction) => {
        const current = await transaction.get(profileRef);
        if (!current.exists) throw new Error("INVITATION_NOT_FOUND");
        const profile = current.data();
        if (String(profile.email || "").trim().toLowerCase() !== email || profile.role !== "Admin") {
          throw new Error("INVITATION_MISMATCH");
        }
        if (profile.invitationStatus === "accepted" && profile.status !== "suspended") return;
        if (profile.invitationStatus !== "pending") throw new Error("INVITATION_NOT_PENDING");
        transaction.update(profileRef, {
          status: "active",
          invitationStatus: "accepted",
          invitationAcceptedAt: FieldValue.serverTimestamp()
        });
        transaction.set(auditRef, {
          action: "administrator_invitation_accepted",
          actorUid: decoded.uid,
          targetUid: decoded.uid,
          assignedRole: "Admin",
          createdAt: FieldValue.serverTimestamp()
        });
      });
      return res.json({ success: true });
    } catch (error) {
      if (["INVITATION_NOT_FOUND", "INVITATION_MISMATCH", "INVITATION_NOT_PENDING"].includes(error?.message)) {
        return res.status(403).json({ error: "This administrator invitation cannot be activated." });
      }
      console.error("Administrator invitation activation failed:", error);
      return res.status(401).json({ error: "Could not verify and activate this invitation." });
    }
  });
  app.get("/api/admin/session", requireAdmin, (req, res) => {
    return res.json({ uid: req.adminContext.uid, role: req.adminContext.role, name: req.adminContext.name });
  });
  app.get("/api/admin/users", requireAdmin, async (req, res) => {
    try {
      if (req.adminContext.role !== "Super Admin") return res.status(403).json({ error: "Only the owner can view administrator accounts." });
      const snapshot = await req.adminContext.db.collection("users").limit(500).get();
      const byUid = /* @__PURE__ */ new Map();
      for (const item of snapshot.docs) {
        const data = item.data();
        const uid = String(data.id || item.id);
        const candidate = {
          id: uid,
          email: data.email || "",
          name: data.name || data.full_name || "Admin User",
          role: data.role || "Unassigned",
          status: data.status || "active",
          invitationStatus: data.invitationStatus || null,
          avatarUrl: data.avatarUrl || data.avatar_url || null
        };
        const existing = byUid.get(uid);
        if (!existing || candidate.role === "Super Admin" && existing.role !== "Super Admin" || candidate.name !== "Admin User" && existing.name === "Admin User") {
          byUid.set(uid, candidate);
        }
      }
      const users = Array.from(byUid.values()).sort((a, b) => {
        if (a.role === "Super Admin" && b.role !== "Super Admin") return -1;
        if (b.role === "Super Admin" && a.role !== "Super Admin") return 1;
        return a.email.localeCompare(b.email);
      });
      return res.json({ users });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error: "Could not load administrator accounts." });
    }
  });
  const sendFirebasePasswordSetupEmail = async (email, continueUrl) => {
    const cfg = resolveFirebaseConfig();
    const apiKey = String(cfg.apiKey || "").trim();
    if (!apiKey) return false;
    const sendRequest = async (includeContinueUrl) => {
      const payload = { requestType: "PASSWORD_RESET", email };
      if (includeContinueUrl && continueUrl) {
        payload.continueUrl = continueUrl;
      }
      const resp = await fetchFn(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      return resp.ok;
    };
    if (await sendRequest(true)) return true;
    return sendRequest(false);
  };
  const generateSafePasswordSetupLink = async (authService, email, continueUrl) => {
    if (continueUrl) {
      try {
        return await authService.generatePasswordResetLink(email, { url: continueUrl, handleCodeInApp: false });
      } catch (linkErr) {
        console.error("generatePasswordResetLink with continueUrl failed, retrying without continueUrl:", linkErr?.code || linkErr?.message || linkErr);
      }
    }
    return await authService.generatePasswordResetLink(email);
  };
  const deliverAdminInvitationEmail = async ({
    email,
    name,
    continueUrl,
    services,
    alreadySentAuthEmail = false
  }) => {
    const hasCustomMailer = Boolean(
      deps.dispatchEmail || process.env.RESEND_API_KEY || buildSmtpCandidates().length > 0
    );
    let generatedLink = null;
    let customMailerError = null;
    if (hasCustomMailer) {
      try {
        generatedLink = await generateSafePasswordSetupLink(services.auth, email, continueUrl);
        const inviteHtml = generateEmailTemplate(
          "Administrator Invitation \u2014 Sohibul Minsor Classic",
          `
            <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; color: #b58932;">Official Staff Invitation</p>
            <h1 style="margin: 0 0 20px 0; font-size: 24px; line-height: 1.3; color: #101927; font-weight: 700;">Welcome to the Admin Portal</h1>
            <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.65; color: #334155;">Assalamu Alaikum <strong>${escapeHtml(name)}</strong>,</p>
            <p style="margin: 0 0 20px 0; font-size: 15px; line-height: 1.65; color: #334155;">
              You have been invited to join the <strong>Sohibul Minsor Classic</strong> administration team. Your account has been prepared with the details below:
            </p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; margin: 0 0 24px 0; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">
              <tr>
                <td style="padding: 12px 16px; font-size: 13px; color: #64748b; font-weight: 600; border-bottom: 1px solid #e2e8f0; width: 34%;">Assigned Role</td>
                <td style="padding: 12px 16px; font-size: 14px; color: #101927; font-weight: 700; border-bottom: 1px solid #e2e8f0;">Admin</td>
              </tr>
              <tr>
                <td style="padding: 12px 16px; font-size: 13px; color: #64748b; font-weight: 600; border-bottom: 1px solid #e2e8f0;">Sign-In Email</td>
                <td style="padding: 12px 16px; font-size: 14px; color: #101927; border-bottom: 1px solid #e2e8f0;">${escapeHtml(email)}</td>
              </tr>
              <tr>
                <td style="padding: 12px 16px; font-size: 13px; color: #64748b; font-weight: 600;">Admin Portal</td>
                <td style="padding: 12px 16px; font-size: 14px;"><a href="${escapeHtml(continueUrl)}" style="color: #b58932; text-decoration: none; font-weight: 600;">${escapeHtml(continueUrl)}</a></td>
              </tr>
            </table>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 26px 0;">
              <tr>
                <td align="center">
                  <a href="${escapeHtml(generatedLink)}" style="display: inline-block; background-color: #cca352; color: #ffffff; text-decoration: none; font-size: 15px; font-weight: 700; padding: 14px 28px; border-radius: 8px; letter-spacing: 0.2px;">
                    Set Your Password &amp; Activate Account
                  </a>
                </td>
              </tr>
            </table>
            <div style="background-color: #fffbeb; border-left: 4px solid #cca352; padding: 14px 16px; border-radius: 6px; margin: 0 0 22px 0;">
              <p style="margin: 0 0 6px 0; font-size: 13px; font-weight: 700; color: #92400e;">How to get started</p>
              <ol style="margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.6; color: #78350f;">
                <li>Click the gold button above to create a secure password.</li>
                <li>Go to the Admin Portal and sign in using <strong>${escapeHtml(email)}</strong>.</li>
                <li>Your Admin access will activate automatically on your first sign-in.</li>
              </ol>
            </div>
            <p style="margin: 0 0 12px 0; font-size: 12px; line-height: 1.6; color: #64748b;">
              For your security, this private setup link expires automatically. If you were not expecting this invitation, you can safely ignore this message.
            </p>
            <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #94a3b8; word-break: break-all;">
              Button not working? Copy and paste this link into your browser:<br/>
              <a href="${escapeHtml(generatedLink)}" style="color: #64748b;">${escapeHtml(generatedLink)}</a>
            </p>
          `,
          { includeUnsubscribe: false }
        );
        const result = await dispatchEmail({
          to: [email],
          subject: "Admin Invitation \u2014 Sohibul Minsor Classic",
          html: inviteHtml,
          direct: true
        });
        if (result.sent) {
          return {
            emailSent: true,
            deliveryMethod: "branded_email",
            provider: result.provider,
            setupLink: generatedLink,
            fallbackReason: null
          };
        }
        customMailerError = "Email provider returned no successful deliveries.";
      } catch (mailError) {
        customMailerError = sanitizeMailError(mailError) || "Custom email delivery failed.";
        console.error("Branded invitation email delivery failed, falling back to auth email:", customMailerError);
      }
    }
    if (alreadySentAuthEmail) {
      return {
        emailSent: true,
        deliveryMethod: "auth_email",
        provider: "firebase_auth",
        setupLink: null,
        fallbackReason: customMailerError
      };
    }
    try {
      const authEmailSent = await sendFirebasePasswordSetupEmail(email, continueUrl);
      if (authEmailSent) {
        return {
          emailSent: true,
          deliveryMethod: "auth_email",
          provider: "firebase_auth",
          setupLink: null,
          fallbackReason: customMailerError
        };
      }
    } catch (authEmailError) {
      console.error("Direct password setup email failed:", authEmailError?.message || authEmailError);
    }
    if (!generatedLink) {
      try {
        generatedLink = await generateSafePasswordSetupLink(services.auth, email, continueUrl);
      } catch {
        generatedLink = null;
      }
    }
    return {
      emailSent: false,
      deliveryMethod: "manual_link",
      provider: "none",
      setupLink: generatedLink,
      fallbackReason: customMailerError
    };
  };
  app.post("/api/admin/users/invite", requireAdmin, async (req, res) => {
    let createdUid = null;
    let createdViaAdminAuth = false;
    try {
      const ctx = req.adminContext;
      if (ctx.role !== "Super Admin") return res.status(403).json({ error: "Only a Super Admin can invite administrators." });
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const email = String(body.email || "").trim().toLowerCase();
      const name = String(body.name || "").trim();
      if (name.length < 2 || name.length > 120 || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return res.status(400).json({ error: "Enter a valid name and email address." });
      }
      const existingProfile = await ctx.db.collection("users").where("email", "==", email).limit(1).get();
      if (!existingProfile.empty) {
        return res.status(409).json({ error: "An administrator account already exists for this email address." });
      }
      const services = resolveAdminServices();
      const temporaryPassword = randomBytes(48).toString("base64url");
      const continueUrl = process.env.ADMIN_INVITE_CONTINUE_URL || "https://www.sohibulminsorclassic.com/smc-dashboard";
      let alreadySentAuthEmail = false;
      try {
        try {
          await services.auth.getUserByEmail(email);
          return res.status(409).json({ error: "An account already exists for this email address." });
        } catch (lookupError) {
          if (lookupError?.code !== "auth/user-not-found") throw lookupError;
        }
        const invitedUser = await services.auth.createUser({ email, displayName: name, password: temporaryPassword, emailVerified: false, disabled: false });
        createdUid = invitedUser.uid;
        createdViaAdminAuth = true;
      } catch (adminAuthError) {
        const msg = String(adminAuthError?.message || "");
        const isCrossProjectAuthError = adminAuthError?.code === "auth/internal-error" || msg.includes("SERVICE_DISABLED") || msg.includes("PERMISSION_DENIED") || msg.includes("Identity Toolkit API");
        if (!isCrossProjectAuthError) throw adminAuthError;
        const cfg = resolveFirebaseConfig();
        if (!cfg.apiKey) throw adminAuthError;
        const signUpResp = await fetchFn(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${cfg.apiKey}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password: temporaryPassword, returnSecureToken: true })
        });
        const signUpPayload = await signUpResp.json().catch(() => ({}));
        if (!signUpResp.ok) {
          const reason = String(signUpPayload?.error?.message || "");
          if (reason.includes("EMAIL_EXISTS")) {
            return res.status(409).json({ error: "An account already exists for this email address." });
          }
          throw new Error(reason || "Could not create administrator account.");
        }
        createdUid = String(signUpPayload.localId);
        alreadySentAuthEmail = await sendFirebasePasswordSetupEmail(email, continueUrl);
      }
      const profileRef = ctx.db.collection("users").doc(createdUid);
      const auditRef = ctx.db.collection("admin_audit_logs").doc();
      const batch = ctx.db.batch();
      batch.set(profileRef, {
        id: createdUid,
        email,
        name,
        full_name: name,
        role: "Admin",
        status: "pending",
        invitationStatus: "pending",
        invitedAt: FieldValue.serverTimestamp(),
        invitedBy: ctx.uid,
        created_at: (/* @__PURE__ */ new Date()).toISOString(),
        createdAt: FieldValue.serverTimestamp()
      });
      batch.set(auditRef, {
        action: "administrator_invited",
        actorUid: ctx.uid,
        targetUid: createdUid,
        assignedRole: "Admin",
        createdAt: FieldValue.serverTimestamp()
      });
      await batch.commit();
      const delivery = await deliverAdminInvitationEmail({
        email,
        name,
        continueUrl,
        services,
        alreadySentAuthEmail
      });
      return res.status(201).json({
        success: true,
        email,
        name,
        role: "Admin",
        setupLink: delivery.setupLink,
        emailSent: delivery.emailSent,
        deliveryMethod: delivery.deliveryMethod,
        provider: delivery.provider,
        fallbackReason: delivery.fallbackReason
      });
    } catch (error) {
      if (createdUid && createdViaAdminAuth) {
        try {
          await resolveAdminServices().auth.deleteUser(createdUid);
        } catch (cleanupError) {
          console.error("Could not roll back invited account:", cleanupError);
        }
      }
      if (error?.code === "auth/email-already-exists") return res.status(409).json({ error: "An account already exists for this email address." });
      console.error("Administrator invitation failed:", error);
      return res.status(500).json({ error: "Could not create the administrator invitation. Please try again." });
    }
  });
  app.post("/api/admin/users/:uid/resend-invite", requireAdmin, async (req, res) => {
    try {
      const ctx = req.adminContext;
      if (ctx.role !== "Super Admin") {
        return res.status(403).json({ error: "Only a Super Admin can resend administrator invitations." });
      }
      const targetUid = String(req.params.uid || "").trim();
      if (!targetUid) return res.status(400).json({ error: "Invalid user ID." });
      const matches = await ctx.db.collection("users").where("id", "==", targetUid).get();
      const { primary: profile, isSuspended } = resolveUserProfileDocs(matches.docs, targetUid);
      if (!profile) return res.status(404).json({ error: "Administrator account not found." });
      if (isSuspended || profile.invitationStatus !== "pending") {
        return res.status(409).json({ error: "Only pending administrator invitations can be resent." });
      }
      const email = String(profile.email || "").trim().toLowerCase();
      const name = String(profile.name || profile.full_name || "Administrator").trim();
      if (!email) return res.status(400).json({ error: "This account does not have an email address." });
      const services = resolveAdminServices();
      const continueUrl = process.env.ADMIN_INVITE_CONTINUE_URL || "https://www.sohibulminsorclassic.com/smc-dashboard";
      const delivery = await deliverAdminInvitationEmail({
        email,
        name,
        continueUrl,
        services
      });
      await ctx.db.collection("admin_audit_logs").doc().set({
        action: "administrator_invitation_resent",
        actorUid: ctx.uid,
        targetUid,
        deliveryMethod: delivery.deliveryMethod,
        emailSent: delivery.emailSent,
        createdAt: FieldValue.serverTimestamp()
      });
      return res.json({
        success: true,
        email,
        name,
        emailSent: delivery.emailSent,
        deliveryMethod: delivery.deliveryMethod,
        provider: delivery.provider,
        setupLink: delivery.setupLink,
        fallbackReason: delivery.fallbackReason
      });
    } catch (error) {
      console.error("Could not resend administrator invitation:", error);
      return res.status(500).json({ error: "Could not resend the administrator invitation. Please try again." });
    }
  });
  app.get("/api/admin/customers", requireAdmin, async (req, res) => {
    try {
      const db = req.adminContext.db;
      const snapshot = await db.collection("customers").orderBy("createdAt", "desc").limit(300).get();
      return res.json({ customers: snapshot.docs.map((item) => ({ id: item.id, ...item.data(), createdAt: toIso(item.data().createdAt) })) });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error: "Could not load customer records." });
    }
  });
  app.post("/api/admin/customers", requireAdmin, async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const name = String(body.name || "").trim();
      const phone = String(body.phone || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const validEmail = !email || email.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
      if (name.length < 2 || name.length > 120 || phone.length < 6 || phone.length > 30 || !validEmail) {
        return res.status(400).json({ error: "Enter a valid customer name, phone number and email address." });
      }
      const ctx = req.adminContext;
      const customerCollection = ctx.db.collection("customers");
      const customerRef = customerCollection.doc();
      let customerCode = "";
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = makeReference("SMC-C", 8);
        const duplicate = await customerCollection.where("customerCode", "==", candidate).limit(1).get();
        if (duplicate.empty) {
          customerCode = candidate;
          break;
        }
      }
      if (!customerCode) return res.status(503).json({ error: "Could not generate a unique customer ID. Please try again." });
      await customerRef.set({ customerCode, name, phone, email: email || null, createdAt: FieldValue.serverTimestamp(), createdBy: ctx.uid, createdByName: ctx.name });
      return res.status(201).json({ id: customerRef.id, customerCode });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error: "Could not save the customer record." });
    }
  });
  app.get("/api/admin/applications", requireAdmin, async (req, res) => {
    try {
      const db = req.adminContext.db;
      const [apps, customerDocs] = await Promise.all([
        db.collection("service_applications").orderBy("createdAt", "desc").limit(300).get(),
        db.collection("customers").limit(500).get()
      ]);
      const customerMap = new Map(customerDocs.docs.map((doc) => [doc.id, doc.data()]));
      const applications = apps.docs.map((doc) => {
        const data = doc.data();
        const customer = customerMap.get(data.customerId) || {};
        return { id: doc.id, trackingRef: data.trackingRef, customerId: data.customerId, customerName: customer.name || "Unknown customer", serviceName: data.serviceName, status: data.status, customerVisibleNote: data.customerVisibleNote || "", createdAt: toIso(data.createdAt), updatedAt: toIso(data.updatedAt) };
      });
      return res.json({ applications });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error: "Could not load service applications." });
    }
  });
  app.post("/api/admin/applications", requireAdmin, async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const customerId = String(body.customerId || "").trim();
      const serviceName = String(body.serviceName || "").trim();
      if (!customerId || serviceName.length < 2 || serviceName.length > 120) return res.status(400).json({ error: "Choose a customer and enter a valid service name." });
      const ctx = req.adminContext;
      const customer = await ctx.db.collection("customers").doc(customerId).get();
      if (!customer.exists) return res.status(404).json({ error: "Customer record not found." });
      const ref = ctx.db.collection("service_applications").doc();
      const applications = ctx.db.collection("service_applications");
      let trackingRef = "";
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const candidate = makeTrackingCode();
        const duplicate = await applications.where("trackingRef", "==", candidate).limit(1).get();
        if (duplicate.empty) {
          trackingRef = candidate;
          break;
        }
      }
      if (!trackingRef) return res.status(503).json({ error: "Could not generate a unique tracking code. Please try again." });
      const note = "We have received your application.";
      const historyRef = ctx.db.collection("service_history").doc();
      const batch = ctx.db.batch();
      batch.set(ref, { trackingRef, customerId, serviceName, status: "Received", customerVisibleNote: note, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), createdBy: ctx.uid });
      batch.set(historyRef, { applicationId: ref.id, status: "Received", customerVisibleNote: note, internalNote: "", createdBy: ctx.uid, createdAt: FieldValue.serverTimestamp() });
      await batch.commit();
      return res.status(201).json({ id: ref.id, trackingRef });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error: "Could not create the service application." });
    }
  });
  app.patch("/api/admin/applications/:id", requireAdmin, async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const status = String(body.status || "");
      const customerVisibleNote = String(body.customerVisibleNote || "").trim().slice(0, 500);
      const internalNote = String(body.internalNote || "").trim().slice(0, 2e3);
      if (!statuses.includes(status)) return res.status(400).json({ error: "Choose a valid application status." });
      const ctx = req.adminContext;
      const ref = ctx.db.collection("service_applications").doc(req.params.id);
      const current = await ref.get();
      if (!current.exists) return res.status(404).json({ error: "Application not found." });
      const previousStatus = current.data().status || "Received";
      const historyRef = ctx.db.collection("service_history").doc();
      const batch = ctx.db.batch();
      batch.update(ref, { status, customerVisibleNote, updatedAt: FieldValue.serverTimestamp(), updatedBy: ctx.uid });
      batch.set(historyRef, { applicationId: ref.id, previousStatus, status, customerVisibleNote, internalNote, createdBy: ctx.uid, createdAt: FieldValue.serverTimestamp() });
      await batch.commit();
      return res.json({ success: true });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error: "Could not update the application." });
    }
  });
  app.patch("/api/admin/users/:uid/role", requireAdmin, async (req, res) => {
    try {
      const ctx = req.adminContext;
      if (ctx.role !== "Super Admin") return res.status(403).json({ error: "Only the owner can change administrator roles." });
      if (req.params.uid === ctx.uid) return res.status(400).json({ error: "You cannot change your own role." });
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const role = body.role;
      if (!["Admin", "Super Admin"].includes(role)) return res.status(400).json({ error: "Invalid role." });
      const usersQuery = ctx.db.collection("users").where("id", "==", req.params.uid);
      const auditRef = ctx.db.collection("admin_audit_logs").doc();
      await ctx.db.runTransaction(async (transaction) => {
        const users = await transaction.get(usersQuery);
        if (users.empty) {
          throw new Error("USER_NOT_FOUND");
        }
        const { primary: targetProfile, isSuspended } = resolveUserProfileDocs(users.docs, req.params.uid);
        const previousRole = targetProfile?.role;
        if (targetProfile?.invitationStatus === "pending" && role === "Super Admin") {
          throw new Error("PENDING_INVITATION_ROLE_LOCKED");
        }
        if (previousRole === "Super Admin" && role === "Admin") {
          const superAdmins = await transaction.get(ctx.db.collection("users").where("role", "==", "Super Admin"));
          const uniqueSuperAdminUids = new Set(
            superAdmins.docs.map((item) => String(item.data()?.id || item.id))
          );
          if (uniqueSuperAdminUids.size <= 1) {
            throw new Error("LAST_SUPER_ADMIN");
          }
        }
        for (const docSnap of users.docs) {
          transaction.update(docSnap.ref, { role, roleUpdatedAt: FieldValue.serverTimestamp(), roleUpdatedBy: ctx.uid });
        }
        transaction.set(ctx.db.collection("admin_access").doc(req.params.uid), {
          uid: req.params.uid,
          role,
          status: isSuspended || targetProfile?.invitationStatus === "pending" ? "inactive" : "active",
          syncedAt: FieldValue.serverTimestamp()
        }, { merge: true });
        transaction.set(auditRef, {
          action: "administrator_role_changed",
          actorUid: ctx.uid,
          targetUid: req.params.uid,
          previousRole: previousRole || null,
          newRole: role,
          createdAt: FieldValue.serverTimestamp()
        });
      });
      return res.json({ success: true, role });
    } catch (error) {
      if (error?.message === "USER_NOT_FOUND") return res.status(404).json({ error: "User not found." });
      if (error?.message === "LAST_SUPER_ADMIN") return res.status(409).json({ error: "At least one Super Admin must remain active." });
      if (error?.message === "PENDING_INVITATION_ROLE_LOCKED") return res.status(409).json({ error: "A pending invitation must be accepted as Admin before any role change." });
      console.error(error);
      return res.status(500).json({ error: "Could not update the user role." });
    }
  });
  app.delete("/api/admin/users/:uid", requireAdmin, async (req, res) => {
    try {
      const ctx = req.adminContext;
      if (ctx.role !== "Super Admin") {
        return res.status(403).json({ error: "Only a Super Admin can delete administrator accounts." });
      }
      const targetUid = String(req.params.uid || "").trim();
      if (!targetUid || targetUid.length > 128 || targetUid.includes("/")) {
        return res.status(400).json({ error: "Invalid administrator ID." });
      }
      if (targetUid === ctx.uid) {
        return res.status(400).json({ error: "You cannot delete your own account." });
      }
      const usersQuery = ctx.db.collection("users").where("id", "==", targetUid);
      const auditRef = ctx.db.collection("admin_audit_logs").doc();
      let deletedProfile = null;
      await ctx.db.runTransaction(async (transaction) => {
        const usersSnap = await transaction.get(usersQuery);
        if (usersSnap.empty) {
          throw new Error("USER_NOT_FOUND");
        }
        const { primary } = resolveUserProfileDocs(usersSnap.docs, targetUid);
        const targetRole = String(primary?.role || "Unassigned");
        if (targetRole === "Super Admin") {
          const superAdmins = await transaction.get(ctx.db.collection("users").where("role", "==", "Super Admin"));
          const uniqueSuperAdminUids = new Set(
            superAdmins.docs.map((item) => String(item.data()?.id || item.id))
          );
          if (uniqueSuperAdminUids.size <= 1) {
            throw new Error("LAST_SUPER_ADMIN");
          }
        }
        deletedProfile = {
          email: String(primary?.email || ""),
          name: String(primary?.name || primary?.full_name || "Admin User"),
          role: targetRole
        };
        for (const docSnap of usersSnap.docs) {
          transaction.delete(docSnap.ref);
        }
        transaction.delete(ctx.db.collection("admin_access").doc(targetUid));
        transaction.set(auditRef, {
          action: "administrator_deleted",
          actorUid: ctx.uid,
          targetUid,
          targetEmail: deletedProfile.email,
          targetRole: deletedProfile.role,
          createdAt: FieldValue.serverTimestamp()
        });
      });
      let authDeleted = false;
      try {
        const services = resolveAdminServices();
        await services.auth.deleteUser(targetUid);
        authDeleted = true;
      } catch (authErr) {
        const code = String(authErr?.code || "");
        const msg = String(authErr?.message || "");
        if (code === "auth/user-not-found") {
          authDeleted = true;
        } else {
          console.error("Could not delete Firebase Auth account after profile removal:", code || msg);
        }
      }
      return res.json({
        success: true,
        deletedUid: targetUid,
        email: deletedProfile?.email || "",
        authDeleted
      });
    } catch (error) {
      if (error?.message === "USER_NOT_FOUND") return res.status(404).json({ error: "Administrator account not found." });
      if (error?.message === "LAST_SUPER_ADMIN") return res.status(409).json({ error: "At least one Super Admin must remain active." });
      console.error("Could not delete administrator account:", error);
      return res.status(500).json({ error: "Could not delete the administrator account. Please try again." });
    }
  });
  const contactAttempts = /* @__PURE__ */ new Map();
  app.post("/api/public/contact", async (req, res) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || "unknown";
      if (!checkRateLimit(contactAttempts, ip, 6, 15 * 60 * 1e3)) {
        return res.status(429).json({ error: "Too many messages. Please wait before sending another." });
      }
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const phone = String(body.phone || "").trim();
      const subject = String(body.subject || "").trim();
      const message = String(body.message || "").trim();
      if (name.length < 2 || name.length > 120 || email.length < 5 || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || phone.length > 30 || subject.length < 2 || subject.length > 160 || message.length < 5 || message.length > 5e3) {
        return res.status(400).json({ error: "Please check the contact form fields and try again." });
      }
      const db = resolveAdminServices().db;
      await db.collection("messages").add({
        name,
        email,
        phone,
        subject,
        message,
        status: "Unread",
        created_at: (/* @__PURE__ */ new Date()).toISOString()
      });
      try {
        await dispatchEmail({
          to: ["info@sohibulminsorclassic.com"],
          subject: `New Contact Message: ${subject}`,
          direct: true,
          html: generateEmailTemplate("New Contact Message", `
            <h1>New Contact Message</h1>
            <p>You have received a new message from the website contact form.</p>
            <table class="data-table">
              <tr><th>Name</th><td>${escapeHtml(name)}</td></tr>
              <tr><th>Email</th><td>${escapeHtml(email)}</td></tr>
              <tr><th>Phone</th><td>${escapeHtml(phone || "N/A")}</td></tr>
              <tr><th>Service</th><td>${escapeHtml(subject)}</td></tr>
            </table>
            <h2>Message Content</h2>
            <div style="background-color: #f8fafc; padding: 20px; border-radius: 8px; border-left: 4px solid #cca352; margin-top:10px;">
              ${escapeHtml(message).replace(/\n/g, "<br/>")}
            </div>
          `, { includeUnsubscribe: false })
        });
      } catch (err) {
        console.error("Contact notification email failed:", err?.message || err);
      }
      return res.status(201).json({ success: true });
    } catch (error) {
      console.error("Public contact submission failed:", error);
      return res.status(503).json({ error: "Your message could not be submitted right now. Please try again later." });
    }
  });
  const subscriptionAttempts = /* @__PURE__ */ new Map();
  app.post("/api/public/subscribe", async (req, res) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || "unknown";
      if (!checkRateLimit(subscriptionAttempts, ip, 8, 15 * 60 * 1e3)) {
        return res.status(429).json({ error: "Too many subscription attempts. Please wait and try again." });
      }
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const email = String(body.email || "").trim().toLowerCase();
      if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return res.status(400).json({ error: "Enter a valid email address." });
      }
      const db = resolveAdminServices().db;
      const existing = await db.collection("subscribers").where("email", "==", email).get();
      let alreadySubscribed = false;
      if (!existing.empty) {
        const hasActive = existing.docs.some((doc) => doc.data()?.status !== "Unsubscribed");
        if (hasActive) {
          return res.json({ success: true, alreadySubscribed: true });
        }
        await Promise.all(
          existing.docs.map(
            (doc) => doc.ref.update({
              status: "Active",
              resubscribedAt: (/* @__PURE__ */ new Date()).toISOString()
            })
          )
        );
      } else {
        const subscriberId = createHash("sha256").update(email).digest("hex");
        const subscriberRef = db.collection("subscribers").doc(subscriberId);
        try {
          await subscriberRef.create({
            email,
            name: "",
            status: "Active",
            created_at: (/* @__PURE__ */ new Date()).toISOString()
          });
        } catch (writeError) {
          if (writeError?.code !== 6 && writeError?.code !== "already-exists") throw writeError;
          alreadySubscribed = true;
        }
      }
      let welcomeEmailSent = false;
      if (!alreadySubscribed) {
        const unsubscribeUrl = `https://www.sohibulminsorclassic.com/unsubscribe?email=${encodeURIComponent(email)}`;
        try {
          const emailResult = await dispatchEmail({
            to: [email],
            subject: "Welcome to Sohibul Minsor Classic!",
            direct: true,
            html: generateEmailTemplate(
              "Welcome to Sohibul Minsor Classic!",
              `
                <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; color: #b58932;">Newsletter Subscription Confirmed</p>
                <h1 style="margin: 0 0 18px 0; font-size: 24px; line-height: 1.3; color: #101927; font-weight: 700;">Welcome to Our Community!</h1>
                <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.65; color: #334155;">Assalamu Alaikum,</p>
                <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.65; color: #334155;">
                  Thank you for subscribing to the <strong>Sohibul Minsor Classic</strong> newsletter. You will now receive curated updates on our Hajj &amp; Umrah packages, travel offers, international scholarships, and agency announcements.
                </p>
                <p style="margin: 0 0 22px 0; font-size: 15px; line-height: 1.65; color: #334155;">
                  If you ever have questions about any of our services, simply reply to this email or contact our office directly.
                </p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 24px 0 8px 0;">
                  <tr>
                    <td align="center">
                      <a href="https://www.sohibulminsorclassic.com/services" style="display: inline-block; background-color: #cca352; color: #ffffff; text-decoration: none; font-size: 15px; font-weight: 700; padding: 14px 28px; border-radius: 8px; letter-spacing: 0.2px;">
                        Explore Our Services
                      </a>
                    </td>
                  </tr>
                </table>
              `,
              { includeUnsubscribe: true, unsubscribeUrl }
            )
          });
          welcomeEmailSent = emailResult.sent;
        } catch (err) {
          console.error("Welcome email failed:", err?.message || err);
        }
      }
      return res.json({ success: true, alreadySubscribed, welcomeEmailSent });
    } catch (error) {
      console.error("Public newsletter subscription failed:", error);
      return res.status(503).json({ error: "Subscription is temporarily unavailable. Please try again later." });
    }
  });
  const unsubscribeAttempts = /* @__PURE__ */ new Map();
  app.post("/api/public/unsubscribe", async (req, res) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || "unknown";
      if (!checkRateLimit(unsubscribeAttempts, ip, 10, 15 * 60 * 1e3)) {
        return res.status(429).json({ error: "Too many requests. Please wait a moment and try again." });
      }
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const email = String(body.email || "").trim().toLowerCase();
      if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return res.status(400).json({ error: "Enter a valid email address." });
      }
      const db = resolveAdminServices().db;
      const matches = await db.collection("subscribers").where("email", "==", email).get();
      if (!matches.empty) {
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        await Promise.all(
          matches.docs.map(
            (doc) => doc.ref.update({
              status: "Unsubscribed",
              unsubscribedAt: nowIso
            })
          )
        );
      }
      return res.json({ success: true });
    } catch (error) {
      console.error("Public newsletter unsubscribe failed:", error);
      return res.status(503).json({ error: "Could not update your newsletter preference right now. Please try again later." });
    }
  });
  const trackingAttempts = /* @__PURE__ */ new Map();
  app.post("/api/public/track", async (req, res) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || "unknown";
      if (!checkRateLimit(trackingAttempts, ip, 12, 15 * 60 * 1e3)) {
        return res.status(429).json({ error: "Too many attempts. Please wait and try again." });
      }
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const reference = String(body.reference || "").trim().toUpperCase();
      const pin = String(body.pin || "").trim();
      const isStandardCode = TRACKING_CODE_REGEX.test(reference);
      const isLegacyRef = !isStandardCode && LEGACY_TRACKING_REF_REGEX.test(reference) && pin.length > 0;
      if (!isStandardCode && !isLegacyRef) {
        return res.status(400).json({ error: "Enter your 5-character SMC tracking code." });
      }
      const db = resolveAdminServices().db;
      const matches = await db.collection("service_applications").where("trackingRef", "==", reference).limit(1).get();
      const application = matches.docs[0];
      if (!application) return res.status(404).json({ error: "We could not find an application with that tracking code. Check the code and try again." });
      const data = application.data();
      if (data.pinHash && data.pinSalt) {
        if (!pin || !verifyLegacyPin(pin, String(data.pinHash), String(data.pinSalt))) {
          return res.status(401).json({ error: "This legacy tracking reference requires a valid verification PIN." });
        }
      }
      const customer = await db.collection("customers").doc(data.customerId).get();
      const displayName = String(customer.data()?.name || "Customer").trim();
      const historySnapshot = await db.collection("service_history").where("applicationId", "==", application.id).get();
      const history = historySnapshot.docs.sort((a, b) => (a.data().createdAt?.toMillis?.() || 0) - (b.data().createdAt?.toMillis?.() || 0)).map((item) => ({ status: item.data().status, note: item.data().customerVisibleNote || "", createdAt: toIso(item.data().createdAt) }));
      const existingReview = await db.collection("customer_reviews").doc(application.id).get();
      return res.json({
        trackingRef: data.trackingRef,
        customerName: displayName,
        serviceName: data.serviceName,
        status: data.status,
        customerVisibleNote: data.customerVisibleNote || "",
        history,
        reviewSubmitted: existingReview.exists,
        canReview: data.status === "Successful" && !existingReview.exists
      });
    } catch (error) {
      console.error("Public tracking failed:", error);
      return res.status(503).json({ error: "Tracking is temporarily unavailable. Please contact our office." });
    }
  });
  const reviewAttempts = /* @__PURE__ */ new Map();
  app.post("/api/public/review", async (req, res) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || "unknown";
      if (!checkRateLimit(reviewAttempts, ip, 6, 60 * 60 * 1e3)) {
        return res.status(429).json({ error: "Too many review attempts. Please wait and try again." });
      }
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const reference = String(body.reference || "").trim().toUpperCase();
      const pin = String(body.pin || "").trim();
      const rating = Number(body.rating);
      const testimonial = String(body.testimonial || "").trim();
      const isStandardCode = TRACKING_CODE_REGEX.test(reference);
      const isLegacyRef = !isStandardCode && LEGACY_TRACKING_REF_REGEX.test(reference) && pin.length > 0;
      if (!isStandardCode && !isLegacyRef) return res.status(400).json({ error: "Enter your 5-character SMC tracking code." });
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ error: "Choose a rating from 1 to 5 stars." });
      if (testimonial.length < 10 || testimonial.length > 1500) return res.status(400).json({ error: "Your review must be between 10 and 1,500 characters." });
      const db = resolveAdminServices().db;
      const matches = await db.collection("service_applications").where("trackingRef", "==", reference).limit(1).get();
      const application = matches.docs[0];
      if (!application) return res.status(404).json({ error: "We could not find an application with that tracking code. Check the code and try again." });
      const data = application.data();
      if (data.pinHash && data.pinSalt) {
        if (!pin || !verifyLegacyPin(pin, String(data.pinHash), String(data.pinSalt))) {
          return res.status(401).json({ error: "This legacy tracking reference requires a valid verification PIN." });
        }
      }
      if (data.status !== "Successful") return res.status(403).json({ error: "You can submit a testimonial after your service has been marked Successful." });
      const customer = await db.collection("customers").doc(data.customerId).get();
      const displayName = String(customer.data()?.name || "Customer").trim();
      const reviewRef = db.collection("customer_reviews").doc(application.id);
      await reviewRef.create({
        applicationId: application.id,
        customerId: data.customerId,
        trackingRef: data.trackingRef,
        author: displayName,
        serviceName: data.serviceName,
        rating,
        testimonial,
        status: "Pending",
        submittedAt: FieldValue.serverTimestamp()
      });
      return res.status(201).json({ success: true, message: "Thank you. Your review has been submitted for approval." });
    } catch (error) {
      if (error?.code === 6 || error?.code === "already-exists") return res.status(409).json({ error: "A review has already been submitted for this service." });
      console.error("Customer review submission failed:", error);
      return res.status(503).json({ error: "Review submission is temporarily unavailable. Please try again later." });
    }
  });
  app.get("/api/admin/customer-reviews", requireAdmin, async (req, res) => {
    try {
      const snapshot = await req.adminContext.db.collection("customer_reviews").limit(500).get();
      const reviews = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
        submittedAt: toIso(doc.data().submittedAt),
        moderatedAt: toIso(doc.data().moderatedAt)
      })).sort((a, b) => new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime());
      return res.json({ reviews });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error: "Could not load customer reviews." });
    }
  });
  app.patch("/api/admin/customer-reviews/:id", requireAdmin, async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const status = String(body.status || "");
      if (!["Approved", "Rejected"].includes(status)) return res.status(400).json({ error: "Choose Approved or Rejected." });
      const db = req.adminContext.db;
      const reviewRef = db.collection("customer_reviews").doc(req.params.id);
      const reviewSnapshot = await reviewRef.get();
      if (!reviewSnapshot.exists) return res.status(404).json({ error: "Customer review not found." });
      const review = reviewSnapshot.data();
      const existingPublic = await db.collection("testimonials").where("sourceReviewId", "==", reviewRef.id).limit(1).get();
      const batch = db.batch();
      batch.update(reviewRef, { status, moderatedAt: FieldValue.serverTimestamp(), moderatedBy: req.adminContext.uid });
      if (status === "Approved") {
        const publicRef = existingPublic.empty ? db.collection("testimonials").doc() : existingPublic.docs[0].ref;
        const customerSnapshot = review.customerId ? await db.collection("customers").doc(review.customerId).get() : null;
        const fullCustomerName = String(customerSnapshot?.data()?.name || review.author || "Verified customer").trim();
        const publicData = {
          author: fullCustomerName,
          role: review.serviceName || "Customer",
          content: review.testimonial,
          rating: String(review.rating || 5),
          avatarUrl: null,
          isPublished: true,
          sourceReviewId: reviewRef.id,
          createdAt: existingPublic.empty ? FieldValue.serverTimestamp() : existingPublic.docs[0].data().createdAt || FieldValue.serverTimestamp()
        };
        batch.set(publicRef, publicData, { merge: true });
      } else if (!existingPublic.empty) {
        batch.update(existingPublic.docs[0].ref, { isPublished: false });
      }
      await batch.commit();
      return res.json({ success: true, status });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error: "Could not moderate this customer review." });
    }
  });
  const generateEmailTemplate = (title, contentHtml, options = {}) => {
    const includeUnsubscribe = options.includeUnsubscribe !== false;
    const unsubscribeUrl = options.unsubscribeUrl || "https://www.sohibulminsorclassic.com/unsubscribe";
    const logoUrl = "https://www.sohibulminsorclassic.com/new_logo.png";
    return `
  <!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)}</title>
    <style>
      body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
      .container { max-width: 600px; margin: 32px auto; background-color: #ffffff; border-radius: 14px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06); }
      .header { background-color: #101927; border-top: 4px solid #cca352; padding: 28px 36px; text-align: center; }
      .header img { height: 56px; max-width: 180px; margin-bottom: 10px; }
      .content { padding: 36px; color: #334155; line-height: 1.65; font-size: 15px; }
      .content h1 { color: #101927; font-size: 24px; margin-top: 0; margin-bottom: 20px; font-weight: 700; }
      .content h2 { color: #b58932; font-size: 19px; margin-top: 0; margin-bottom: 14px; font-weight: 600; }
      .footer { background-color: #f8fafc; padding: 26px 36px; text-align: center; border-top: 1px solid #e2e8f0; }
      .footer p { color: #64748b; font-size: 13px; margin: 0 0 8px 0; line-height: 1.5; }
      .footer a { color: #b58932; text-decoration: none; font-weight: 600; }
      .btn { display: inline-block; background-color: #cca352; color: #ffffff !important; padding: 13px 26px; text-decoration: none; border-radius: 8px; font-weight: 700; margin-top: 16px; }
      table.data-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
      table.data-table th, table.data-table td { padding: 12px; text-align: left; border-bottom: 1px solid #e2e8f0; }
      table.data-table th { background-color: #f8fafc; color: #475569; font-weight: 600; width: 32%; }
      .img-featured { width: 100%; max-height: 300px; object-fit: cover; border-radius: 8px; margin-bottom: 20px; }
    </style>
  </head>
  <body style="margin: 0; padding: 16px; background-color: #f1f5f9; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;">
    <div class="container" style="max-width: 600px; margin: 16px auto; background-color: #ffffff; border-radius: 14px; overflow: hidden; border: 1px solid #e2e8f0;">
      <div class="header" style="background-color: #101927; border-top: 4px solid #cca352; padding: 28px 36px; text-align: center;">
        <img src="${logoUrl}" alt="Sohibul Minsor Classic" height="56" style="display: block; height: 56px; width: auto; margin: 0 auto 12px auto;" />
        <div style="color: #cca352; margin: 0; font-size: 22px; font-weight: 700; letter-spacing: 0.8px;">SOHIBUL MINSOR CLASSIC</div>
        <div style="color: #cbd5e1; margin-top: 6px; font-size: 11px; letter-spacing: 1.8px; text-transform: uppercase;">Travels &bull; Tours &bull; Hajj &amp; Umrah &bull; Consulting</div>
      </div>
      <div class="content" style="padding: 36px; color: #334155; line-height: 1.65; font-size: 15px;">
        ${contentHtml}
      </div>
      <div class="footer" style="background-color: #f8fafc; padding: 26px 36px; text-align: center; border-top: 1px solid #e2e8f0;">
        <p style="color: #475569; font-size: 13px; font-weight: 600; margin: 0 0 6px 0;">&copy; ${(/* @__PURE__ */ new Date()).getFullYear()} Sohibul Minsor Classic Ltd. All rights reserved.</p>
        <p style="color: #64748b; font-size: 12px; margin: 0 0 8px 0;">Shop B3, Emirate Plaza, Opposite Abanik Filling Station, Saw Mill Area, Ilorin, Kwara State, Nigeria.</p>
        <p style="color: #64748b; font-size: 12px; margin: 0;">
          <a href="https://www.sohibulminsorclassic.com" style="color: #b58932; text-decoration: none; font-weight: 600;">www.sohibulminsorclassic.com</a>
          &nbsp;|&nbsp;
          <a href="mailto:info@sohibulminsorclassic.com" style="color: #b58932; text-decoration: none; font-weight: 600;">info@sohibulminsorclassic.com</a>
        </p>
        ${includeUnsubscribe ? `
        <p style="margin-top: 14px; font-size: 11px; color: #94a3b8;">
          <a href="${escapeHtml(unsubscribeUrl)}" style="color: #94a3b8; text-decoration: underline;">Unsubscribe from our newsletter</a>
        </p>` : ""}
      </div>
    </div>
  </body>
  </html>
  `;
  };
  const dispatchEmail = async ({
    to,
    subject,
    html,
    direct = false
  }) => {
    if (deps.dispatchEmail) {
      return deps.dispatchEmail({ to, subject, html, direct });
    }
    const validRecipients = to.map((item) => String(item || "").trim().toLowerCase()).filter((item) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(item));
    if (validRecipients.length === 0) return { successes: 0, failures: 0, sent: false, provider: "none" };
    const providerErrors = [];
    if (process.env.RESEND_API_KEY) {
      try {
        const { Resend } = await import("resend");
        const resend = new Resend(process.env.RESEND_API_KEY.trim());
        const rawFrom = process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev";
        const formattedFrom = formatFromAddress(rawFrom);
        const bareFrom = extractBareEmail(rawFrom) || "onboarding@resend.dev";
        if (direct && validRecipients.length === 1) {
          const resp = await resend.emails.send({
            from: formattedFrom,
            to: [validRecipients[0]],
            subject,
            html
          });
          if (resp?.error) {
            throw new Error(resp.error.message || "Resend email delivery failed.");
          }
          return { successes: 1, failures: 0, sent: true, provider: "resend" };
        }
        let successes = 0;
        const chunkSize = 50;
        for (let i = 0; i < validRecipients.length; i += chunkSize) {
          const chunk = validRecipients.slice(i, i + chunkSize);
          const resp = await resend.emails.send({
            from: formattedFrom,
            to: bareFrom,
            bcc: chunk,
            subject,
            html
          });
          if (resp?.error) {
            throw new Error(resp.error.message || "Resend bulk email delivery failed.");
          }
          successes += chunk.length;
        }
        return { successes, failures: 0, sent: successes > 0, provider: "resend" };
      } catch (resendError) {
        const msg = sanitizeMailError(resendError) || "Resend failed";
        providerErrors.push(`Resend: ${msg}`);
        console.error("Resend delivery failed, attempting SMTP/Gmail fallback if configured:", msg);
      }
    }
    const smtpCandidates = buildSmtpCandidates();
    if (smtpCandidates.length > 0) {
      const nodemailer = (await import("nodemailer")).default;
      for (const candidate of smtpCandidates) {
        try {
          const transporter = candidate.host ? nodemailer.createTransport({
            host: candidate.host,
            port: candidate.port,
            secure: candidate.port === 465,
            auth: { user: candidate.user, pass: candidate.pass }
          }) : nodemailer.createTransport({
            service: "gmail",
            auth: { user: candidate.user, pass: candidate.pass }
          });
          if (direct && validRecipients.length === 1) {
            await transporter.sendMail({
              from: `"Sohibul Minsor Classic" <${candidate.user}>`,
              to: validRecipients[0],
              subject,
              html
            });
          } else {
            await transporter.sendMail({
              from: `"Sohibul Minsor Classic" <${candidate.user}>`,
              to: candidate.user,
              bcc: validRecipients,
              subject,
              html
            });
          }
          return { successes: validRecipients.length, failures: 0, sent: true, provider: "gmail" };
        } catch (smtpError) {
          const msg = sanitizeMailError(smtpError) || "SMTP failed";
          providerErrors.push(`SMTP (${candidate.user}): ${msg}`);
          console.error(`SMTP delivery failed for ${candidate.user}:`, msg);
        }
      }
    }
    if (providerErrors.length > 0) {
      throw new Error(providerErrors.join(" | "));
    }
    return { successes: 0, failures: 0, sent: false, provider: "none" };
  };
  app.post("/api/functions/:functionName", requireAdmin, async (req, res) => {
    try {
      const { functionName } = req.params;
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const payload = body.body && typeof body.body === "object" ? body.body : body;
      if (functionName === "send-mail" || functionName === "email-handler") {
        const bodyPayload = payload.payload && typeof payload.payload === "object" ? payload.payload : payload;
        const type = String(bodyPayload.type || payload.type || "");
        let subject = String(bodyPayload.subject || "Notification from Sohibul Minsor Classic").slice(0, 200);
        let to = [];
        if (Array.isArray(bodyPayload.subscribers)) {
          to = bodyPayload.subscribers.slice(0, 500).map((item) => String(item || ""));
        } else if (bodyPayload.email) {
          to = [String(bodyPayload.email)];
        } else {
          to = ["info@sohibulminsorclassic.com"];
        }
        if (to.length === 0) {
          return res.status(400).json({ success: false, message: "No recipients provided" });
        }
        let finalHtml = "";
        if (type === "newsletter") {
          subject = String(bodyPayload.subject || "Latest Updates from Sohibul Minsor Classic").slice(0, 200);
          const safeImageUrl = typeof bodyPayload.image === "string" && /^https?:\/\//i.test(bodyPayload.image.trim()) ? escapeHtml(bodyPayload.image.trim()) : "";
          finalHtml = generateEmailTemplate(subject, `
            <h1 class="title">${escapeHtml(bodyPayload.title || bodyPayload.subject || "New Update")}</h1>
            ${safeImageUrl ? `<img src="${safeImageUrl}" class="img-featured" alt="Featured Image" />` : ""}
            <div class="summary">${escapeHtml(bodyPayload.content || "").replace(/\n/g, "<br/>")}</div>
            <div class="btn-container">
              <a href="https://sohibulminsorclassic.com/news" class="btn">Read More</a>
            </div>
          `);
        } else if (type === "password_change") {
          subject = "Security Alert: Password Changed";
          finalHtml = generateEmailTemplate(subject, `
            <h1>Password Changed</h1>
            <p>Your Sohibul Minsor Classic admin account password was recently changed. If this was not you, please contact support immediately.</p>
          `);
        } else {
          const safeText = escapeHtml(bodyPayload.message || bodyPayload.content || "You have a new notification.").replace(/\n/g, "<br/>");
          finalHtml = generateEmailTemplate(subject, `<p>${safeText}</p>`);
        }
        let successes = 0;
        let failures = 0;
        try {
          const result = await dispatchEmail({ to, subject, html: finalHtml });
          successes = result.successes;
          failures = result.failures;
        } catch (err) {
          console.error("Failed admin email send:", err);
          failures = to.length;
        }
        return res.json({
          success: true,
          message: `Emails processed. Successes: ${successes}, Failures: ${failures}`
        });
      }
      return res.status(404).json({ error: "Unknown function." });
    } catch (error) {
      console.error("Function error:", error);
      return res.status(500).json({ error: "Request could not be completed. Please try again." });
    }
  });
  app.use("/api", (err, req, res, next) => {
    console.error("API Error:", err);
    const status = err.status || 500;
    res.status(status).json({
      success: false,
      error: status >= 500 ? "Internal Server Error" : err.message || "Request failed"
    });
  });
  return app;
}

// server/vercelEntry.ts
var cachedApp = null;
function handler(req, res) {
  try {
    if (!cachedApp) {
      cachedApp = createApiApp();
    }
    return cachedApp(req, res);
  } catch (err) {
    console.error("API handler initialization error:", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "API server initialization failed." }));
    }
  }
}
export {
  handler as default
};
