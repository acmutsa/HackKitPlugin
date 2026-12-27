# HackKit quality and security review

Reviewed on December 27, 2026 (UTC). The baseline is [`bdb0e8ed`](https://github.com/acmutsa/HackKitPlugin/commit/bdb0e8ed42e104f84587070cbfb58b366a005c40) on [the standalone templates branch](https://github.com/acmutsa/HackKitPlugin/pull/33). The review covered the packages, both Next.js starters, the demo Worker, documentation, packaging, and CI. All database, browser, and provider checks used disposable local data.

**Action for maintainers.** The former root `.env.example` contained realistic credential examples for obsolete services. The file now points to per-app examples. No credential was tested. If any previous example was ever a valid secret, revoke or rotate it with its provider. Earlier commits still contain those values. See [GitHub's guidance on exposed secrets](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository).

## Dependency audit

The same pnpm audit against the npm registry ran on the parent and the updated lockfile, with no advisory exclusions. Counts reflect registry matches at review time. They do not establish which paths were reachable in a deployment.

| Scope                           | Critical | High | Moderate | Low | Total |
| ------------------------------- | -------: | ---: | -------: | --: | ----: |
| Parent workspace                |        9 |   22 |       34 |   5 |    70 |
| Parent production dependencies  |        8 |   15 |       27 |   4 |    54 |
| Updated workspace               |        0 |    0 |        0 |   0 |     0 |
| Updated production dependencies |        0 |    0 |        0 |   0 |     0 |

Both extracted preview archives also returned zero advisory matches after a fresh install. CI runs `pnpm peers check` and `pnpm audit --audit-level high`. Recheck with `pnpm audit` and `pnpm audit --prod` before releasing.

The starters use Next.js 16 and React 19. The [Next.js upgrade guide](https://nextjs.org/docs/app/guides/upgrading/version-16) covers the proxy convention and route types. The Next.js integration, UI, Teams, and Discord packages accept Next.js `^15.5.29 || ^16.4.5`. Install the selected database driver in the app and review the [Next.js integration](../../packages/next/README.md) before upgrading custom routes. These changes require no schema migration.

## Bugs and defensive controls

| Area                    | Finding and resolution                                                                                                                                                                                                                                                                   | Evidence                                                                                                                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roles and ownership     | Delegated managers could grant permissions they lacked. Role rank alone could override a super admin. Role edits, reassignment, and suspension now protect the last active super admin. Registration preserves existing organizer roles.                                                 | [Role tests](../../packages/core/src/__tests__/roles.test.ts), [database matrix](../../e2e/database/dialects.test.ts)                                                                                         |
| Sessions and data       | Suspended accounts could reach operations outside page guards. HTTP mutations, CSV exports, and private file access check account state. Public profiles expose the role name and hide suspended profiles. Default domain and HTTP logs omit raw unexpected exceptions.                  | [HTTP tests](../../packages/core/src/http/__tests__/handler.test.ts), [public profiles](../../packages/core/src/__tests__/public-profile.test.ts), [logger](../../packages/core/src/__tests__/logger.test.ts) |
| Uploads                 | Replaced three copies of file handling with shared routes. New object keys identify the owner. Direct uploads enforce a 10 MiB streaming limit. Browser S3 uploads sign declared length and type. Résumé access requires ownership or `core.hackers.view`. Profile photos remain public. | [File handler tests](../../packages/next/src/__tests__/files.test.ts), [HTTP integration](../../e2e/http/runtime.spec.ts)                                                                                     |
| Exports                 | CSV generation could load all accounts into memory. The handler now checks access before sending headers, quotes spreadsheet formulas as text, and streams 500 records at a time in stable order. Exports include all accounts regardless of search filters.                             | [CSV tests](../../packages/next/src/__tests__/admin-export.test.ts), [admin queries](../../packages/core/src/functions/admin.ts)                                                                              |
| Registration and events | Approval now uses the configured group policy. Repeated RSVP operations preserve queue position and avoid duplicate notifications. Settings warn below current usage. Event edits preserve the scheduled instant across time zones.                                                      | [RSVP tests](../../packages/core/src/__tests__/rsvp.test.ts), [participant flows](../../e2e/browser/participant.spec.ts), [event editing](../../e2e/browser/events.spec.ts)                                   |
| Delivery                | Queuing and claiming notification intents are atomic. SMTP requires TLS except for an unauthenticated loopback sink. Failed provider replies are recorded without raw exceptions. The Discord UI distinguishes skipped and failed syncs from success.                                    | [Notification tests](../../packages/core/src/__tests__/notifications.test.ts), [Discord tests](../../packages/plugin-discord/src/__tests__/discord.test.ts)                                                   |
| Tooling                 | Plugin edits check route ownership, configuration, and conflicts before replacing files. Failed changes restore package and lockfile state. App-specific Turbo configuration keeps app environment variables out of library cache keys.                                                  | [Plugin sync tests](../../packages/cli/src/__tests__/plugin-sync.test.ts), [distribution checks](../../tooling/test-distribution.mjs)                                                                         |

## Performance

The [SQLite benchmark](../../packages/core/benchmark.mjs) uses an in-memory database, 250 synthetic users, and a fresh scope for each operation. Counts include transaction control. The comparison used the same workloads on both builds. Run `pnpm bench:core` to measure the current checkout.

| Operation                        | Parent SQL statements | Updated SQL statements |
| -------------------------------- | --------------------: | ---------------------: |
| List all 250 accounts            |                 1,252 |                      8 |
| Load the full admin overview     |                 1,252 |                     16 |
| Summarize RSVPs                  |                     4 |                      2 |
| Save three settings              |                    14 |                      7 |
| Cancel the first waitlisted RSVP |                   255 |                      8 |

The new 50-account page took 8 statements and the dashboard summary took 11 at both 250 and 1,000 users. Full record reads still grow with the number of batches. Reproduce the larger case with `node packages/core/benchmark.mjs 1000` after building Core.

| Download                                 | Parent bytes | Updated bytes | Reduction |
| ---------------------------------------- | -----------: | ------------: | --------: |
| Full starter home page scripts           |      277,800 |       180,230 |     35.1% |
| Minimal starter home page scripts        |      282,894 |       182,186 |     35.6% |
| Eight affected package archives combined |      265,162 |       141,823 |     46.5% |

The browser comparison used fresh Chromium contexts at 1280 × 830 against local production builds. It summed `encodedBodySize` for loaded `/_next/static/` JavaScript resources through network idle, excluding fetch preloads. Archive sizes came from `pnpm pack` for Core, Config, Next, both blob adapters, and the three plugins. Those packages now build only their published ES module entry points.

## Verification and limits

- Node.js 24.2.0 and pnpm 12.15.0. Frozen install, peer checks, formatting, lint, workspace types, 101 package tests, and package builds.
- [Integration suite](../../e2e/README.md) with the required server matrix. Twelve database checks covered SQLite, file and network libSQL, PostgreSQL, and MySQL. Twenty-five HTTP and browser checks passed. Three cases apply only to the other starter.
- Both packed starters installed and built. Both archives passed local setup and type checks after extraction. In a clean workspace, each starter completed signup, onboarding, first-owner assignment, and dashboard access.
- The demo passed its database check and two Worker browser tests. Demo and docs builds passed Wrangler dry runs. The local SMTP fixture checked single-recipient delivery and rejection of authentication without TLS.
- A network libSQL setup run stalled in the native driver. The suite now runs migration setup in bounded CLI processes. Repeated runs passed. The underlying native behavior remains unconfirmed.

No production accounts, hosted databases, or live identity, storage, email, or Discord providers were exercised. Verify provider credentials, trusted origins, private bucket policy, and browser upload settings in the deployment environment. Upload checks cover metadata and size. They do not inspect file contents. Signed URLs remain usable until expiry. The shared demo is for fictional data. Interrupted notification deliveries can still require operator review. See [the delivery model](../adr/0013-mikroorm-and-core-auth.md).

## Standards

The review of the parent change identified three documented discrepancies and three engineering judgments. All six were addressed.

1. [Domain terminology](../../CONTEXT.md) conflated seeding roles and granting the first owner. The documentation now distinguishes the explicit owner command.
2. Several CLI actions bypassed the configured [HackKit logger](../adr/0010-hackkit-logger.md). App commands now use it.
3. The minimal starter still moved pressed buttons with reduced motion enabled. The reduced-motion rule now covers the active state.
4. Header and page paths repeated session reads. The Next host now reuses them within a render.
5. Compact navigation hardcoded the signed-in destination. Both layouts now honor the configured link.
6. Ordinary installs inherited SQLite-only settings and hid command output. The CLI confines those settings to explicit local setup and retains failure diagnostics.

## Spec

The [distribution plan](../plans/template-distribution.md) and [minimal starter brief](../../templates/nextjs-minimal/PRODUCT.md) identified four gaps. All four were addressed.

1. Anonymous public visits could initialize the database. The default cookie-free session path now defers runtime creation.
2. Removing a plugin could leave its factory in the application config. The CLI updates supported configurations and reports conflicts before changing app-owned code.
3. Removing sample content could leave empty footer or agenda sections. The starter skips them.
4. A failed auth request could leave a mobile visitor unable to retry. The forms restore their controls and display the error.

Standards had six findings, led by incorrect owner guidance. Spec had four findings, led by plugin removal leaving an unusable application config.
