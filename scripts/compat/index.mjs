// Thin compatibility layer. Feature-detect before version-gating so the
// module keeps working as Foundry evolves. Every shim lives here; call sites
// import from this module, never reach into Foundry internals directly.

export function getFoundryMajor() {
  const ver = game?.version ?? game?.data?.version ?? "0";
  return parseInt(String(ver).split(".")[0], 10) || 0;
}

export function hasApplicationV2() {
  return !!foundry?.applications?.api?.ApplicationV2;
}

export function hasDialogV2() {
  return !!foundry?.applications?.api?.DialogV2;
}

export function getApplicationV2() {
  const api = foundry?.applications?.api;
  if (!api?.ApplicationV2) {
    throw new Error("Puzzle Forge requires Foundry's ApplicationV2 API (v12+). Your Foundry build does not expose foundry.applications.api.ApplicationV2.");
  }
  return {
    ApplicationV2: api.ApplicationV2,
    HandlebarsApplicationMixin: api.HandlebarsApplicationMixin
  };
}

// Scene controls hook structure changed between v12 (object map) and v13+
// (array of tool groups). This normalises both — call sites pass a logical
// group+tool and we merge it into whatever shape the current version uses.
export function addSceneControl(controls, groupDef) {
  if (Array.isArray(controls)) {
    // v13+: array of control groups
    controls.push(groupDef);
    return;
  }
  if (controls && typeof controls === "object") {
    // v12: object keyed by group name
    controls[groupDef.name] = groupDef;
    return;
  }
}

// Normalise a "list of user IDs to send to" so sockets work whether we're
// talking to one user or many. Foundry's own socket emit only supports
// broadcast or single-recipient; socketlib handles arrays natively.
export function normaliseRecipients(recipients) {
  if (!recipients) return null;
  if (Array.isArray(recipients)) return recipients.filter(Boolean);
  return [recipients];
}
