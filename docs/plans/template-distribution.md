# Standalone templates and CLI initialization

The CLI build bundles both Next.js templates. The ten public packages share one version through the Changesets fixed group in [config.json](../../.changeset/config.json). The initial release is pending. The demo, docs, tests, and template applications stay private.

## Try it before publication

Use Node.js 22.17 or newer and the repository's pnpm version. Run `pnpm install` in the repository root.

- For a file-only preview, run `pnpm exec turbo run build --filter=@hackkit/cli...` followed by `node packages/cli/bin/hackkit.mjs init ../my-hackathon --no-install`. The generated manifest expects the matching HackKit release in your registry.
- To run a complete application before that release, run `pnpm test:distribution --archive`. Extract `dist/hackkit-minimal.tar.gz` or `dist/hackkit-full.tar.gz` outside the repository. Each preview includes the HackKit packages under `vendor/` and a pnpm override file. Keep them together. Third-party dependencies still install from npm.
- In the extracted directory, run `pnpm install`, `pnpm setup:local`, then `pnpm dev`. Setup generates a unique private auth secret on your machine. The archives contain no real environment files, database, migration history, or uploads.

## CLI behavior

With a matching release available, run `pnpm dlx @hackkit/cli init my-hackathon`. The CLI asks for missing choices in a terminal, including whether to initialize local SQLite. Every project gets a private `.env` generated from the template example. Existing destinations, including empty directories, are refused.

| Option               | Behavior                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `--template minimal` | Registration, administration, SQLite and local uploads. This is the default.                                               |
| `--template full`    | Adds Teams, Discord, email, S3 and additional database drivers.                                                            |
| `--yes`              | Skip prompts. Supply a directory and add `--setup-local` to opt into SQLite setup.                                         |
| `--no-install`       | Create files and a fresh private auth secret. Skip installation and plugin sync.                                           |
| `--setup-local`      | Install and sync, then generate, apply and seed a new SQLite database at `.data/web.db`. Incompatible with `--no-install`. |

By default, the CLI installs dependencies and synchronizes plugin routes. Select a database and plugins before running `pnpm db:generate --name initial`. Review the migration and snapshot. Apply with `pnpm db:migrate` and seed roles with `pnpm db:seed`. Commit the migration, snapshot and lockfiles. Subsequent clones apply the committed history.

Use `--setup-local` only for a fresh project with the template defaults. The command overrides inherited database and migration paths for its subprocesses. Clear unrelated database variables in your shell before running `pnpm dev`. Setup ends with `pnpm db:check` to detect pending migrations and schema drift. Better Auth may log that the MikroORM adapter has no runtime schema checker. Core checks model and field names during initialization. Run `pnpm db:check` after migrations to compare the live database with the application schema.

After completing registration, copy the User ID from `/settings` and run `pnpm setup:owner <user-id>` in the application directory. Ownership requires explicit assignment. See the [administration guide](../../apps/docs/content/docs/administration.mdx).

## Package verification

`pnpm test:distribution` builds the packages and packs them with pnpm. A temporary loopback registry serves only the HackKit scope. The test installs the packed CLI and creates both applications in sibling directories outside the workspace. It checks installation, plugin sync, SQLite migrations, seeding, schema drift, typechecking, production builds and generated CSS. It also checks the tarballs for unwanted files and verifies that repeating initialization cannot overwrite an existing application.

The template build reads the application sources, configuration, environment example and database scripts from `templates/nextjs-*`. Keep the file selection in [bundle-templates.mjs](../../packages/cli/bundle-templates.mjs) and the CLI build inputs in [turbo.json](../../turbo.json) in sync when adding files.

## Preparing a release

1. Run `pnpm changeset` for user-facing changes. Inspect `pnpm changeset status`. All ten packages should receive the same next version.
2. On a release branch, run `pnpm changeset version`, refresh the pnpm lockfile with `pnpm install`, and rebuild the packages. Re-run `plugin:sync` in both templates and the demo to refresh generated version markers and `hackkit.lock`. Review the diff.
3. Run package tests, typechecks, `pnpm test:e2e`, and `pnpm test:distribution`. Inspect the actual release tarballs. The CLI must be rebuilt after any version or template change.
4. Confirm ownership of the `@hackkit` scope, registry credentials, release tag and publishing workflow before publishing. The pull request checks do not publish packages.
