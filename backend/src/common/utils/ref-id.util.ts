/**
 * Returns the id of a Mongo reference as a string.
 * A reference may be an ObjectId, a string, a populated document, or a plain
 * object read back from the Redis cache. `toString()` only works for the first two.
 */
export function refId(ref: unknown): string {
  if (ref && typeof ref === 'object' && '_id' in ref) {
    return String((ref as { _id: unknown })._id);
  }
  return String(ref);
}
