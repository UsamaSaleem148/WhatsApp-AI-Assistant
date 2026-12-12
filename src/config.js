import "dotenv/config";

const num = (v, d) => (v === undefined || v === "" ? d : Number(v));

export const config = {
  port: num(process.env.PORT, 3000),
  // Meta / WhatsApp
  verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || "change-me",
  accessToken: process.env.WHATSAPP_ACCESS_TOKEN || "",
  phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || "",
  appSecret: process.env.META_APP_SECRET || "", // optional: enables signature check
  graphVersion: process.env.GRAPH_API_VERSION || "v23.0",
  // Business
  businessName: process.env.BUSINESS_NAME || "Lumen Studio",
  ownerNumber: process.env.HANDOFF_OWNER_NUMBER || "", // gets handoff alerts (must be a verified test recipient)
  flowId: process.env.BOOKING_FLOW_ID || "", // optional WhatsApp Flow id
  flowMode: process.env.BOOKING_FLOW_MODE || "draft", // "draft" until the Flow is published
  flowScreen: process.env.BOOKING_FLOW_SCREEN || "", // first screen id of your Flow
  // AI: "gemini" (free tier) or "anthropic". Defaults to gemini when GEMINI_API_KEY is set.
  provider: process.env.AI_PROVIDER || (process.env.GEMINI_API_KEY && !process.env.ANTHROPIC_API_KEY ? "gemini" : "anthropic"),
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.8-flash",
  model: process.env.AI_MODEL || "claude-opus-5-5",
  effort: process.env.AI_EFFORT || "low",
  confidenceThreshold: num(process.env.CONFIDENCE_THRESHOLD, 0.6),
  // Optional: send questions to an external RAG service instead of the built-in one
  externalRagUrl: process.env.EXTERNAL_RAG_URL || "",
  externalRagKey: process.env.EXTERNAL_RAG_API_KEY || "",
  // DRY_RUN=1 logs outgoing WhatsApp calls instead of sending (local testing)
  dryRun: process.env.DRY_RUN === "1",
};
