# Customer Records and Service Tracking Setup

This branch adds the first phase of the customer-operations upgrade.

## Required server configuration

The customer API uses Firebase Admin SDK on the server. It must never receive a service-account key in browser code or a `VITE_*` variable.

Configure these server-side environment variables in the hosting provider:

- `FIREBASE_SERVICE_ACCOUNT_JSON`: the complete JSON content of a Firebase service-account key for the `sohibul-minsor-classic` project.
- `FIRESTORE_DATABASE_ID`: `ai-studio-sohibulminsorcla-fa50c062-0168-452c-8692-fd3e5b9caf23`.

Create the key from Firebase Console → Project settings → Service accounts. Store it only in the hosting provider's encrypted environment-variable settings. Never commit the key or paste it into a chat.

The server identity needs permission to verify Firebase Authentication ID tokens and read/write the named Firestore database.

## Firestore rules and admin access provisioning

The updated `firestore.rules` uses a default-deny policy. Public visitors can read only published news, active services, open Hajj/Umrah packages, open scholarships, and published testimonials. Public contact messages are submitted through a validated, rate-limited server endpoint; only verified administrators can read or manage them. Newsletter subscriptions are also created through a rate-limited server endpoint, so the browser never reads the subscriber list. Gallery and settings records are administrator-only.

All content writes require a server-provisioned `admin_access/{uid}` record with an active status and a valid Admin or Super Admin role. Browser clients cannot read or write this collection. The trusted `requireAdmin` middleware mirrors the role from the existing `users` profile into this UID-keyed record after verifying the Firebase ID token. The `/api/admin/session` endpoint performs this provisioning when an administrator signs in. Existing role values are not changed.

**Do not publish the restrictive rules before the matching server and frontend changes are deployed and verified.** Otherwise, existing administrators who do not yet have an `admin_access/{uid}` record will lose access to Firestore-backed dashboard features. The safe rollout sequence is:

1. Configure the server-side Firebase Admin environment variables.
2. Deploy the application/server update to a non-production preview first.
3. Sign in with each existing authorised administrator account and confirm `GET /api/admin/session` succeeds and creates its UID-keyed access record.
4. Test public content reads, admin content management, contact submissions, newsletter subscriptions, customer tracking, and review moderation.
5. Only after those checks, publish the new `firestore.rules` to the exact named Firestore database used by the app.
6. Re-test all public and admin workflows after rules publication.

The rules explicitly deny browser access to `admin_access`, `admin_audit_logs`, `customers`, `service_applications`, `service_history`, and `customer_reviews`. Browser writes to `messages` and `subscribers` are denied; the public forms use the server endpoints instead. New Firestore collections are denied by default until an explicit rule is added. Do not reintroduce a broad signed-in catch-all rule.

The current public endpoint rate limits are held in server-process memory. If the app is later deployed across multiple server instances, move these limits to a shared store or edge rate limiter before increasing public traffic.

## Customer tracking workflow

1. An authenticated administrator registers a customer.
2. The system generates a permanent customer code.
3. The administrator opens a service application for that customer.
4. The server generates a unique tracking reference and an 8-digit private PIN.
5. The PIN is shown once in the admin portal. Share the reference and PIN privately with the customer.
6. The customer visits `/track-application` and enters both values.
7. Administrators update the application status and customer-facing note in the admin portal.

The PIN is stored as a salted scrypt hash. The public tracking endpoint does not return the customer's phone number, email address, or full name.

## Before going live

- Configure the server-side environment variables.
- Publish Firestore rules to the correct named database.
- Run `npm run lint` and `npm run build`.
- Test customer creation, application creation, tracking with correct and incorrect PINs, status updates, and existing public forms.
- Confirm that customer collections cannot be read directly with the Firebase client SDK.

## Customer reviews

After an application status is set to `Successful`, the customer can submit one 1–5 star rating and a testimonial from the verified tracking page. The review is stored privately in `customer_reviews` with status `Pending`.

Administrators review submissions at `/admin/customer-reviews`. Approving a review publishes a masked customer name, service label, rating, and testimonial into the existing public `testimonials` collection. Rejected reviews are not published. A customer cannot submit another review for the same application.

The `customer_reviews` collection is blocked from direct browser access by Firestore rules. All submission and moderation actions go through server endpoints.


## Administrator role policy and invitations

This project uses exactly two roles: `Super Admin` and `Admin`.

- Existing Firebase accounts keep their current roles. This upgrade does not automatically promote, demote, or otherwise rewrite their roles.
- Every administrator profile must contain an explicit valid `role` field. A missing or invalid role is denied access; it is never silently treated as Admin.
- Only a verified Super Admin can view administrator accounts, invite a new administrator, or change another account's role.
- New invitations are created server-side and are always assigned `role: "Admin"`. The browser cannot choose a role, and the invitation endpoint cannot create a Super Admin.
- Admin users cannot invite accounts or change roles.
- Invitation creation generates a Firebase password-reset/setup link for the Super Admin to copy and share privately. It does not send an email. Do not tell invitees that an email was sent.
- Set `ADMIN_INVITE_CONTINUE_URL` to the approved post-reset destination if the default `https://sohibulminsorclassic.com/admin/login` is not the correct deployed login URL. Ensure the domain is authorised in Firebase Authentication.
- The invited account is created with a random, undisclosed temporary password. The recipient must use the setup link to choose their own password.
- Role changes and invitations are recorded in the server-only `admin_audit_logs` collection.

**Important:** Existing roles are preserved as requested. Before deployment, verify that the existing authorised accounts already have the correct explicit role values. Do not bulk-update roles as part of this feature. Any profile with a missing or invalid role remains denied until an authorised administrator provisions it through a trusted process.
