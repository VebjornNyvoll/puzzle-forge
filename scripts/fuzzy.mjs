// Tiny Levenshtein + normalisation for riddle/cipher answer matching. Kept
// in its own file so content-pack authors importing via module entry don't
// drag in the whole UI surface.

export function normalise(s) {
  return String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[^\p{L}\p{N} ]/gu, "");
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const m = a.length, n = b.length;
  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

// Returns {match: bool, distance, closestAnswer} for transparency in the
// GM's attempt log. `tolerance` is edit distance — 0 = exact, 1–2 = typo.
export function fuzzyMatch(attempt, accepted, tolerance = 1) {
  const a = normalise(attempt);
  let best = { distance: Infinity, answer: null };
  for (const ans of accepted) {
    const d = levenshtein(a, normalise(ans));
    if (d < best.distance) best = { distance: d, answer: ans };
    if (d === 0) break;
  }
  return { match: best.distance <= tolerance, distance: best.distance, closestAnswer: best.answer };
}
