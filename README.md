# DemenCare

**A physical, conversational memory and daily-support companion for people living with early-stage dementia, and the family who care for them.**

Built for the **Physical AI Hackathon Malaysia 2026** (Agora × Espressif). Track: **Social Impact**.

DemenCare runs on an **ESP-Mosaico** next to "Mak" (our fictional user, Siti Aminah). It speaks gentle reminders, answers questions **only from caregiver-approved records**, recognises printed **photo memory cards**, and connects her to her daughter with one "yes". Voice and calls run on **Agora Conversational AI** and **Agora RTC**.

> Hackathon prototype. All people and data are fictional. Not a medical device: it never gives medical advice, never changes doses and never treats a reminder response as proof that medicine was taken.

---

## What it does

| Capability | How it works |
| --- | --- |
| **Spoken reminders** | A server-side reminder engine fires medication, meal and routine reminders. The Agora agent speaks them (speak API) and the Mosaico shows a card with **Done / Later / Help**. "Later" re-prompts once; no reply is recorded as *no response* (never "missed"). |
| **Grounded personal memory** | "When is Aisyah coming?" → the agent calls the `get_personal_fact` MCP tool → answers with who updated it and when. Missing, stale or conflicting records → "I'm not sure. Shall I call Aisyah?" |
| **Photo memory cards** | A printed card (photo + name + small QR) held to the Mosaico camera → "This is Aisyah, your daughter. She is visiting today at 4:00 PM." QR, not face recognition. |
| **Caregiver call** | After Mak agrees, the agent calls `request_caregiver_call`; the caregiver's phone rings in the portal, joins the same Agora RTC channel, and the agent steps out during the call. Status shown is the real call state. |
| **Repeated questions** | Answered as patiently every time; the portal shows "asked 3 times today" as information for the caregiver, not a diagnosis. |
| **Text fallback** | Every agent reply is also shown as text on the device; if audio fails, Mak can still read it (`DEMENCARE_TEXT_ONLY=1` forces text only). |

## Architecture

![DemenCare architecture](docs/DemenCare_Architecture_v2.png)

```
ESP-Mosaico (DemenCare IDEA)  ──Wi-Fi HTTPS──▶  DemenCare backend (Next.js API)  ◀──MCP tools──  Agora ConvoAI agent
  screen · touch · QR camera      poll / events      store · reminder engine · MCP        speak API ──▶  (ASR → LLM → TTS)
                                                            ▲                                   │
Caregiver portal (/caregiver, phone) ── API + Agora RTC ────┘        Mak's companion (/voice) ◀─┘ Agora RTC + RTM
```

| Part | Where |
| --- | --- |
| Website (partner design) | `app/page.tsx`, `app/demencare.module.css`, `public/` |
| Mak's companion (voice station + device mirror) | `/voice` → `components/LandingPage.tsx`, `components/ConversationComponent.tsx`, `components/demencare/DeviceView.tsx` |
| Live caregiver portal | `/caregiver` → `app/caregiver/page.tsx` |
| Offline caregiver workspace & patient simulator (partner design, localStorage) | `/caregiver.html`, `public/demencare-app/` |
| Voice agent (prompt, VAD, STT/LLM/TTS, MCP, speak/stop) | `lib/demencare/agent.ts`, started by `app/api/invite-agent` |
| MCP tool server | `app/api/mcp` → `lib/demencare/mcp.ts` |
| Reminders, cards, calls, device events | `lib/demencare/engine.ts` |
| Demo data (in memory) | `lib/demencare/store.ts` |
| Device API | `app/api/demencare/device/{poll,events,voice,text}` |
| ESP-Mosaico app (IDEA, ESP-IDF, ESP32-S31) | `device/mosaico-idea/`, protocol `device/IDEA_BRIEF.md` |
| Diagnostics | `/api/demencare/state`, `/api/demencare/agent-info`, `/api/demencare/selftest` |

### How Agora is used (and why it is central)

