// Sends fake WhatsApp webhook payloads to your local server, so you can test without a phone.
// Usage: DRY_RUN=1 npm start   (in one terminal)
//        npm run simulate -- "What time do you close on Friday?"
const url = process.env.WEBHOOK_URL || "http://localhost:3000/webhook";
const from = process.env.FROM || "971500000001";
const arg = process.argv.slice(2).join(" ") || "hi";

// "btn:<id>" or "list:<id>" simulate taps on interactive messages
let message;
if (arg.startsWith("btn:") || arg.startsWith("list:")) {
  const [kind, id] = [arg.split(":")[0], arg.slice(arg.indexOf(":") + 1)];
  const key = kind === "btn" ? "button_reply" : "list_reply";
  message = { type: "interactive", interactive: { type: key, [key]: { id, title: id } } };
} else {
  message = { type: "text", text: { body: arg } };
}

const payload = {
  object: "whatsapp_business_account",
  entry: [{
    id: "WABA_ID",
    changes: [{
      field: "messages",
      value: {
        messaging_product: "whatsapp",
        metadata: { display_phone_number: "15550000000", phone_number_id: "PHONE_NUMBER_ID" },
        contacts: [{ profile: { name: process.env.NAME || "Sara Test" }, wa_id: from }],
        messages: [{ from, id: "wamid.SIM" + Date.now() + Math.random(), timestamp: String(Math.floor(Date.now() / 1000)), ...message }],
      },
    }],
  }],
};

const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
console.log(`POST ${url} -> ${res.status} (watch the server terminal for the reply)`);
