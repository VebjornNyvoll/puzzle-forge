import { MODULE_ID } from "./constants.mjs";
import { getInstance } from "./puzzle-instance.mjs";
import { markDeployed } from "./outcome.mjs";
import { emitToUsers, SOCKET_ACTIONS } from "./sockets.mjs";

// Target resolution:
//   "all"                  -> all connected non-GM users
//   "*"                    -> all connected users (incl. GM)
//   Array<userId>          -> specific users
//   "token"                -> owners of currently controlled tokens (excluding GMs unless includeGM)
function resolveTargets(targets) {
  if (Array.isArray(targets)) {
    return targets.filter(id => game.users.get(id));
  }
  if (targets === "*") {
    return game.users.filter(u => u.active).map(u => u.id);
  }
  if (targets === "token") {
    const ids = new Set();
    for (const tok of canvas?.tokens?.controlled ?? []) {
      for (const [uid, level] of Object.entries(tok.actor?.ownership ?? {})) {
        if (uid === "default") continue;
        if (level >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER) ids.add(uid);
      }
    }
    return [...ids];
  }
  // "all" or anything else
  return game.users.filter(u => u.active && !u.isGM).map(u => u.id);
}

export async function deploy(instanceId, { targets = "all", chatCard = true } = {}) {
  const found = await getInstance(instanceId);
  if (!found) throw new Error(`${MODULE_ID}: instance "${instanceId}" not found for deploy`);
  const userIds = resolveTargets(targets);
  if (userIds.length === 0) {
    ui.notifications?.warn(game.i18n.localize("PUZZLE_FORGE.deploy.noTargets"));
    return { participants: [] };
  }
  const updated = await markDeployed(instanceId, userIds);

  // Nudge each target to open the solver (they can also re-open via chat).
  await emitToUsers(SOCKET_ACTIONS.STATE_SYNC, userIds, { instanceId, open: true });

  if (chatCard) await postDeployChatCard(updated, userIds);
  return { participants: userIds, instance: updated };
}

async function postDeployChatCard(instance, userIds) {
  const content = await renderTemplate(`modules/${MODULE_ID}/templates/chat-card-deploy.hbs`, {
    instance,
    moduleId: MODULE_ID
  });
  await ChatMessage.create({
    content,
    whisper: userIds,
    speaker: { alias: game.i18n.localize("PUZZLE_FORGE.moduleTitle") },
    flags: { [MODULE_ID]: { instanceId: instance.id, kind: "deploy" } }
  });
}
