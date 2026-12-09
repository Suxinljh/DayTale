# AGENTS.md

## 1. Project Overview

DayTale — a personal photo journal organised by time. React SPA + Hono API + D1 + R2 + Better Auth, **built and deployed as a single Cloudflare Worker**.

Domain model: **Album → Moment → Photo (asset)**. One album is one timeline; one moment is one event, always created manually (no automatic clustering).

Product contracts live in `docs/prd/V1.0/` (PRD, Technical-Spec, Database-Schema, UI-Spec). **Read the relevant spec before changing behaviour — do not infer it from the README.** The spec is the source of truth for API contracts, error codes, object-key format and cleanup rules.

## 2. Technical Stack

Versions are pinned in `package.json`; do not introduce alternative or competing libraries.

| Layer              | Choice                                                         |
| ------------------ | -------------------------------------------------------------- |
| UI                 | React 19, React Router 7, Tailwind CSS 4                       |
| Build              | Vite 7 + `@cloudflare/vite-plugin`                             |
| Server state       | TanStack Query                                                 |
| Client UI state    | Zustand                                                        |
| Forms / validation | React Hook Form + Zod 4 (shared schemas)                       |
| API                | Hono on Cloudflare Workers                                     |
| Database           | Cloudflare D1 (SQLite) + Drizzle ORM                           |
| Auth               | Better Auth (email + password, session cookie)                 |
| Storage            | Cloudflare R2, browser-direct uploads via SigV4 presigned URLs |
| Tests              | Vitest                                                         |

Requires Node ≥ 22.12 and pnpm ≥ 10.

## 3. Architecture and Boundaries

Layering that is not obvious from any single file:

- **Routes are thin**: parse request → `parseBody(schema, ...)` → call a service → return the envelope. Business rules and ownership checks live in `worker/services/`, never in `worker/routes/`.
- **Ownership checks are centralised** in `worker/services/permission.service.ts` (`getOwnedAlbum` / `getOwnedMoment` / `getOwnedAsset`). Any endpoint touching a resource must go through them instead of hand-writing `where` clauses. Asset access validates the full asset → moment → album → user chain.
- **The client never fetches business endpoints directly.** Add a method to `src/services/api-client.ts` and call it through TanStack Query.
- **Zustand holds cross-component UI state only.** Server entities are cached by TanStack Query; never keep a second copy.
- Forms reuse the _same_ Zod schema from `shared/schemas/` on both sides — do not write a second validation rule set.
- **Import boundaries are enforced by three separate tsconfigs**: `src/` may only import `@/*` and `@shared/*`; `@worker/*` and `@db/*` exist only in the worker project. Never import worker or db code into the SPA.

## 4. Commands

```bash
pnpm dev                 # the only dev command: Vite (5173) + Worker in workerd, one process
pnpm typecheck           # all three projects: app / worker / node
pnpm lint                # ESLint flat config
pnpm test                # Vitest, run once
pnpm test <path>         # single file, e.g. pnpm test shared/schemas/moment.test.ts
pnpm test -t "<name>"    # single test by name
pnpm format              # Prettier write
pnpm build               # typecheck + vite build
```

Database:

```bash
pnpm db:generate         # generate SQL migration after editing db/schema.ts
pnpm db:migrate:local    # apply to local D1
pnpm db:studio           # inspect data
```

Notes that cost time if unknown:

- **Do not run `tsc` on a single file.** The three projects differ in `lib`, `types` and `paths`; isolated runs produce false errors. Use `pnpm typecheck`.
- `pnpm test` passes but the process may linger ~10s and print `close timed out` / "something prevents Vite server from exiting" (Cloudflare plugin teardown). This is not a test failure.
- `pnpm dev` prints `Establishing remote connection...` because R2 is remote-bound (see §6). It requires an authenticated Wrangler (`pnpm wrangler login`).
- `pnpm dev` binds localhost only; use `pnpm dev -- --host` for LAN/mobile testing.

Required validation after a change: `pnpm typecheck && pnpm lint && pnpm test`, plus `pnpm build` when the change touches build config, the worker entry or deployment. Report the commands actually run and their real results; never claim an unexecuted check passed.

