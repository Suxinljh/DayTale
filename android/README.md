# DayTale for Android

Native Kotlin + Jetpack Compose client. Product behaviour is defined by
`docs/prd/V2.0-Android/PRD.md` and the architecture by
`docs/prd/V2.0-Android/Technical-Spec.md`; both were reconciled against the iOS
sources, which remain the behaviour source of truth.

The Web/Worker backend is untouched — Android speaks the same bearer-token JSON
API as iOS, so nothing here needs a server change.

## Toolchain

| Requirement | Version used here |
| ----------- | ----------------- |
| JDK         | 21 (17 is the floor) |
| Android SDK | platform 35, build-tools 35.0.0, platform-tools |
| Gradle      | wrapper 8.14.3 (downloaded on first run) |
| AGP / Kotlin | 8.13.2 / 2.2.21 |

`local.properties` (git-ignored) must exist before the first build:

```properties
sdk.dir=/absolute/path/to/android-sdk
daytale.apiBaseUrl=http://10.0.2.2:5173
```

`daytale.apiBaseUrl` becomes `BuildConfig.API_BASE_URL`. Debug defaults to the
emulator's host loopback (`10.0.2.2:5173`), so run `pnpm dev -- --host` in the
repo root first; on a physical device override it with the Mac's LAN address.

`pnpm dev` binds localhost only. The emulator's `10.0.2.2` alias reaches the
host's loopback, but it is the first thing to break when the emulator's network
stack is unhealthy — `adb reverse tcp:5173 tcp:5173` plus
`daytale.apiBaseUrl=http://127.0.0.1:5173` is the dependency-free fallback, and
it also works for a locally running mock server.
Release builds ignore it and pin `https://daytale.luckysuxin.top`.

Release signing is read from `android/keystore.properties` (git-ignored as
well):

```properties
storeFile=/absolute/path/to/daytale.jks
storePassword=…
keyAlias=…
keyPassword=…
```

All four keys present → `assembleRelease` emits a signed, installable APK; no
file (or an incomplete one) → the release variant stays unsigned, so a missing
keystore can never be mistaken for a shippable build. Pointing it at
`~/.android/debug.keystore` (`storePassword=android`,
`keyAlias=androiddebugkey`, `keyPassword=android`) is enough to put a
production-API build on a device, but such an APK cannot be published and a
later build signed with a real key cannot update it — the device needs a clean
install.

## Commands

```bash
cd android
./gradlew :app:assembleDebug         # debug APK
./gradlew :app:testDebugUnitTest     # JVM unit tests
./gradlew :app:lintDebug             # Android Lint, errors fail the build
./gradlew :app:assembleRelease       # signed when keystore.properties exists
```

The web app, Worker and D1 are still built from the repo root with `pnpm`
(`pnpm typecheck && pnpm lint && pnpm test`); the Android module is not part of
that pipeline and must be validated with the Gradle commands above.

## Layout

```text
app/src/main/java/top/luckysuxin/daytale/
├── app/        AppContainer (manual DI), MainActivity
├── core/       model / networking (OkHttp + kotlinx.serialization) / auth
├── design/     design tokens, theme, shared Compose primitives
├── feature/    one package per screen (splash, signin, password, main, …)
└── ui/         DayTaleApp — the root composable that routes on session phase
```

Rules worth keeping: colours only via `design/Tokens.kt` (ported from
`ios/DayTale/Design/Theme.swift`), no Material You dynamic colour, dark theme
only, and every `/api/auth/*` call sends `Origin: daytale://app` because Better
Auth's CSRF check requires a trusted origin and OkHttp sends none.

## Icons

