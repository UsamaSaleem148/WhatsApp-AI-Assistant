# WhatsApp AI Assistant (RAG + human handoff + booking)

Built by **Muhammad Usama Saleem**.

A WhatsApp assistant for a small business (demo: *Lumen Studio*, a fictional salon). Customers message the business on WhatsApp. The assistant:

1. Answers questions from the business's own documents (RAG over `knowledge/*.md`), using Google Gemini (free tier) or Claude.
2. Scores its own confidence on every answer. Below 60%, or for complaints and refunds, it **hands the chat to a person** and alerts the owner on WhatsApp.
3. Lets the owner reply to the customer from their own WhatsApp (`reply <number> <text>`) and hand the chat back (`done <number>`).
4. Books appointments with WhatsApp list and button messages (optional: a WhatsApp Flow form).
5. Shows a live dashboard at `/` with every answer, its confidence score, sources and handoffs.

```
Customer's WhatsApp ──► Meta Cloud API ──► POST /webhook (this app)
                                              │
                      ┌───────────────────────┼──────────────────────────┐
                      ▼                       ▼                          ▼
              booking (lists/buttons)   retrieve() top chunks      owner commands
                                              │                    (reply / done)
                                              ▼
                         Gemini or Claude → {answer, confidence, needs_human}
                                              │
                        confidence ≥ 0.6 ─────┴───── < 0.6 or needs_human
                               │                            │
                        reply on WhatsApp        handoff: tell customer + alert owner
```

The answer step sits behind one function, `answer(question, history)` in `src/brain.js`. Set `EXTERNAL_RAG_URL` and it calls any existing RAG API instead of the built-in one. That is the line to use with clients who already have a knowledge base.

---

# Your 4-hour plan

| Time | Block | Done when |
|---|---|---|
| 0:00 to 0:30 | Meta app, test number, first test message | `hello_world` arrives on your phone |
| 0:30 to 1:00 | Run the code locally with the simulator | Simulated chat works in the terminal |
| 1:00 to 1:30 | Tunnel + webhook connected | You text the test number and the bot replies |
| 1:30 to 2:30 | Test every path on a real phone, polish knowledge | Q&A, handoff, owner reply, booking all work |
| 2:30 to 3:00 | Optional: Cloud Run deploy or WhatsApp Flow (skip if behind) | |
| 3:00 to 3:40 | Record the 60-second video + 4 screenshots | Video exported |
| 3:40 to 4:00 | GitHub repo, LinkedIn post, Upwork portfolio | All three live |

Hard rule: if a block runs 20 minutes over, cut the optional block, never the video.

---

## Before you start (5 min)

