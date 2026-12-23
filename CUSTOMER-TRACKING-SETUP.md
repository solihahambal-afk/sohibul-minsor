# Customer Records and Service Tracking Setup

This branch adds the first phase of the customer-operations upgrade.

## Required server configuration

The customer API uses Firebase Admin SDK on the server. It must never receive a service-account key in browser code or a `VITE_*` variable.

Configure these server-side environment variables in the hosting provider:

- `FIREBASE_SERVICE_ACCOUNT_JSON`: the complete JSON content of a Firebase service-account key for the `sohibul-minsor-classic` project.
- `FIRESTORE_DATABASE_ID`: `ai-studio-sohibulminsorcla-fa50c062-0168-452c-8692-fd3e5b9caf23`.

Create the key from Firebase Console → Project settings → Service accounts. Store it only in the hosting provider's encrypted environment-variable settings. Never commit the key or paste it into a chat.

The server identity needs permission to verify Firebase Authentication ID tokens and read/write the named Firestore database.

## Firestore rules

Publish the updated `firestore.rules` to the named Firestore database used by this app. The new `customers`, `service_applications`, and `service_history` collections are intentionally inaccessible to browser clients; the server uses Firebase Admin SDK for those operations.

Public website collections are listed explicitly. The final catch-all rule preserves authenticated access for other existing application collections, but excludes user profiles and all private customer-operation collections. This is a compatibility measure for the existing admin application, not a public-read grant. Review that fallback rule before production if the app no longer needs broad signed-in access. Test the public contact form, newsletter subscription, website content pages, and admin portal after publishing rules.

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
