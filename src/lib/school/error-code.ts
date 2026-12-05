// The error code in the body of a school's failed answer.
//
// The school answers every failure with `{ "error": { "code": string, "message": string } }`. Older answers put the
// code at the top (`{ "code": "…" }`) or as the error itself (`{ "error": "…" }`); those are still read.

/** The code of a failed answer's body (already parsed from JSON); null when it carries none. */
export function errorCode(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const { error, code } = body as { error?: unknown; code?: unknown }
  if (error && typeof error === 'object') {
    const inner = (error as { code?: unknown }).code
    return typeof inner === 'string' ? inner : null
  }
  if (typeof error === 'string') return error
  return typeof code === 'string' ? code : null
}
