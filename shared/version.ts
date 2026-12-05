import pkg from "../package.json";

/**
 * The deployed version, read straight from `package.json` — one source of truth
 * for the console changelog, the settings page and the Worker. `scripts/release.mjs`
 * adds one to the patch segment on every deploy (`0.1.10` → `0.1.11`); minor and
 * major move only by hand, when a feature batch or a breaking change ships.
 */
export const APP_VERSION: string = pkg.version;
