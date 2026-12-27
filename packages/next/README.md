# `@hackkit/next`

Next.js request setup and page guards for HackKit. Core owns the HTTP endpoints and typed path client.

## Runtime setup

`createHackkitRuntimeFromConfig({ config, afterCurrentUser? })` returns a lazy `core` promise, request-local `getSession` and `getRuntime` factories, and an HTTP `handler`. Register `host.getRuntime` with `setHackkitRuntime` for package-owned plugin pages. The reference implementation is [the app runtime](../../templates/nextjs-full/lib/runtime.ts).

For a public header, use `await host.getSession()` to check whether to show account links. With default authentication, a request without cookies or authorization can skip database initialization. Use `await host.getRuntime()` when you need domain methods. Its `authId` can be null. Calling `getAuthId()` redirects anonymous visitors to sign in.

The host initializes one Core ORM and Better Auth instance. Each server render resolves its session from Next headers and creates a fresh domain scope. React caches this runtime within that render. HTTP calls resolve the session from their Web Request and run their operation inside Core's native MikroORM RequestContext. Shared endpoint definitions never retain a request's actor or EntityManager.

`config.database` supplies native MikroORM driver options. `config.auth` supplies Better Auth options except its database adapter, which Core owns. The host adds Better Auth's Next cookie integration. `auth.baseURL` must be an explicit URL; HTTP mutation origins use its origin plus the static `auth.trustedOrigins` list. Wildcard and dynamic origin rules are outside this browser contract.

Mount `host.handler` as POST and OPTIONS at `/api/hackkit/[...path]`. Keep the Better Auth GET/POST route at `/api/auth/[...all]`. The two routes share authentication and connections.

For a UI on another origin within the same site, add its exact origin to `auth.trustedOrigins` and set `credentials: "include"` on the client. The default is `"same-origin"`. Preflight allows JSON POST requests. Requests marked `Sec-Fetch-Site: cross-site` remain blocked.

## UI and plugin setup

Create a client with `createHackkitClient` from `@hackkit/core/http/client` and pass it to `HackKitUIProvider`. Components call typed paths, such as `client("@post/users/claim-hack-tag", { body: values })`. Better-call returns `{ data, error }`. Dates in results are ISO strings, and successful empty results contain null. Check `result.error.status` for HTTP failures.

Plugin sync generates page route reexports. Plugin components import their endpoint type from the plugin's `/client` entry and call `useHackkitClient<TeamsEndpoints>()`. The hook memoizes a native path client using the provider's base URL, headers, and optional fetch implementation. It requires no generated descriptors or runtime client registration. See the [integration guide](../../docs/guides/next-integration.md) for the full request and response behavior.

Use `runtime.pageGuards` in server layouts. Common guards include `requireOnboardingAccess`, `requireParticipantAccess`, `requireApprovalPendingAccess`, `requirePermission`, and `requireNotBanned`. `getCurrentUser` reads the saved profile and optionally runs `afterCurrentUser`.

## Uploads and exports

Call `createFileHandlers({ getRuntime, getStorage })` in a [server-only module](../../templates/nextjs-minimal/lib/blob.ts). The [starter routes](../../templates/nextjs-minimal/app/api/files) mount `register` at POST `/api/files/register`, `upload` at PUT `/api/files/upload`, and `view` at GET `/api/files/view`. The UI helpers `uploadResumeFile` and `uploadProfilePhotoFile` return a stored file reference. Save that reference instead of a temporary upload URL.

Direct storage adapters implement `writeObject` and return false on an existing key. Signed storage adapters omit `writeObject` and bind the declared upload size and content type when signing. Keep the bucket private. Profile photos are public through the app. Résumés require the owner or an account with `core.hackers.view`.

The [CSV route](../../templates/nextjs-minimal/app/api/admin/export/route.ts) returns `exportUsersCsv(await getRuntime())`. The response streams every account after checking the session, suspension state, and `core.users.view` permission. Treat downloaded files as private registration data.

## Adding a browser operation

Define its path, strict body schema, and operation in Core's endpoint factory, or in the owning plugin's endpoint factory. Actor fields come from the authenticated runner. Keep permission and domain rules in Core or the plugin. Build the package to update its declarations. Call the typed path in the component and handle `result.error` before success effects or refresh.

There is no action map or app-level wrapper to maintain. Read-only server pages and jobs continue to use Core directly. The initial browser contract supports static POST paths. GET/query endpoints and dynamic path parameters are not implemented.
