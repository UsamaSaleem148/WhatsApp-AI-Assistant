// In-memory state. Fine for a demo; swap for Redis/Postgres in production.
const conversations = new Map(); // waId -> { name, mode, history, booking, lastSeen }
const events = []; // recent events for the dashboard
const seenMessageIds = new Set();

export function getConversation(waId, name) {
  if (!conversations.has(waId)) {
    conversations.set(waId, { waId, name: name || waId, mode: "bot", history: [], booking: null });
  }
  const c = conversations.get(waId);
  if (name) c.name = name;
  c.lastSeen = new Date().toISOString();
  return c;
}

export function remember(conv, role, text) {
  conv.history.push({ role, content: text });
  if (conv.history.length > 10) conv.history.splice(0, conv.history.length - 10);
}

// WhatsApp can deliver the same webhook more than once; process each message id once.
export function isDuplicate(messageId) {
  if (seenMessageIds.has(messageId)) return true;
  seenMessageIds.add(messageId);
  if (seenMessageIds.size > 5000) seenMessageIds.clear();
  return false;
}

export function logEvent(e) {
  events.unshift({ at: new Date().toISOString(), ...e });
  if (events.length > 200) events.pop();
}

export const allConversations = () => [...conversations.values()];
export const recentEvents = () => events;