## 5. API Conventions (hard constraints)

Success `{ data, meta? }`; failure `{ error: { code, message, details } }`.

- Throw only `ApiError` (`worker/lib/errors.ts`); `app.onError` renders the envelope. Never hand-write error JSON in a route.
- Error codes come from the fixed table in Technical-Spec §9 — do not invent new ones.
- **`userId` comes only from the verified session** written by the `requireUser` middleware (`c.get("user").id`). Never read a user identifier from body or query.
- Missing, soft-deleted, or not-owned resources all return **404**, not 403 — 403 would leak existence.
- **`/app/*` is the only public area**: `worker/routes/releases.ts` serves the Android update manifest and streams the APK out of the private R2 bucket. It sits outside `/api` (no session, no `requireUser`), and an APK is reachable only through a published `app_releases` row — never by naming an object key.
- Error responses and logs must never contain R2 secrets, full presigned URLs or internal stack traces. Log structured JSON: `console.error(JSON.stringify({ event, requestId, ... }))`.

## 6. Data and Storage

- **Soft delete everywhere**: business tables carry `deletedAt`; every query must filter `isNull(deletedAt)`. Physical deletion happens only in the cron job (`worker/jobs/cleanup.ts` + `storage_deletion_jobs`).
- **D1 has no interactive transactions.** Use `runBatch()` (`worker/lib/db-batch.ts`, already chunked at 50 statements). Never write `db.transaction(async ...)`.
- Timestamps are `integer` milliseconds. `eventDate` is a user-chosen `YYYY-MM-DD` string and the timeline sort key — do not conflate it with `createdAt`.
- **Object keys are generated server-side only** (`worker/storage/object-keys.ts`); clients never supply a key. Format is defined in Technical-Spec §11.
- **The R2 bucket is private with no public domain.** Images are served only through the signed `/img/*` gateway after an ownership check. Never enable public bucket access or return a bare key as a URL.
- **`wrangler.jsonc` sets R2 `remote: true`** — local dev reads _and writes_ the production bucket. Treat local upload/delete debugging as touching real data.
- `db/auth-schema.ts` is generated by the Better Auth CLI (`pnpm auth:generate`) — **never hand-edit**. Business tables live only in `db/schema.ts`; the two schemas must not own the same table.
- Never edit an already-generated migration in `db/migrations/`; change the schema and generate a new one.

## 7. UI and Styling

- Tailwind 4 design tokens are declared in `src/styles/index.css` under `@theme` (`paper`, `ink`, `muted`, `line`, `accent`, …). **Use token classes; no hardcoded hex or arbitrary values.**
- `font-display` for headings and `font-sans` for body are set in the base layer — do not re-apply per component.
- Merge class names with `cn()` (`src/lib/utils.ts`).
- Reuse `components/ui/` primitives (`empty-state`, `error-state`, `skeleton`, `button`, `cover`) instead of creating parallel versions.
- Query defaults are `staleTime: 30_000`, `retry: 1`, `refetchOnWindowFocus: false` (`src/app/providers.tsx`); changing them needs a reason.
- Visual reference: `docs/prd/V1.0/UI-Spec.md`. Do not redesign established components.

## 8. Code Style

- Prettier: `printWidth 90`, double quotes, semicolons, `trailingComma: all`, 2 spaces. Run `pnpm format`; never hand-align.
- TS `strict` + `noUnusedLocals` / `noUnusedParameters`; prefix unused params with `_`.
- `verbatimModuleSyntax` is on: **type-only imports must use `import type`**.
- Comments explain _why_, in English, matching the existing style.
- Tests are Vitest, `*.test.ts` colocated with the code under test, covering Zod schema edges and pure functions (see `shared/schemas/moment.test.ts`).

## 9. Environment and Red Lines

