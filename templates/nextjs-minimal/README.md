# HackKit minimal Next.js template

A Next.js starter for hackathon registration and basic administration. It uses Core, Better Auth, HackKit UI, SQLite, and local file storage. It registers no plugins and needs no cloud-provider credentials.

## Customize the landing page

HackKit Weekend is a fictional student hackathon. The event information and agenda are examples. Registration, accounts, and the dashboard use your actual HackKit installation.

1. Edit [lib/public-site-config.ts](lib/public-site-config.ts) to change the event, brand, links, and footer notice. Replace the sample `@example.com` address to enable email links on the help page.
2. Edit `landing.schedule` using calendar dates in `YYYY-MM-DD` format. Write the session times in the venue’s time zone. The agenda is static and independent of the full template’s event management features.
3. Replace the lorem ipsum paragraphs and numbered FAQ entries. Common topics include eligibility, team size, costs, equipment, project rules, judging, and accessibility. Edit the project tracks and ways to get involved.
4. Replace the numbered sponsor labels with sponsor names. Add a `logo` to display it in place of the label. Add a `name` and optional `portrait` to each crew role. Import images from [app/_assets](app/_assets) just like the track illustrations.
5. Set a list to `[]` to hide the section and any associated navigation link. Set `landing.about` or `landing.illustration` to `null` to remove it. The hero switches to one column without an illustration.
6. Change the layout in [app/page.tsx](app/page.tsx) and [app/_site](app/_site). The illustrations, fonts, and font licenses are in [app/_assets](app/_assets). Replace [app/icon.svg](app/icon.svg) to change the site mark and browser icon.

These edits require no migrations or seed data. The shared `PublicLandingPage` from `@hackkit/ui` is also available for simpler layouts.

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

Configuration belongs to this folder. Optional local overrides go in `.env.local`. Defaults use `.data/web.db` and `.data/uploads` relative to this template. Starting the app never migrates or seeds its database. Start either template individually; both development servers use port 3000.

## Set up the first owner

1. Sign up and complete registration with the intended organizer account.
2. Open [Settings](http://localhost:3000/settings) and copy the User ID.
3. In a second terminal in the application directory, run `pnpm setup:owner <user-id>` with that exact ID. Check that your terminal points to the same database as the app.
4. Open [Admin](http://localhost:3000/admin) to manage users and roles.

The command grants `core.owner` only when no owner exists. Repeating it for the same account is safe. The first signup has no special privileges. There is no public owner setup endpoint.

## Database commands

Run `pnpm db:<command>` in the application directory. Commands are `generate`, `migrate`, `seed`, `status`, `check`, `rollback`, and `reset`. Arguments are forwarded, for example `db:generate --name add_field` or `db:rollback --to MigrationName`.

The template ships without migration history or snapshots. Generate a baseline once during new-project setup, after choosing your configuration. Commit the reviewed SQLite migration and snapshot under `db/migrations/sqlite` in your application repository. Later clones apply this history without generating another baseline. Future entity changes produce additional migrations. Existing databases must retain the history that created them.

`HACKKIT_MIGRATIONS_PATH` optionally overrides the migration directory, relative to this application or absolute. `db:check` fails on pending migrations or schema drift. `db:reset` drops the selected database's registered tables and migration history, then migrates and seeds; it is restricted to local SQLite in development/tests. Use only disposable data for reset.

## Production

Set `NEXT_PUBLIC_APP_URL` or `BETTER_AUTH_URL` and a `BETTER_AUTH_SECRET` with at least 32 characters. `DATABASE_URL` must be a local SQLite path, such as `file:/persistent/hackkit/web.db`. Set `HACKKIT_LOCAL_BLOB_BASE_DIR=/persistent/hackkit/uploads` for uploads. Both locations must persist across application restarts. This template requires a Node server with persistent disk storage.

Run `pnpm typecheck` and `pnpm build`, apply reviewed migrations and seed explicitly, then run its `start` command. Cloud services and plugins are configured only in the full template.
