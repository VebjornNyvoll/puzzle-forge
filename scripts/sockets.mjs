import { MODULE_ID, SOCKET_ACTIONS } from "./constants.mjs";

// Socket layer with socketlib as a soft dependency. If socketlib is active we
// use it (reliable per-user execution). Otherwise we fall back to game.socket,
// which broadcasts to all clients and filters by recipient userId client-side.

let _socketlibSocket = null;
const _handlers = new Map();

export function registerSocketHandler(action, handler) {
  _handlers.set(action, handler);
  if (_socketlibSocket && !_socketlibSocket._pfRegistered?.has(action)) {
    _socketlibSocket.register(action, handler);
    _socketlibSocket._pfRegistered ??= new Set();
    _socketlibSocket._pfRegistered.add(action);
  }
}

function tryUseSocketlib() {
  if (!globalThis.socketlib) return false;
  _socketlibSocket = globalThis.socketlib.registerModule(MODULE_ID);
  _socketlibSocket._pfRegistered = new Set();
  for (const [action, handler] of _handlers.entries()) {
    _socketlibSocket.register(action, handler);
    _socketlibSocket._pfRegistered.add(action);
  }
  return true;
}

export function initSockets() {
  // socketlib fires "socketlib.ready" before our init. Accept both paths.
  if (!tryUseSocketlib()) {
    Hooks.once("socketlib.ready", () => tryUseSocketlib());
  }
  // Fallback raw socket listener — always registered. Harmless if socketlib
  // is also active because we dispatch via _handlers either way.
  game.socket.on(`module.${MODULE_ID}`, onRawMessage);
}

function onRawMessage(payload) {
  if (!payload || !payload.action) return;
  const { action, recipients, senderId, args = [] } = payload;
  if (recipients && Array.isArray(recipients) && !recipients.includes(game.user.id)) return;
  if (senderId === game.user.id) return;
  const handler = _handlers.get(action);
  if (!handler) return;
  try {
    handler(...args);
  } catch (e) {
    console.error(`${MODULE_ID} | socket handler "${action}" threw`, e);
  }
}

export async function emitToUsers(action, userIds, ...args) {
  if (!Array.isArray(userIds) || userIds.length === 0) return;
  if (_socketlibSocket) {
    for (const uid of userIds) {
      if (uid === game.user.id) {
        const h = _handlers.get(action);
        if (h) h(...args);
        continue;
      }
      await _socketlibSocket.executeAsUser(action, uid, ...args);
    }
    return;
  }
  game.socket.emit(`module.${MODULE_ID}`, {
    action,
    recipients: userIds,
    senderId: game.user.id,
    args
  });
  if (userIds.includes(game.user.id)) {
    const h = _handlers.get(action);
    if (h) h(...args);
  }
}

export async function emitToGMs(action, ...args) {
  const gmIds = game.users.filter(u => u.isGM && u.active).map(u => u.id);
  return emitToUsers(action, gmIds, ...args);
}

export async function emitToEveryone(action, ...args) {
  const ids = game.users.filter(u => u.active).map(u => u.id);
  return emitToUsers(action, ids, ...args);
}

export { SOCKET_ACTIONS };
