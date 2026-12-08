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

## Commands

```bash
cd android
./gradlew :app:assembleDebug         # debug APK
./gradlew :app:testDebugUnitTest     # JVM unit tests
./gradlew :app:lintDebug             # Android Lint, errors fail the build
./gradlew :app:assembleRelease       # needs android/keystore.properties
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
