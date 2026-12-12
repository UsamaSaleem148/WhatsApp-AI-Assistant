// The "answer provider". One interface: answer(question, history) -> { answer, confidence, needsHuman, sources }.
// Default: built-in RAG (retrieve + Claude). Set EXTERNAL_RAG_URL to plug in any existing RAG service.
import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config.js";
import { GoogleGenAI } from "@google/genai";
import { retrieve } from "./knowledge.js";

// Clients are created lazily so you only need the key of the provider you use.
let anthropic, gemini;
const getAnthropic = () => (anthropic ??= new Anthropic()); // reads ANTHROPIC_API_KEY
const getGemini = () =>
  (gemini ??= new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    ...(process.env.GEMINI_BASE_URL ? { httpOptions: { baseUrl: process.env.GEMINI_BASE_URL } } : {}),
  }));

const ANSWER_SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string", description: "Reply to send on WhatsApp. Short, friendly, plain text." },
    confidence: { type: "number", description: "0 to 1: how fully the context supports the answer." },
    needs_human: { type: "boolean", description: "True if a staff member should take over." },
    intent: { type: "string", enum: ["question", "booking", "complaint", "human_request", "smalltalk", "other"] },
    sources: { type: "array", items: { type: "string" }, description: "Context chunk ids used." },
  },
  required: ["answer", "confidence", "needs_human", "intent", "sources"],
  additionalProperties: false,
};

const systemPrompt = () => `You are the WhatsApp assistant for ${config.businessName}.
Answer customer messages using ONLY the business context provided in each message.

Rules:
- Keep replies under 80 words, warm and direct, WhatsApp style. Plain text, no markdown headings. Use *bold* sparingly.
- If the context does not contain the answer, do not guess. Say you will check with the team, set confidence below 0.4 and needs_human true.
- Set needs_human true for complaints, refunds disputes, medical or allergy reactions, bridal consultations, or when the customer asks for a person.
- intent "booking" when the customer wants to book, reschedule or check availability. In that case tell them to type *book* or tap the Book button.
- Never invent prices, times, discounts or policies.
- Reply in the customer's language.`;

// Merge consecutive same-role turns and make sure the conversation starts with the user.
function toAlternating(msgs) {
  const out = [];
  for (const m of msgs) {
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += "\n\n" + m.content;
    else out.push({ ...m });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

function buildMessages(question, history) {
  const ctx = retrieve(question);
  const context = ctx.map((c) => `<chunk id="${c.id}">\n${c.text}\n</chunk>`).join("\n");
  return toAlternating([
    ...history.slice(-6),
    {
      role: "user",
      content: `<business_context>\n${context}\n</business_context>\n\nCustomer message: ${question}`,
    },
  ]);
}

const normalize = (out) => ({
  answer: out.answer,
  confidence: Number(out.confidence) || 0,
  needsHuman: Boolean(out.needs_human),
  intent: out.intent,
  sources: out.sources || [],
});

// Free option: Google Gemini API free tier (key from aistudio.google.com).
async function answerWithGemini(question, history) {
  const messages = buildMessages(question, history);
  const response = await getGemini().models.generateContent({
    model: config.geminiModel,
    contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    config: {
      systemInstruction: systemPrompt(),
      responseMimeType: "application/json",
      responseJsonSchema: ANSWER_SCHEMA,
    },
  });
  return normalize(JSON.parse(response.text || "{}"));
}

async function answerWithClaude(question, history) {
  const messages = buildMessages(question, history);

  const response = await getAnthropic().beta.messages.create({
    model: config.model,
    max_tokens: 2000,
    system: systemPrompt(),
    messages,
    output_config: { effort: config.effort, format: { type: "json_schema", schema: ANSWER_SCHEMA } },
    // If the main model declines, the API retries on a fallback model inside the same call.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  });

  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
    return { answer: "", confidence: 0, needsHuman: true, intent: "other", sources: [] };
  }
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return normalize(JSON.parse(text));
}

// Generic adapter for an existing RAG API. Expected response: { answer, confidence?, sources? }
async function answerWithExternal(question, history) {
  const res = await fetch(config.externalRagUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(config.externalRagKey ? { Authorization: `Bearer ${config.externalRagKey}` } : {}),
    },
    body: JSON.stringify({ question, history }),
  });
  if (!res.ok) throw new Error(`External RAG ${res.status}`);
  const d = await res.json();
  const confidence = typeof d.confidence === "number" ? d.confidence : 0.7;
  return { answer: d.answer, confidence, needsHuman: confidence < config.confidenceThreshold, intent: "question", sources: d.sources || [] };
}

export async function answer(question, history = []) {
  const fn = config.externalRagUrl
    ? answerWithExternal
    : config.provider === "gemini" ? answerWithGemini : answerWithClaude;
  try {
    return await fn(question, history);
  } catch (err) {
    console.error("answer provider failed:", err);
    return { answer: "", confidence: 0, needsHuman: true, intent: "other", sources: [], error: String(err.message || err) };
  }
}
