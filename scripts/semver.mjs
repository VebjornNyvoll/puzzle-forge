// Minimal semver compare + compatibility check. Avoids a dep for one helper.
// Supports "MAJOR.MINOR.PATCH" — ignores pre-release tags.

function parse(v) {
  const parts = String(v ?? "0.0.0").split(".").map(n => parseInt(n, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function compare(a, b) {
  const [a1, a2, a3] = parse(a);
  const [b1, b2, b3] = parse(b);
  if (a1 !== b1) return a1 - b1;
  if (a2 !== b2) return a2 - b2;
  return a3 - b3;
}

// Registration rule: same MAJOR is compatible. Different MAJOR is a hard
// incompatibility and the consumer should upgrade. MINOR/PATCH mismatches
// warn but still register — we're additive within a major.
export function checkApiVersion(consumerVersion, currentVersion) {
  const [cMajor, cMinor] = parse(consumerVersion);
  const [curMajor, curMinor] = parse(currentVersion);
  if (cMajor !== curMajor) {
    return { ok: false, reason: "majorMismatch", consumer: consumerVersion, current: currentVersion };
  }
  if (cMinor > curMinor) {
    return { ok: true, warn: "consumerAhead", consumer: consumerVersion, current: currentVersion };
  }
  return { ok: true };
}
