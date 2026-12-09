/**
 * The single byte range an APK download may ask for, or `null` for "the whole
 * file".
 *
 * Only `bytes=start-` and `bytes=start-end` are honoured: the Android client
 * always resumes from its own byte offset, so a suffix request we never send is
 * answered with the whole object rather than a guess.
 */
export function parseByteRange(header: string | undefined, size: number) {
  if (!header) return null;
  const match = /^bytes=(\d+)-(\d*)$/.exec(header.trim());
  if (!match) return null;

  const offset = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (!Number.isFinite(offset) || offset >= size || end < offset) return null;

  return { offset, length: end - offset + 1, end };
}
