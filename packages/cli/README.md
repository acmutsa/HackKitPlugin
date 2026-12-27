# HackKit CLI

Create a Next.js hackathon application with `hackkit init my-hackathon`. Use a new directory, Node.js 22.17 or newer, and pnpm. Run `hackkit init --help` to see all options.

- `hackkit init my-hackathon --yes --setup-local` creates a minimal project with a fresh SQLite database. Change into the directory and run `pnpm dev`.
- `hackkit init my-hackathon --template full` adds Teams, Discord and email integrations. Configure the app and review the initial migration before applying it.
- `hackkit init my-hackathon --no-install` writes the project without running pnpm.

Each new project gets a private `.env` with a unique auth secret. The interactive installer offers local SQLite setup. For an extracted preview, run `pnpm install` and `pnpm setup:local` in the application directory.

After registration, copy the User ID from Settings and run `pnpm setup:owner <user-id>` to grant the first owner role. Manage subsequent roles through `/admin`.

The generated README explains configuration, migrations, owner access and production requirements. Keep `.env` private. Commit the application migration history and lockfiles.

See the [distribution guide](https://github.com/acmutsa/HackKitPlugin/blob/dev/docs/plans/template-distribution.md) to try local packages before publication.
