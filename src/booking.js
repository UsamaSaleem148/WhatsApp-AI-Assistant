// Booking flow built from interactive list + button messages (works on the free test number, no Flow setup).
// If BOOKING_FLOW_ID is set, a WhatsApp Flow form is sent instead.
import { config } from "./config.js";
import { sendList, sendButtons, sendText, sendFlow } from "./whatsapp.js";

export const SERVICES = [
  { id: "svc:cut_w", title: "Women's cut & blow-dry", description: "AED 180 · 60 min" },
  { id: "svc:cut_m", title: "Men's haircut", description: "AED 90 · 30 min" },
  { id: "svc:blowdry", title: "Blow-dry", description: "AED 120 · 45 min" },
  { id: "svc:gel_mani", title: "Gel manicure", description: "AED 140 · 60 min" },
  { id: "svc:pedicure", title: "Classic pedicure", description: "AED 110 · 50 min" },
  { id: "svc:facial", title: "Express facial", description: "AED 220 · 40 min" },
];

function nextSlots() {
  const slots = [];
  const day = new Date();
  for (let d = 1; d <= 3; d++) {
    const date = new Date(day.getTime() + d * 86400000);
    const label = date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    const iso = date.toISOString().slice(0, 10);
    for (const time of ["11:00", "16:30"]) {
      slots.push({ id: `slot:${iso}T${time}`, title: `${label}, ${time}`, description: "Available" });
    }
  }
  return slots;
}

export async function startBooking(conv) {
  conv.booking = { step: "service" };
  if (config.flowId) {
    return sendFlow(conv.waId, "Book your appointment in a few taps.", "Book now", config.flowScreen);
  }
  return sendList(conv.waId, "Great, let's get you booked. Which service would you like?", "Choose service", "Popular services", SERVICES);
}

// Returns true if the interactive reply belonged to the booking flow.
export async function handleBookingReply(conv, replyId, ownerNotify) {
  if (replyId.startsWith("svc:")) {
    const svc = SERVICES.find((s) => s.id === replyId);
    conv.booking = { step: "slot", service: svc };
    await sendList(conv.waId, `*${svc.title}* (${svc.description}). Pick a time that suits you:`, "Pick a time", "Next 3 days", nextSlots());
    return true;
  }
  if (replyId.startsWith("slot:")) {
    const slot = nextSlots().find((s) => s.id === replyId);
    conv.booking = { ...conv.booking, step: "confirm", slot };
    await sendButtons(
      conv.waId,
      `Please confirm:\n\n💇 ${conv.booking.service?.title}\n🗓 ${slot?.title || replyId.slice(5)}\n📍 Lumen Studio, Marina Plaza`,
      [
        { id: "booking:confirm", title: "Confirm" },
        { id: "booking:change", title: "Change time" },
      ]
    );
    return true;
  }
  if (replyId === "booking:change") {
    conv.booking = { ...conv.booking, step: "slot" };
    await sendList(conv.waId, "No problem. Pick another time:", "Pick a time", "Next 3 days", nextSlots());
    return true;
  }
  if (replyId === "booking:confirm" && conv.booking?.slot) {
    const { service, slot } = conv.booking;
    const ref = "LS" + Math.floor(1000 + Math.random() * 9000);
    await sendText(
      conv.waId,
      `✅ You're booked! Ref *${ref}*\n${service.title}, ${slot.title}.\n\nFree cancellation up to 12 hours before. Reply here any time if you need to change it.`
    );
    await ownerNotify(`📅 New booking ${ref}\n${conv.name} (+${conv.waId})\n${service.title}, ${slot.title}`);
    conv.booking = null;
    return true;
  }
  return false;
}

// WhatsApp Flow completion arrives as interactive.nfm_reply with a JSON string.
export async function handleFlowReply(conv, nfm, ownerNotify) {
  let data = {};
  try { data = JSON.parse(nfm.response_json || "{}"); } catch {}
  const summary = Object.entries(data).filter(([k]) => k !== "flow_token").map(([k, v]) => `${k}: ${v}`).join("\n");
  await sendText(conv.waId, `✅ Booking request received:\n${summary}\n\nWe'll confirm shortly.`);
  await ownerNotify(`📅 New Flow booking from ${conv.name} (+${conv.waId})\n${summary}`);
}
