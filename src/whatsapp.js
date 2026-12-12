// Thin client for the WhatsApp Cloud API (Graph API /messages endpoint).
import { config } from "./config.js";
import { logEvent } from "./store.js";

async function callGraph(payload) {
  if (config.dryRun) {
    logEvent({ dir: "out", to: payload.to, payload });
    console.log("[DRY_RUN] ->", JSON.stringify(payload));
    return { dryRun: true };
  }
  const url = `https://graph.facebook.com/${config.graphVersion}/${config.phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("WhatsApp API error", res.status, JSON.stringify(data));
    throw new Error(data?.error?.message || `WhatsApp API ${res.status}`);
  }
  if (payload.to) logEvent({ dir: "out", to: payload.to, payload });
  return data;
}

const base = (to) => ({ messaging_product: "whatsapp", recipient_type: "individual", to });

export const sendText = (to, body) =>
  callGraph({ ...base(to), type: "text", text: { preview_url: false, body: body.slice(0, 4096) } });

// Up to 3 quick-reply buttons. buttons: [{ id, title (max 20 chars) }]
export const sendButtons = (to, body, buttons, footer) =>
  callGraph({
    ...base(to),
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body.slice(0, 1024) },
      ...(footer ? { footer: { text: footer.slice(0, 60) } } : {}),
      action: {
        buttons: buttons.slice(0, 3).map((b) => ({
          type: "reply",
          reply: { id: b.id, title: b.title.slice(0, 20) },
        })),
      },
    },
  });

// List message. rows: [{ id, title (max 24), description (max 72) }], max 10 rows
export const sendList = (to, body, buttonLabel, sectionTitle, rows) =>
  callGraph({
    ...base(to),
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: body.slice(0, 1024) },
      action: {
        button: buttonLabel.slice(0, 20),
        sections: [
          {
            title: sectionTitle.slice(0, 24),
            rows: rows.slice(0, 10).map((r) => ({
              id: r.id,
              title: r.title.slice(0, 24),
              ...(r.description ? { description: r.description.slice(0, 72) } : {}),
            })),
          },
        ],
      },
    },
  });

// Opens a WhatsApp Flow (optional, needs BOOKING_FLOW_ID).
export const sendFlow = (to, body, cta, screen) =>
  callGraph({
    ...base(to),
    type: "interactive",
    interactive: {
      type: "flow",
      body: { text: body },
      action: {
        name: "flow",
        parameters: {
          flow_message_version: "3",
          flow_id: config.flowId,
          flow_cta: cta,
          flow_token: `booking-${Date.now()}`,
          mode: config.flowMode,
          flow_action: "navigate",
          ...(screen ? { flow_action_payload: { screen } } : {}),
        },
      },
    },
  });

// Blue ticks + "typing..." bubble while the AI thinks (lasts up to 25s or until we reply).
export const markReadAndType = (messageId) =>
  callGraph({
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
    typing_indicator: { type: "text" },
  }).catch((e) => console.warn("typing indicator failed:", e.message));
