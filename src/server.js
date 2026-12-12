import express from "express";
import crypto from "node:crypto";
import { config } from "./config.js";
import { loadKnowledge } from "./knowledge.js";
import { answer } from "./brain.js";
import { sendText, sendButtons, markReadAndType } from "./whatsapp.js";
import { startBooking, handleBookingReply, handleFlowReply } from "./booking.js";
import { getConversation, remember, isDuplicate, logEvent, allConversations, recentEvents } from "./store.js";
import { dashboardHtml } from "./dashboard.js";

const app = express();
// Keep the raw body so we can check Meta's X-Hub-Signature-256 header.
app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf; } }));

// ---- 1. Webhook verification (Meta calls this once when you save the callback URL) ----
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && token === config.verifyToken) {
    console.log("Webhook verified");
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

function validSignature(req) {
  if (!config.appSecret) return true; // skip when no app secret configured (local testing)
  const sig = req.get("x-hub-signature-256") || "";
  const expected = "sha256=" + crypto.createHmac("sha256", config.appSecret).update(req.rawBody || "").digest("hex");
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

// ---- 2. Incoming messages ----
app.post("/webhook", (req, res) => {
  if (!validSignature(req)) return res.sendStatus(401);
  res.sendStatus(200); // acknowledge fast; Meta retries if we are slow
  for (const entry of req.body?.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      const contacts = value.contacts || [];
      for (const msg of value.messages || []) {
        if (isDuplicate(msg.id)) continue;
        const name = contacts.find((c) => c.wa_id === msg.from)?.profile?.name;
        handleMessage(msg, name).catch((e) => console.error("handleMessage failed:", e));
      }
    }
  }
});

const notifyOwner = async (text) => {
  logEvent({ dir: "owner", text });
  if (config.ownerNumber) await sendText(config.ownerNumber, text).catch((e) => console.warn("owner notify failed:", e.message));
};

const WELCOME_BUTTONS = [
  { id: "book", title: "📅 Book" },
  { id: "prices", title: "💰 Prices" },
  { id: "human", title: "🙋 Talk to a person" },
];

async function sendWelcome(conv) {
  await sendButtons(
    conv.waId,
    `Hi ${conv.name.split(" ")[0]}! 👋 I'm the ${config.businessName} assistant. Ask me anything about our services, prices, hours or policies, or tap below.`,
    WELCOME_BUTTONS,
    "AI assistant · a person can take over any time"
  );
}

async function handOff(conv, question, reason) {
  conv.mode = "human";
  await sendText(
    conv.waId,
    "I want to get this exactly right, so I've passed your message to our team. A team member will reply here shortly. 🙏\n\n(Type *menu* to go back to the assistant.)"
  );
  await notifyOwner(
    `🙋 Handoff needed (${reason})\nCustomer: ${conv.name} (+${conv.waId})\nMessage: "${question}"\n\nReply with:\nreply ${conv.waId} <your message>\ndone ${conv.waId}  (gives the chat back to the bot)`
  );
}

// The owner can answer customers from their own WhatsApp: "reply <number> <text>" / "done <number>"
async function handleOwnerCommand(text) {
  const m = text.match(/^(reply|done)\s+\+?(\d+)\s*([\s\S]*)$/i);
  if (!m) return false;
  const [, cmd, waId, body] = m;
  const conv = getConversation(waId);
  if (cmd.toLowerCase() === "reply" && body.trim()) {
    conv.mode = "human";
    await sendText(waId, `👩‍💼 ${body.trim()}`);
    remember(conv, "assistant", body.trim());
  } else {
    conv.mode = "bot";
    await sendText(waId, "Thanks for your patience! You're back with the assistant. Ask me anything, or type *book* to book. 😊");
  }
  await sendText(config.ownerNumber, `✔ Sent to +${waId}`);
  return true;
}

async function handleMessage(msg, name) {
  const conv = getConversation(msg.from, name);
  const text = msg.type === "text" ? msg.text.body.trim() : "";
  const interactive = msg.type === "interactive" ? msg.interactive : null;
  const replyId = interactive?.button_reply?.id || interactive?.list_reply?.id || "";
  const shown = text || interactive?.button_reply?.title || interactive?.list_reply?.title || `[${msg.type}]`;
  logEvent({ dir: "in", from: msg.from, name: conv.name, text: shown });

  // Owner commands
  if (config.ownerNumber && msg.from === config.ownerNumber && text && (await handleOwnerCommand(text))) return;

  // Flow form submitted
  if (interactive?.type === "nfm_reply") return handleFlowReply(conv, interactive.nfm_reply, notifyOwner);

  // Back to the bot from human mode
  if (/^(menu|start|bot)$/i.test(text)) {
    conv.mode = "bot";
    return sendWelcome(conv);
  }
  // While a person is handling the chat, the bot stays quiet.
  if (conv.mode === "human") {
    await notifyOwner(`💬 ${conv.name} (+${conv.waId}): ${shown}`);
    return;
  }

  if (replyId === "book" || /^(book|booking|appointment)$/i.test(text)) return startBooking(conv);
  if (replyId === "human" || /^(human|agent|person|staff)$/i.test(text)) return handOff(conv, shown, "customer asked for a person");
  if (replyId && (await handleBookingReply(conv, replyId, notifyOwner))) return;

  if (/^(hi|hello|hey|salam|assalam.*|hola)[!. ]*$/i.test(text)) return sendWelcome(conv);

  const question = replyId === "prices" ? "What are your prices?" : text;
  if (!question) {
    return sendText(conv.waId, "I can read text messages for now. Please type your question, or tap *Book* to book. 🙂");
  }

  // AI answer
  await markReadAndType(msg.id);
  const started = Date.now();
  const result = await answer(question, conv.history);
  logEvent({
    dir: "ai",
    from: msg.from,
    question,
    answer: result.answer,
    confidence: result.confidence,
    needsHuman: result.needsHuman,
    intent: result.intent,
    sources: result.sources,
    ms: Date.now() - started,
    error: result.error,
  });

  const lowConfidence = result.confidence < config.confidenceThreshold;
  if (result.needsHuman || lowConfidence) {
    remember(conv, "user", question);
    return handOff(conv, question, lowConfidence ? `AI confidence ${Math.round(result.confidence * 100)}%` : `intent: ${result.intent}`);
  }

  remember(conv, "user", question);
  remember(conv, "assistant", result.answer);
  if (result.intent === "booking") {
    return sendButtons(conv.waId, result.answer, [{ id: "book", title: "📅 Book now" }, { id: "human", title: "🙋 Talk to a person" }]);
  }
  return sendText(conv.waId, result.answer);
}

// ---- 3. Live dashboard (great for the demo video) ----
app.get("/", (_req, res) => res.type("html").send(dashboardHtml(config.businessName)));
app.get("/api/events", (_req, res) => res.json({ events: recentEvents(), conversations: allConversations() }));
app.get("/health", (_req, res) => res.json({ ok: true }));

loadKnowledge();
app.listen(config.port, () => {
  console.log(`WhatsApp AI assistant on http://localhost:${config.port}`);
  console.log(`Webhook: /webhook · AI: ${config.externalRagUrl ? "external RAG" : config.provider === "gemini" ? config.geminiModel : config.model} · Dry run: ${config.dryRun}`);
});
