---
"@hackkit/core": minor
"@hackkit/next": minor
"@hackkit/ui": minor
"@hackkit/cli": minor
"@hackkit/blob-local": minor
"@hackkit/blob-s3": patch
"@hackkit/config": patch
"@hackkit/plugin-teams": patch
"@hackkit/plugin-discord": patch
"@hackkit/plugin-notifications-email": patch
---

Add paginated participant search, a smaller dashboard response, streaming CSV exports, and shared file handlers. Batch database reads, make waitlist updates and email delivery more reliable, and protect administrator permissions. Keep plugin configuration and generated routes in sync when adding or removing packages.

New starters use Next.js 16 and React 19. The Next.js integration, UI, Teams, and Discord packages accept Next.js `^15.5.29 || ^16.4.5`. Install the database driver your app selects directly. The public profile now exposes only the role name. Use an authorized admin API to read permissions.

Keep one active super admin when editing roles or suspending accounts. New starter forms use `sessionStorageKey` for tab-scoped drafts. Custom forms can still opt into persistent drafts with `localStorageKey`.

Review custom file routes and storage adapters against the new upload contract. Private résumé links require the owning account or permission to view hackers. Configure the Discord bot to return an empty success or a JSON object. SMTP delivery requires TLS except for unauthenticated loopback development. These updates do not require a database migration.
