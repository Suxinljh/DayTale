/**
 * The file name a published Android build carries on disk.
 *
 * One rule, two consumers: `/app/latest` reports it so the in-app updater can
 * save the download under the same name, and `/app/download/:code` sends it as
 * `Content-Disposition` so a browser save or a download manager does too. The
 * version name, not the code, is what a person reads in their 下载 folder.
 */
export function apkFileName(versionName: string): string {
  // Version names come from Gradle (`2.0.20`); strip anything a filesystem or a
  // header would treat as special rather than trusting the build file blindly.
  const safe = versionName.replace(/[^0-9A-Za-z._-]/g, "-");
  return `DayTale-Android-release-${safe}.apk`;
}
