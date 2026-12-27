<p align="center">
  <img width="160" src="./apps/docs/app/icon.svg" alt="HackKit logo">
</p>

# HackKit

HackKit helps hackathon organizers manage registration, participant profiles, approvals, and event operations. It uses TypeScript, Next.js, MikroORM, Better Auth, and Tailwind CSS.

[Documentation](https://hackkit-docs.acm-utsa.workers.dev) · [Interactive demo](https://hackkit-demo.acm-utsa.workers.dev) · [Discord](https://discord.acmutsa.org)

## Choose a starter

| Starter                                       | Includes                                                                                                                                                                     |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Minimal](templates/nextjs-minimal/README.md) | An editable event site, email sign-in, registration, profiles, admin tools, SQLite, and local uploads                                                                        |
| [Full](templates/nextjs-full/README.md)       | Registration and administration plus teams, invitations, Discord, email delivery, managed events, RSVPs, event passes, scanners, and additional storage and database options |

Both starters use Next.js 16 and React 19. Use Node.js 22.17 or newer and the repository's pnpm 12.15.0. With Corepack installed, run `corepack enable` to make `pnpm` available.

## Run a workspace example

For a fresh checkout, run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build:packages
pnpm --filter @hackkit/template-nextjs-minimal setup:local
pnpm dev:minimal
```

Open [localhost:3000](http://localhost:3000). Local setup creates a private auth secret, syncs plugins, generates and applies the first SQLite migration, seeds roles, and checks the schema. It refuses to replace an existing database or migration history. For an existing app or another database, follow the starter's manual setup steps.

Sign up and complete registration. Copy your User ID from [Settings](http://localhost:3000/settings). In a second terminal, run `pnpm --filter @hackkit/template-nextjs-minimal setup:owner <user-id>` with that ID. Open [Admin](http://localhost:3000/admin) to manage access.

To use the full starter, substitute `@hackkit/template-nextjs-full` and `pnpm dev:full`. Both starters use port 3000. The root `dev`, `start`, and `db:*` commands target the full starter.

## Create a separate project

The initial npm release is pending. Run `pnpm test:distribution --archive` to build and test both starters with local packages. Extract `dist/hackkit-minimal.tar.gz` or `dist/hackkit-full.tar.gz` outside the repository. Keep the included `vendor/` directory and pnpm overrides together.

In the extracted directory, run `pnpm install`, `pnpm setup:local`, and `pnpm dev`. Review and commit your migrations, snapshot, and lockfiles. Keep `.env` and `.data/` private. See [standalone setup and release steps](docs/plans/template-distribution.md) for CLI options and [database migrations](docs/guides/database-migrations.md) for upgrades.

## Verify changes

| Command                             | What it checks                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `pnpm check`                        | Formatting, lint, package types, and unit tests                                  |
| `pnpm typecheck`                    | Types across libraries, templates, demo, docs, and integration tests             |
| `pnpm peers check` and `pnpm audit` | Peer dependencies and known advisories                                           |
| `pnpm bench:core`                   | SQL statement counts and local timings for organizer and RSVP operations         |
| `pnpm test:e2e`                     | Migrations, database behavior, production builds, HTTP routes, and browser flows |
| `pnpm test:distribution`            | Standalone installs and builds using the packed packages                         |

Install Chromium once with `pnpm --filter @hackkit/e2e exec playwright install chromium`. Run one integration suite at a time. The tests use ports 33017 and 33018 and replace template build output. The [E2E guide](e2e/README.md) explains how to use disposable database servers.

The [December 2026 review](docs/reviews/2026-12-27-quality-and-security.md) records the dependency audit, SQL and browser measurements, and checks that require a deployment environment.

## Demo, documentation, and community

The [demo](apps/demo/README.md) uses a shared fictional event. Use fictional data only. Follow its local database instructions before running `pnpm dev:demo` on port 3001. The [documentation site](apps/docs/README.md) runs on port 3002 with `pnpm dev:docs`.

For hosting help, [contact the projects officer](mailto:projectsofficer@acmutsa.org). To contribute, [join the project Discord](https://go.acmutsa.org/projectsdiscord) or email [the technical team](mailto:tech@acmutsa.org).

[HackKit contributors](https://github.com/acmutsa/HackKitPlugin/graphs/contributors)