- Node.js 20 or newer (`node -v`)
- A Meta developer account: https://developers.facebook.com (log in with Facebook)
- **A free Gemini API key**: https://aistudio.google.com/apikey → Create API key. No card needed. The free tier has daily request limits, which is plenty for building and recording a demo. Note: on the free tier Google may use the prompts to improve its products, so only use the fake salon data, never a client's real data.
- Optional, paid: an Anthropic API key (https://console.anthropic.com) if you want Claude instead. Set `AI_PROVIDER=anthropic`. Use this for real client work.
- ngrok (free): https://ngrok.com/download, then `ngrok config add-authtoken <token>`
- **Two WhatsApp numbers** if you can: yours as the *customer* and a second one (family member, second SIM, WhatsApp Business on the same phone) as the *owner* who gets handoff alerts. With one number, the alerts still show on the dashboard.

## Block 1 (0:00 to 0:30): Meta app and test number

1. Go to https://developers.facebook.com/apps → **Create app**.
2. Name it `Lumen WhatsApp Assistant`. Pick the use case **"Connect with customers through WhatsApp"**. Choose or create a business portfolio. **Create app**.
3. In the left menu open **WhatsApp → API Setup**. Meta gives you a free **test phone number**.
4. Copy two values into a notepad:
   - **Phone number ID** (under the From number). Not the phone number itself.
   - **Temporary access token** (click Generate). It expires in about 24 hours, so regenerate it if you get error `190`.
5. In the **To** field, add your own WhatsApp number and verify it with the code WhatsApp sends. Add the owner number too. The test number can only message up to 5 verified numbers.
6. Click **Send message**. The `hello_world` template should arrive on your phone. **Reply "hi" to it**: that opens the 24-hour window that lets the bot send free-form replies to you. Do the same from the owner number.

Policy note to know for client calls: since 15 January 2026, WhatsApp's Business API terms ban *general-purpose* AI chatbots (ChatGPT-style assistants) from the platform. Assistants that serve a business's own customers, like this one, are allowed. Mention this to clients: it shows you know the platform.

## Block 2 (0:30 to 1:00): run it locally

```bash
cd whatsapp-ai-demo
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

Fill `.env`:

```
WHATSAPP_ACCESS_TOKEN=<temporary token>
WHATSAPP_PHONE_NUMBER_ID=<phone number ID>
WHATSAPP_VERIFY_TOKEN=lumen-demo-verify-123
HANDOFF_OWNER_NUMBER=<owner number, digits only, with country code, e.g. 923001234567>
AI_PROVIDER=gemini
GEMINI_API_KEY=<your free key from AI Studio>
```

Test without a phone first. Terminal 1:

```bash
# macOS / Linux
DRY_RUN=1 npm start
# Windows PowerShell
$env:DRY_RUN="1"; npm start
```

Terminal 2:

```bash
npm run simulate -- "hi"
npm run simulate -- "What time do you close on Friday?"
npm run simulate -- "Do you do eyelash extensions?"     # not in the docs -> handoff
npm run simulate -- "btn:book"
npm run simulate -- "list:svc:gel_mani"
```

Terminal 1 prints every message the bot would send. Open http://localhost:3000 to see the dashboard fill up. When the Friday question answers correctly and the eyelash one hands off, set `DRY_RUN=0` (or remove it) and restart.

## Block 3 (1:00 to 1:30): connect the webhook

1. Keep `npm start` running. In another terminal: `ngrok http 3000`. Copy the `https://....ngrok-free.app` URL.
2. Meta dashboard → **WhatsApp → Configuration** → Webhook → **Edit**:
   - Callback URL: `https://<your-ngrok-url>/webhook`
   - Verify token: the same `WHATSAPP_VERIFY_TOKEN` as in `.env`
   - **Verify and save**. The server logs `Webhook verified`.
3. Under **Webhook fields**, click **Manage** and **Subscribe** to `messages`.
4. From your phone, send "hi" to the test number. You should get the welcome buttons.

ngrok's free URL changes every restart. If you restart ngrok, update the callback URL in Meta.

Optional once it works: set `META_APP_SECRET` (App settings → Basic → App secret) to turn on webhook signature checking.

## Block 4 (1:30 to 2:30): test every path on the phone

Run this script on your phone, in this order (it is also your video script):

| Send | Expect |
|---|---|
| `hi` | Welcome with 3 buttons |
| Tap **💰 Prices** | Short price summary |
| `What time do you close on Friday?` | "22:00", answered by AI, high confidence on the dashboard |
| `Is parking free?` | 2 hours free in Marina Plaza basement |
| `What's your cancellation policy?` | 12 hours free, 50% after |
| `Do you do eyelash extensions?` | Handoff message; owner phone gets the alert |
| Owner sends `reply 9715XXXXXXX Yes, lash lifts are AED 150 on weekends` | Customer receives it with 👩‍💼 |
| Owner sends `done 9715XXXXXXX` | Customer is back with the bot |
| `book` → pick service → pick time → **Confirm** | Booking ref; owner gets a booking alert |
| Ask in Urdu or Arabic | Answer comes back in that language |

Tweak while testing:
- Edit the files in `knowledge/` to change what the bot knows. Restart to reload.
- `CONFIDENCE_THRESHOLD` in `.env` controls how easily it hands off.
- Want it for another business? Replace the three markdown files and `BUSINESS_NAME`. That's the whole customization.

## Block 5 (2:30 to 3:00, optional): pick ONE

**A. Deploy to Cloud Run** (a permanent URL, no ngrok):

```bash
gcloud run deploy whatsapp-ai-demo --source . --region europe-west1 \
  --allow-unauthenticated --min-instances 1 --max-instances 1 \
  --set-env-vars "WHATSAPP_ACCESS_TOKEN=...,WHATSAPP_PHONE_NUMBER_ID=...,WHATSAPP_VERIFY_TOKEN=...,HANDOFF_OWNER_NUMBER=...,ANTHROPIC_API_KEY=..."
```

Then put `https://<service-url>/webhook` in Meta's webhook config. `max-instances 1` matters because chat state lives in memory in this demo.

**B. Booking with a WhatsApp Flow** (a native form inside WhatsApp; you have not used Flows yet, so this is your learning rep):
1. WhatsApp Manager → Account tools → **Flows** → Create Flow → template **"Book an appointment"**.
2. Open the Flow JSON and note the first screen's `id`.
3. Set `BOOKING_FLOW_ID=<flow id>` and `BOOKING_FLOW_SCREEN=<screen id>` in `.env`, keep `BOOKING_FLOW_MODE=draft` until it is published, restart.
4. Send `book`: you get a **Book now** button that opens the form. The submitted answers come back as an `nfm_reply` and the bot confirms them.

If the Flow fights you for more than 20 minutes, unset `BOOKING_FLOW_ID`. The list/button booking is already a solid demo.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Webhook verify fails | Verify token in Meta must equal `WHATSAPP_VERIFY_TOKEN`; URL must end in `/webhook`; ngrok must be running |
| Bot gets nothing when you text | Subscribe to the `messages` field; check the ngrok window shows `POST /webhook`; make sure you texted the *test* number |
| Error `131030` | The recipient isn't in the test number's verified list. Add it in API Setup |
| Error `190` | Access token expired. Generate a new one and restart |
| Error `131047` | Over 24 hours since that number messaged you. Text the test number again |
| Owner gets no alerts | Owner must text the test number once (opens the 24-hour window) and be a verified recipient. Number format: digits only, with country code |
| `answer provider failed` in the logs | Check `GEMINI_API_KEY` (or `ANTHROPIC_API_KEY` if `AI_PROVIDER=anthropic`) |
| Gemini error 404 / model not found | Set `GEMINI_MODEL` to a model AI Studio lists as free for you, e.g. `gemini-3.6-flash` or `gemini-3.5-flash-lite` |
| Gemini error 429 | Free-tier rate limit. Wait a minute, or switch `GEMINI_MODEL` to a flash-lite model |

## Files

```
src/server.js     webhook (verify + receive), routing, handoff, owner commands
src/brain.js      answer(question, history): built-in RAG with Gemini or Claude, or EXTERNAL_RAG_URL
src/knowledge.js  loads knowledge/*.md, splits by heading, keyword retrieval
src/booking.js    list/button booking, optional WhatsApp Flow
src/whatsapp.js   Cloud API calls: text, buttons, lists, flow, read + typing indicator
src/dashboard.js  live dashboard at /
scripts/simulate.js  send fake webhook events locally
knowledge/        the business documents (edit these)
```

Production upgrades to mention to clients (don't build them today): Postgres/Redis for chat state, embeddings + pgvector for large document sets, a proper inbox for agents (Chatwoot or a custom panel), message templates for reminders 24h before appointments, calendar integration (Google Calendar or the client's booking system), analytics on handoff rate.

---

# After the build: copy to post

## LinkedIn post (paste and edit)

> I built a WhatsApp AI assistant for a salon in 4 hours. Here's what it does 👇
>
> Small businesses lose bookings on WhatsApp every day. Messages come in at 11 PM, nobody answers, the customer books somewhere else.
>
> So I built an assistant that:
>
> ✅ Answers from the business's own documents (prices, hours, policies), not from the internet
> ✅ Scores its own confidence on every answer
> ✅ When it isn't sure, it doesn't guess. It hands the chat to a real person and pings the owner on WhatsApp
> ✅ The owner replies from their own phone, then hands the chat back to the bot
> ✅ Books appointments inside WhatsApp in 3 taps
>
> The part most AI chatbots get wrong is the handoff. A wrong answer about a price or a refund costs more than a slow answer. So the rule is simple: confident → answer, not confident → human.
>
> Stack: WhatsApp Cloud API, Node.js, an LLM (Gemini or Claude, switchable with one setting), a small RAG layer over the business's docs. Swap the docs and it works for a clinic, a gym, a real estate agency or a restaurant.
>
> 60-second demo below. If your business (or your clients') runs on WhatsApp and you want this set up, DM me "WhatsApp".
>
> Muhammad Usama Saleem
>
> #WhatsAppAPI #AI #RAG #SmallBusiness #Automation

Post it with the video uploaded natively (not a YouTube link). Put the GitHub link in the first comment, not in the post.

## 60-second video shot list

Record with OBS or the Windows Game Bar (Win+G). Phone screen: use scrcpy (Android) or a screen recording from the phone, placed next to the dashboard. Show the phone at a readable size. No music needed; subtitles help (CapCut auto-captions).

| Time | On screen | You say (voice-over) |
|---|---|---|
| 0:00 to 0:05 | Phone: a WhatsApp chat with "Lumen Studio" | "This salon's WhatsApp answers itself. Watch." |
| 0:05 to 0:15 | Type "What time do you close on Friday?" → typing bubble → answer. Cut to dashboard: 92% confidence + source | "It answers from the salon's own documents, and scores its confidence on every reply." |
| 0:15 to 0:22 | "Is parking free?" → answer | "Prices, hours, parking, policies, in any language." |
| 0:22 to 0:35 | "Do you do eyelash extensions?" → handoff message. Cut to owner phone: alert arrives. Owner types `reply ...` → customer gets the answer | "When it isn't sure, it doesn't guess. It hands the chat to a person and pings the owner, who replies from their own phone." |
| 0:35 to 0:50 | Type "book" → service list → time list → Confirm → booking ref. Owner phone: booking alert | "And it books appointments in three taps, right inside WhatsApp." |
| 0:50 to 0:60 | Dashboard full screen, then your face or a title card: "Muhammad Usama Saleem · AI + WhatsApp automation" | "Built in 4 hours on the official WhatsApp Cloud API. Want this for your business? Message me." |

Also grab 4 screenshots for Upwork and LinkedIn Featured: the Q&A chat, the handoff alert, the booking confirmation, the dashboard.

## Upwork portfolio entry

- **Title:** WhatsApp AI Assistant with RAG, Human Handoff and Booking
- **Role:** Full-stack and AI developer (solo build)
- **Skills:** WhatsApp Cloud API, Node.js, Gemini API, Claude API, RAG, Webhooks, Chatbot Development
- **Description:**
  > A WhatsApp assistant for a service business. Customers ask questions in WhatsApp and get instant answers drawn from the business's own documents (prices, hours, policies). Every answer gets a confidence score. Low-confidence questions, complaints and refund requests go to a human, and the owner gets a WhatsApp alert and can reply from their own phone. Customers can book appointments in three taps with WhatsApp interactive messages. A live dashboard shows each conversation, answer, confidence and source.
  >
  > Built on the official WhatsApp Cloud API (webhook verification, signature checks, interactive lists and buttons, typing indicators) with a pluggable answer layer: Gemini or Claude with one setting, or a client's existing knowledge base API.
- **Media:** the 60-second video + the 4 screenshots.
