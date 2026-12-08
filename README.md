# Imagewell - AWS Amplify sample

A React + TypeScript sample using AWS Amplify Gen 2. It includes email/password
registration and sign-in with Amazon Cognito, private per-user image uploads to
Amazon S3, and two Cognito-authorized API Gateway HTTP API routes backed by a
Node.js Lambda.

## Project layout

- `frontend/src/` - Vite React application
- `frontend/amplify/auth/` - Cognito email sign-in
- `frontend/amplify/storage/` - private, per-identity S3 access
- `frontend/amplify/functions/app-api/` - sample Lambda API
- `frontend/amplify/backend.ts` - API Gateway, Cognito authorizer, access logs, and backend outputs
- `amplify.yml` - Amplify Hosting monorepo build configuration

The sample API returns in-memory demo records from `GET /items` and the signed-in
user's Cognito ID and email from `GET /profile`. Replace the in-memory records
with your own data source when extending the sample.

## Run locally

Prerequisites: Node.js 22.15 or newer,
npm, AWS CLI credentials, and permission to create the backend resources.

From `frontend/`:

```bash
npm ci
aws sts get-caller-identity
npx ampx sandbox --once
npm run dev
```

The sandbox deploys AWS resources (including Cognito, S3, API Gateway, Lambda,
CloudWatch Logs, and a KMS key) and generates the ignored
`frontend/amplify_outputs.json` file used by the React app. AWS usage may incur
charges. Do not commit `amplify_outputs.json`.

The local API CORS origin defaults to `http://localhost:5173`. The Vite
development server uses this same origin.

## Deploy with Amplify Hosting

1. Push this `aws-amplify/` directory to a Git repository (or make it the
   repository root).
2. In AWS Amplify Hosting, connect the repository and select the `frontend`
   monorepo app root. In the Amplify app's environment variables, set
   `AMPLIFY_MONOREPO_APP_ROOT` to `frontend`; it must match `appRoot` in
   `amplify.yml` so Amplify runs the build from the frontend directory.
3. Use a Node.js 22.15+ build runtime and an Amplify service role with the
   `AmplifyBackendDeployFullAccess` policy (or an equivalent reviewed policy).
   Amplify deploys the backend for the connected branch, generates
   `amplify_outputs.json`, and then builds the Vite app into `frontend/dist`.

The build config sets the API's allowed CORS origin to the exact default
Amplify branch URL (`https://<branch>.<app-id>.amplifyapp.com`). If you use a
custom domain, change the `FRONTEND_ORIGIN` export in `amplify.yml` to that
exact HTTPS origin and redeploy the backend.

Run `npm run build` from `frontend/` after the backend has generated
`amplify_outputs.json`. `amplify_outputs.json`, `.amplify/`, `node_modules/`,
and build output are ignored by Git.

## Security notes

- Every API route is protected by a Cognito user-pool authorizer and receives
  the signed-in user's ID token from the browser.
- Unauthenticated Cognito Identity Pool access is disabled.
- Each user's S3 objects are restricted to their own `private/{entity_id}/`
  prefix. The interface accepts image files up to 5 MB.
- API Gateway throttling is enabled. Access logs are encrypted with a
  customer-managed KMS key and retained for 90 days.
- Never put AWS credentials, secret API keys, or generated backend outputs in
  frontend source code or commit them to the repository.