- **Agora Conversational AI Engine** runs Mak's whole conversation (Deepgram STT → GPT-4o-mini → MiniMax TTS). It decides when to look things up and calls our backend through **MCP tools**: `get_personal_fact`, `get_today_schedule`, `record_reminder_response`, `request_caregiver_call`, `get_call_status`.
- The **speak API** lets the backend make the agent talk first: reminders, memory-card introductions and call status.
- **Agora RTC** carries Mak's voice to the agent and connects the caregiver's phone into the same channel for a person-to-person call. **RTM** carries transcripts and agent state to the companion screen.

### The ESP-Mosaico

The DemenCare IDEA keeps the official Mosaico firmware (installed through Vibe Mode). Over Wi-Fi it polls `GET /api/demencare/device/poll` and redraws its 480×480 screen (home, reminder, answer, memory card, call), posts touches (`done`, `later`, `help`, `talk`) and QR memory-card scans to `POST /api/demencare/device/events`, and can start an on-device voice session with `POST /api/demencare/device/voice` (Agora RTSA, in progress). Wi-Fi credentials come from the device's saved settings. Camera frames are decoded on the device and never stored or uploaded.

**Status:** screens, touch and QR scanning are verified on the physical device. Voice currently uses the laptop/tablet next to the Mosaico (`/voice`); native on-device mic/speaker via RTSA is in progress.

## Run it

Requirements: Node.js 22+, pnpm (or npm), an Agora project with Conversational AI enabled, the [Agora CLI](https://github.com/AgoraIO-Community/cli).

```bash
pnpm install
agora login && agora project use <project> && agora project env write .env.local
cloudflared tunnel --url http://localhost:3000        # public HTTPS URL for MCP tools + device
# add to .env.local:
#   DEMENCARE_PUBLIC_URL=https://<name>.trycloudflare.com
#   DEMENCARE_AGORA_AREA=AP          # closest region to Malaysia
#   DEMENCARE_REPROMPT_SECONDS=60    # demo timing
#   DEMENCARE_NO_RESPONSE_SECONDS=30
pnpm run build && pnpm start
```

1. Laptop next to the Mosaico, Chrome: `<URL>/voice` → **Start conversation** (allow mic).
2. Phone: `<URL>/caregiver` → send reminders, edit "Aisyah's visit", print memory cards, answer calls.
3. Mosaico: build and install `device/mosaico-idea` with [esp-mosaico-vibe](https://github.com/esp-mosaico/esp-mosaico-vibe) (Vibe Mode, USB), with its backend URL set to `<URL>`.

All environment variables are documented in `env.local.example`. Agent join uses a standard RTC+RTM token by default (the SDK's auto token returned "RTC connection error" on our project; check with `/api/demencare/selftest`).

## Demo script (2 minutes)

1. The Mosaico speaks the morning medicine reminder; Mak taps **Done** → portal shows "Done by touch".
2. She shows Aisyah's photo card → "This is Aisyah, your daughter…".
3. "When is Aisyah coming?" → grounded answer; asked again → same patient answer; portal counts it.
4. Aisyah changes the visit time on her phone → the next answer changes.
5. "Is Aisyah bringing lunch?" → "I'm not sure. Shall I call her?" → "Yes" → the call connects on Aisyah's phone.

## Safety and privacy

- The language model never states a personal fact unless a tool returned it.
- No face recognition: memory cards use QR codes (biometric data is sensitive personal data under Malaysia's amended PDPA).
- No continuous recording; camera frames stay on the device.
- Never claims a caregiver answered unless the call state says so.
- The API routes have no authentication — run them only in a protected test environment with fictional data.

## Team docs

`docs/DEMENCARE_WEBSITE.md` (routes and design), `docs/MOBILE_WEB_APP.md` (partner workspace), `device/IDEA_BRIEF.md` (device protocol), `AGENTS.md` (contributor guide). The original Agora quickstart notes are in [docs/AGORA_QUICKSTART.md](docs/AGORA_QUICKSTART.md).
