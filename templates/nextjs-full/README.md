# HackKit full Next.js template

Next.js app using MikroORM, Core-owned Better Auth, HackKit UI, Teams, Discord verification, and notifications.

Replace [app/icon.svg](app/icon.svg) to change the header logo and browser icon. Set the event and brand names in [lib/public-site-config.ts](lib/public-site-config.ts).

## Local setup

Use Node.js 22.17 or newer and pnpm 12.15.0. Run commands from the application directory.

If you chose local setup in `hackkit init` or used `--setup-local`, skip to step 3.

1. In a freshly extracted preview or a project created with `--no-install`, run `pnpm install`.
2. Run `pnpm setup:local`. It creates a private `.env` with a random auth secret or fills in an unchanged copy of `.env.example`. It preserves existing secrets, syncs plugins, generates and applies the initial SQLite migration, seeds roles, and runs `pnpm db:check`. It refuses an existing database or migration history.
3. Review and commit the migration, snapshot, and lockfiles. Keep `.env` private.
4. Run `pnpm dev` and open [localhost:3000](http://localhost:3000).

Use the manual steps for a project with committed migrations, a custom database, or a different plugin configuration.

## Manual setup

1. Run `pnpm install` if you skipped installation. Keep the generated `.env` private. On a fresh clone, copy [`.env.example`](.env.example) to `.env` and generate a unique auth secret.
2. Configure [hackkit.config.ts](hackkit.config.ts) and `.env`. Run `pnpm plugin:sync` after plugin changes.
3. For a new project with an empty database, run `pnpm db:generate --name initial`. Review the migration and snapshot. If the application already has a migration history, use it and skip generation.
4. Run `pnpm db:migrate`, `pnpm db:seed`, and `pnpm db:check`. Commit the migration, snapshot, and lockfiles.
5. Run `pnpm dev` and open [localhost:3000](http://localhost:3000).

Development defaults use `http://localhost:3000`, SQLite at `.data/web.db`, and local blob storage. OAuth, email, and Discord providers are optional locally. The runtime does not migrate or seed on startup. Plugin sync only updates routes and `hackkit.lock`.

## Set up the first owner

1. Sign up and complete registration with the intended organizer account.
2. Open [Settings](http://localhost:3000/settings) and copy the User ID.
3. In a second terminal in the application directory, run `pnpm setup:owner <user-id>` with that exact ID. Check that your terminal points to the same database as the app.
4. Open [Admin](http://localhost:3000/admin) to manage users and roles.

The command grants `core.owner` only when no owner exists. Repeating it for the same account is safe. The first signup has no special privileges. There is no public owner setup endpoint.

## Database commands

`pnpm db:reset` drops registered tables and migration history in the selected local SQLite database, then migrates and seeds. It refuses production and non-SQLite drivers. Never use it for data you need to retain.

## Database selection

| Driver                 | DATABASE_URL                               | HACKKIT_DATABASE_DIALECT           |
| ---------------------- | ------------------------------------------ | ---------------------------------- |
| SQLite                 | `file:.data/web.db`                        | `sqlite` (default for local paths) |
| local libSQL           | `file:.data/web.db`                        | `libsql` (explicit)                |
| network libSQL / Turso | `libsql://...` or `https://...`            | `libsql` (inferred)                |
| PostgreSQL             | `postgresql://user:password@host/database` | `postgresql` (inferred)            |
| MySQL                  | `mysql://user:password@host/database`      | `mysql` (inferred)                 |

Set `TURSO_AUTH_TOKEN` when the libSQL endpoint requires authentication. Driver options live in [lib/database-config.ts](lib/database-config.ts).

## Entity and migration workflow

Core, Better Auth, installed plugins (including disabled plugins), and application entities form one native MikroORM registry. Add app-owned `defineEntity` definitions through `entities` in `hackkit.config.ts`; plugins expose an `entities` array. Runtime and app migration scripts use the same registry. Auth plugins requiring extra tables or fields must declare them before initialization; undeclared schema fails early.

The template ships without migration history or schema snapshots. First setup generates a baseline for your configured database and entity registry. Commit it in your application repository. Later clones of that application apply its existing migrations; they do not generate another baseline. Existing databases must retain the migration history that created them.

The selected dialect uses `db/migrations/postgresql`, `db/migrations/mysql`, or `db/migrations/sqlite`. libSQL uses the SQLite dialect directory. `HACKKIT_MIGRATIONS_PATH` optionally overrides the directory, relative to this application or absolute. Maintain the history for the dialect your application uses. If your application supports several dialects, maintain and test each of those histories. After changing entities:

1. Select a disposable development database for the dialect using the variables above.
2. Run `pnpm db:generate --name describe-change`.
3. Review the generated TypeScript migration and snapshot. Generate for other dialects only if your application supports them.
4. Apply with `pnpm db:migrate` and validate against fresh databases.
5. Commit each supported dialect's reviewed migration and snapshot.

Set `enabled: false` on a registered plugin to disable behavior while keeping its schema and data. Removing it can generate table drops. Review data retention before applying them. `db:seed` only inserts missing configured role IDs; it does not update existing roles or assign them to users.

The database commands now use application-owned utility scripts, independently of the CLI. Use `db:status`, `db:check`, staged `db:migrate --to`, `db:rollback`, and `db:generate --blank` for upgrades. See [the migration guide](https://github.com/acmutsa/HackKitPlugin/blob/dev/docs/guides/database-migrations.md) for exact commands, data transformations, MySQL recovery, and plugin retention.

## Authentication and request scope

[lib/auth-options.ts](lib/auth-options.ts) supplies secrets, origins, and OAuth providers. Core owns Better Auth construction, native entities, and the pinned community adapter. Better Auth identity and HackKit profile fields share the canonical `core_user` row.

[lib/runtime.ts](lib/runtime.ts) initializes shared connections and registers a function that creates request-scoped domain APIs. Next owns cookies, headers, guards, and redirects. Browser mutations use the package-owned HTTP handler and return JSON DTOs. Browser code uses `@hackkit/core/client`; it does not import the ORM.

## Production configuration

Set explicit `DATABASE_URL`, `NEXT_PUBLIC_APP_URL`, `BETTER_AUTH_URL`, and `BETTER_AUTH_SECRET` (at least 32 characters). Configure `BETTER_AUTH_TRUSTED_ORIGINS` as a comma-separated list when needed. The app's production checks also require:

- `HACKKIT_BLOB_ADAPTER=s3`, bucket, region, access key, and secret key; set `HACKKIT_S3_ENDPOINT` for compatible stores.
- `DISCORD_GUILD_ID`, `DISCORD_BOT_API_URL`, `DISCORD_INTERNAL_AUTH_KEY`, and `DISCORD_PARTICIPANT_ROLE_ID` (or role name).
- Optional email through `HACKKIT_EMAIL_PROVIDER=resend` plus `RESEND_API_KEY`, or `smtp` plus SMTP settings.

See [env.ts](env.ts) for exact variable names. Database storage must persist across application restarts. Apply migrations and seed as explicit release steps. Builds must have valid configuration but do not apply schema changes.

The UI provider receives a typed better-call path client created at module scope in `app/providers.tsx`. Plugin components bind their endpoint types using the provider's HTTP settings. `hackkit plugin sync` installs page reexports and updates `hackkit.lock`; it generates no client metadata. The single `/api/hackkit/[...path]` route forwards POST and OPTIONS to the host handler. No app-level action wrappers or action maps are needed.
