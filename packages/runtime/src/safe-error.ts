/**
 * What an unexpected dependency failure is allowed to look like in a log line (spec 089): the error's
 * class name and, when it is a short machine code such as `ECONNRESET` or `SQLITE_BUSY`, that code.
 * Never the message, stack or properties — a database driver, storage SDK or host error routinely
 * quotes whatever it was handed (a connection string, a signed URL, a key id, a Bearer token) there.
 * Auth handlers have always logged this way (spec 069); every other unexpected-error path shares it.
 */
export function describeErrorForLog(err: unknown): string {
  if (!(err instanceof Error)) return typeof err;
  // `name` is writable too, so it is held to the same shape as the code.
  const name = SHORT_TOKEN.test(err.name) ? err.name : 'Error';
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' && SHORT_TOKEN.test(code) ? `${name} (${code})` : name;
}

const SHORT_TOKEN = /^[A-Za-z0-9_.-]{1,64}$/;
