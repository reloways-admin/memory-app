# Memory App: notes for agents

- Next.js 16 (App Router, `proxy.ts` instead of middleware, `params` are promises). Read the guide in
  `node_modules/next/dist/docs/` before using an API you are unsure of.
- Database: Drizzle on Postgres (`lib/db/`). A schema change is a new migration (`npm run db:generate`),
  never an edit of an applied one. Locally PGlite in `data/pglite`; tests use an in-memory one.
- Every page and action checks the viewer itself (`requireMember` / `requireAdmin` in `lib/auth.ts`);
  `proxy.ts` is only a first sign.
- Texts live in `lib/i18n/messages.ts` (he, de, en). Client components pick them with `MESSAGES[lang]`:
  some texts are functions, which a server page can't pass as props.
- Photos are shrunk in the browser (`components/add/photo-files.ts`) and stored privately; they are
  served only through `app/media/[...path]`.
- Checks: `npm run check` and `npm run build`.
- Versions: families run forks and update with "Sync fork" when Manage says a new version is ready.
  A push that changes the app raises `version` in `package.json` (and `package-lock.json`) and adds
  the same version at the top of `updates.json`, with a few lines in he, de and en
  (`tests/updates.test.ts` checks they match).
