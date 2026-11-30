# Aegis underwriting workspace

Responsive Next.js frontend and backend-for-frontend (BFF) for the Aegis case workflow.
The browser only talks to this app; the app server adds the role API key when calling
the Modal backend.

## Run locally

1. Copy `.env.example` to `.env.local`.
2. Set the three backend role keys from the `aegis-rbac-keys` Modal secret. Do not put
   these keys in a `NEXT_PUBLIC_*` variable or in browser code.
3. Set `AEGIS_SESSION_SECRET` to a random value of at least 32 characters. For example:

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
   ```

4. Configure `AEGIS_USERS_JSON` as a JSON array of frontend users, each with a unique
   username, a password of at least 12 characters, and an `ADMIN`, `UNDERWRITER`, or
   `AUDITOR` role. Use strong, unique passwords and keep `.env.local` private.
5. Install dependencies and start the app:

   ```sh
   npm install
   npm run dev
   ```

The login route checks the selected role key with `GET /auth/me` before creating a
signed, HTTP-only session cookie. The browser never receives an API key. The frontend
session maps users to shared backend role keys; it is not an individual backend audit
identity. Production deployments should use an established identity provider and
individual reviewer identities, and should use HTTPS.

## Workflow behavior

- Cases can be created or opened by case ID. The backend has no case-list endpoint, so
  IDs are kept in browser local storage per signed-in username.
- Reviewers can upload PDF, PNG, and JPEG evidence up to 10 MB and inspect retained
  originals and extracted candidates. Candidates are explicitly marked unverified.
- Confirmation sends a complete `ConfirmCaseRequest` entered by the reviewer. Values
  must be genuine and checked against linked source documents; the backend validates
  evidence references and income policy.
- Evaluation and finalization are intentionally unavailable while the backend reports
  `independent_verification: "unavailable"` and returns 503. The frontend does not
  invent scores, approvals, or successful verification.
- Existing decision records are historical and are not represented as independently
  verified. Documents and snapshots can expire under the backend retention policy.

## Validation

```sh
npm run lint
npm run build
```