Icons are Phosphor Icons (https://phosphoricons.com, MIT), Android only — web and
iOS keep their own sets. `design/PhosphorIcons.kt` is **generated**: only the
icons the app actually uses are emitted, so the whole set costs a few KB instead
of megabytes. To add one, append `"<weight>:<name>"` to `ICONS` in
`tools/generate_phosphor_icons.py` (weights: thin, light, regular, bold, fill,
duotone) and re-run:

```bash
python3 tools/generate_phosphor_icons.py
```

Never hand-edit `PhosphorIcons.kt`; the script is the source of truth and pins
the Phosphor version it downloads.

## Backup

Photos leave the phone only through the server's own protocol, in this order:
draft → upload-intents → signed PUT (original + thumbnail) → complete → publish
(`core/backup/BackupCoordinator.kt`, Technical-Spec §9). Details that bite:

- originals are normalised first (`ImageNormalizer`): JPEG/PNG/WebP pass through
  byte-for-byte, HEIC/HEIF/AVIF are decoded with `ImageDecoder` and re-encoded as
  JPEG q92 with `DateTimeOriginal`/GPS copied across; thumbnails are 1600 px
  longest edge, q80. All files land in `filesDir/staging` so a failed upload can
  be retried after a process death without re-reading MediaStore.
- the signed PUT uses its own OkHttp client with no bearer token — sending one
  to R2/S3 breaks the signature.
- `PhotoRef.failureReason` (Room v2, `MIGRATION_1_2`) keeps the reason a photo
  failed; nothing is destructive, an unbacked local row is the user's only copy.
- `AutoBackupEngine` is the foreground pump: one moment at a time, oldest first,
  300 s backoff per moment, re-pumped on network availability. `auto_backup_enabled`
  and `wifi_only` live in DataStore (`BackupSettings`).
- the emulator often reports no active network (only `adb reverse` works). With
  "仅在 Wi-Fi 下备份" on, the pump correctly waits; turn it off in 设置 to exercise
  the upload path against the mock.

## Progress against the M5 scope

Implemented and verified with `:app:assembleDebug`, `:app:testDebugUnitTest` and
`:app:lintDebug`:

- Featured tab: featured album picker, centre-snapped film strip with insert
  animation, five-state backup badge, backup sheet, calm three-per-lifetime
  backup nudge.
- Settings: profile, featured album / photo layout preferences, cloud storage
  cards, backup settings page, cache page (thumbnails / originals / total),
  trash with restore and permanent delete, password sheet, account deletion.
- Viewers: share, save to `Pictures/DayTale`, EXIF info sheet, delete (cloud) or
  remove (local) with confirmation; pinch and double-tap zoom; chrome hides on
  tap.
- Cloud moment: masonry grid ⇄ film strip with pinch or the header button, and
  "添加照片" creates the local twin that the backup pump later appends to the
  existing cloud record.
- Timeline: moments whose cloud copy was deleted are listed in a sheet with
  "保留在这里" / "移除本机副本" instead of being removed silently.
- Landscape: the bottom bar becomes the 76 dp right-edge rail and the album and
  timeline grids go from two to four columns.

Pull-to-refresh is wired on featured, albums, timeline, cloud moment and trash
through `PullToRefreshBox`; each view model exposes `refreshing` so the gesture
spinner and the first-load spinner never fight.

The viewer also drags down to close while the photo is at fit scale; a zoomed
photo keeps that gesture for panning.

The album timeline now hands its title from the scrolling hero to the top bar
over 36 dp, and an unreadable local photo says 「不可访问」 instead of showing a
blank tile.

`PLAY-COMPLIANCE.md` is the M6 checklist: permissions declaration, Data safety
answers, account-deletion entry points and the pre-submit matrix. Fill in the
public privacy-policy and account-deletion URLs before submitting.

## Type

Text uses the same split as iOS: **Montserrat for Latin and digits, MiSans for
Chinese**. Compose `FontFamily` entries are weight alternatives rather than a
per-glyph fallback chain, so `uiFontFamily()` in `design/Tokens.kt` builds one
platform `Typeface.CustomFallbackBuilder` per weight — a Latin-subset Montserrat
cut (~43 KB each) over the MiSans variable font pinned to that `wght`, then the
system sans for anything outside the subsets.

MiSans (`res/font/mi_sans.ttf`) is Xiao Mi's free-for-commercial-use CJK face.
The bundled file is a subset — GB2312 plus every glyph this app ships (7 781
glyphs) — and keeps the `wght` axis, so one 4 MB resource serves 400/500/600/700
with real instances instead of four 3 MB statics. Anything a user types outside
that set falls back to the platform CJK font; widen the subset rather than
bundling the 20 MB variable font. No serif anywhere: Chinese set in Songti read
heavy at title sizes, so both clients use one sans voice at the iOS size ramp.
