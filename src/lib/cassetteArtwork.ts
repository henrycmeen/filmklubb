/** Fall back to the film cover when a printed still is missing or unavailable. */
export function cassetteLabelImage(
  cover: string,
  label?: string,
  failed?: string,
) {
  return label && label !== failed ? label : cover;
}

/** Keep the same wear pattern for a cover in voting, results, and the archive. */
export function cassetteWear(cover: string) {
  let hash = 2166136261;
  for (let index = 0; index < cover.length; index++) {
    hash = Math.imul(hash ^ cover.charCodeAt(index), 16777619);
  }
  return (hash >>> 0) % 6;
}