- `.dev.vars` holds git-ignored local secrets and overrides the `vars` block of `wrangler.jsonc` in local dev. **Never print, commit, or copy its values into code or docs.** Add new variables as placeholders in `.dev.vars.example`.
- `vars` in `wrangler.jsonc` are production values; changing them changes the live site.
- R2 S3 credentials are server-side only and must never reach the client bundle.
- Do not run these without an explicit request: `pnpm deploy`, `pnpm db:migrate:remote`, `wrangler deploy`, `wrangler secret put`, `wrangler d1 delete`, and any commit or push.
- Schema changes, auth/permission logic changes, and adding or removing production dependencies require explicit approval first.
- Write Cloudflare / Better Auth / Drizzle code against the docs for the versions pinned here — not beta docs or other-version examples.

## 10. Git and Commits

Trunk-based: `main` is the only branch and tracks `origin/main`. No commitlint or git hooks are installed, so the convention below is enforced by the author, not by tooling.

Format — `type: lowercase imperative summary`, no trailing period, ≤ 72 chars:

```text
feat: serve private images from img.luckysuxin.top via signed gateway
chore: move production domains into wrangler vars, keep localhost as dev override
```

- Types in use: `feat`, `fix`, `refactor`, `chore`, `docs`, `test`. Optional scope is the module, not the file: `feat(worker): …`, `fix(moments): …`, `chore(db): …`.
- The summary states the user-visible effect, not the file list. Put reasoning and trade-offs in the body.
- One commit per coherent change. A schema change and its generated migration belong in the **same** commit — never split them.
- Keep `pnpm format` output out of unrelated commits; do not mix a repo-wide reformat into a feature commit.
- Never commit `.dev.vars`, `.wrangler/`, `dist/` or local SQLite files (see `.gitignore`).
- Committing and pushing require an explicit request (§9). Inspect `git diff --staged` before committing.

## 11. Completion Report

Report factually and briefly: what changed, the key files touched, any non-obvious decision, the validation commands actually executed with their results, and anything left unverified. Inspect the final diff before reporting completion.

## 12. Android Client

`android/` is a separate Gradle project (Kotlin + Jetpack Compose, package
`top.luckysuxin.daytale`). It is **not** part of the `pnpm` pipeline — the
commands in §4 do not compile it, and Gradle does not compile the Worker.

```bash
cd android
./gradlew :app:assembleDebug          # debug APK
./gradlew :app:testDebugUnitTest      # JVM unit tests
./gradlew :app:lintDebug              # lint; errors fail the build
```

- Product behaviour is spec'd in `docs/prd/V2.0-Android/` (`PRD.md`,
  `Technical-Spec.md`), reconciled against the iOS sources. When the two
  disagree, `ios/DayTale/` wins — the iOS PRD is known to lag the code.
- Requires JDK 17+ (21 used), Android SDK platform 35 / build-tools 35.0.0, and
  a git-ignored `android/local.properties` with `sdk.dir` and
  `daytale.apiBaseUrl` (`BuildConfig.API_BASE_URL`; debug defaults to
  `http://10.0.2.2:5173`). See `android/README.md`.
- It talks to the same Worker API as iOS: bearer token, `{ data, meta? }`
  envelope, and `Origin: daytale://app` on every `/api/auth/*` call. No worker
  or D1 change is needed to ship a client feature that iOS already has.
- `pnpm dev` binds localhost; for the emulator prefer
  `adb reverse tcp:5173 tcp:5173` with `daytale.apiBaseUrl=http://127.0.0.1:5173`
  over the `10.0.2.2` alias, which fails silently when the emulator network is
  unhealthy.
- Debug builds allow cleartext HTTP (`app/src/debug/AndroidManifest.xml`);
  release does not, so any non-TLS base URL only works in debug.
- Styling comes only from `design/Tokens.kt`; dark theme only, no Material You.
- Glass renders through the vendored `:glass` module (`android/glass/`, upstream
  `Kyant0/AndroidLiquidGlass`, Apache-2.0). Tiers are `Full` / `Frosted` /
  `Flat`, decided by `GlassTier.resolve` and never by a local SDK check; visual
  numbers live only in `DayTaleGlass` in `design/Tokens.kt`. Do not stack
  `Modifier.blur` on top of a glass surface, and never put glass inside a
  `LazyColumn` / `LazyVerticalGrid` item.
- One preset per size, never one preset for all: `DayTaleGlass.style` (panels,
  16/32), `compact` (44dp discs, 11/22), `dock` (the 72dp pill, 18/36). A lens
  throw is capped by the shape's radius — past it the outer ring folds through
  the centre — so a preset is chosen by height, not by taste. Only the bend and
  the frost may differ between presets; fill and rim stay identical.
- The frost is a single host capture with the `RenderEffect` attached to the layer in
  `GlassBackdropHost`'s `SideEffect`, before each frame's record. This renderer drops a
  `RenderEffect` (and a `translate`) applied at replay time, so a surface never blurs its
  own slice: it registers geometry (`GlassPatch`), and `Modifier.glassPatches` clips the
  capture to each shape in host coordinates before the chrome draws. Recording must go
  through the vendored `recordLayer`; a direct `GraphicsLayer.record` does not paint
  `drawContent()` into the layer.
- Glass fill is one flat grey, never a vertical gradient: a gradient paints its
  own fake top light and fights the refraction. Two alphas, one meaning:
  `glassFillAlpha` (6%) over a captured backdrop so the bend has something to
  bend, `fillAlpha` (16%) for the no-capture frost. The rim keeps its gradient —
  that one _is_ the highlight.
- Lens numbers follow the upstream tutorial's ratio (band = height/4, throw =
  height/2, blur small): 44dp → 11dp/22dp, panels → 16dp/32dp. Shrinking the
  band while keeping a heavy blur is what made the bend invisible once already.
- Glass "off" is not `Flat`: `resolveGlassTier` returns `Frosted` and
  `blurRadiusOrBoosted` adds 3.6× blur, so the switch trades refraction for a
  heavier frost (5dp disc → 18dp, 6dp pill → 21.6dp). Only an API ≤ 30 device falls all the way back to the wash.
- Glass only earns its cost where content passes underneath: on pure black there
  is nothing to bend, so a surface there should be `Flat` instead. The album's
  moment list is the case the whole effect was tuned for — covers scroll under
  the dock and the bend plus dispersion finally read. A floating bar
  needs its content in the same `GlassBackdropHost`'s `backdropContent` and
  scrolling beneath it — which is why the tab dock floats (`LocalDockInset`) over
  the grid rather than sitting in a `Scaffold` slot.
- A `Dialog` or `Popup` is its own window: it cannot see an outer host's capture.
  Glass inside one must bring its own `GlassBackdropHost` (the photo viewer does),
  otherwise it renders `Flat`. One host per screen — nested hosts mean two
  full-screen captures per frame.
- Every top bar wears the same disc (back / add / menu / the backup cloud), so all
  of them need a live host, not just the dock: a tab root captures whenever its
  dock is up — the featured tab included, whose badge used to be the one disc on
  screen that could not refract — and a pushed page that hides the dock must bring
  its own host (the photo picker does). Capturing a static page is cheap on the
  target device: featured measured 6ms 50th / 12ms 99th with zero janky frames.
- Backup is server-protocol driven (`core/backup/`): draft → intents → signed
  PUT → complete → publish. The signed PUT must not carry the bearer token, and
  staging files under `filesDir/staging` are the retry source — never delete
  them on failure. Room v2 adds `PhotoRef.failureReason` via `MIGRATION_1_2`;
  local rows are the user's only copy until publish succeeds.
- Side-load updates: `core/update/` checks `GET /app/latest`, downloads into
  `externalFilesDir/updates` (never `cacheDir` — the system may evict it between
  download and install), verifies the manifest SHA-256, then hands the file to
  the system installer via FileProvider. Publishing is
  `node scripts/publish-android.mjs "说明"` (APK → R2, row → `app_releases`);
  it needs `pnpm deploy` for `/app/*` to exist and `versionCode` bumped by hand.
  A different signing key makes the update install fail with
  `INSTALL_FAILED_UPDATE_INCOMPATIBLE` — uninstall first, and back up to cloud.
