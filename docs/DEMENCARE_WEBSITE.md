# DemenCare website

| Route | What it is |
| --- | --- |
| `/` | Introduction to the Physical AI hackathon concept. |
| `/voice` | **Mak's device station.** Agora voice session with the DemenCare agent, the device screen mirror (`components/demencare/DeviceView.tsx`) and the ESP board panel. Run it on the laptop/tablet next to the ESP-Mosaico. |
| `/caregiver` | **Live caregiver portal** connected to the DemenCare backend: edit approved facts, send reminders, see responses and repeated questions, print photo memory cards, answer calls (Agora RTC). |
| `/caregiver.html` | Partner-designed caregiver workspace and patient simulator (browser localStorage only; not connected to Agora, the backend or the device). |

The live flow (`/voice` + `/caregiver` + the Mosaico IDEA) uses the DemenCare backend in `lib/demencare/` and the API routes under `app/api/demencare` and `app/api/mcp`. Its data is fictional and held in server memory; restart clears it. See the README for setup, `DEMENCARE_PUBLIC_URL` (public tunnel for agent tools and the device) and `device/IDEA_BRIEF.md` for the device protocol.

Do not enter real patient information. The API routes do not implement user authentication; run them only in a protected test environment.

Build with pnpm install and pnpm build. Deploy the Next.js project using its existing vercel.json. No credentials are included.

## Frontend branch

The landing page includes a guided three-capability journey and accessible FAQ. Use `/caregiver.html#patient` to open the simulated patient screen directly; `/caregiver.html` opens the caregiver overview. The portal brand links back to the landing page. All demos are fictional and browser-local. The frontend branch can be reviewed independently without changing main.

## Editorial visual identity

Approved design: warm paper (#f7f6f0), charcoal (#222821), deep forest (#243b32), terracotta (#c54f32), and muted sage (#c8d0bc). Lowercase wordmark, product-led split hero, editorial typography, ruled feature rows, dark caregiver section and an original SVG companion concept. The portal applies the same palette and more restrained geometry, while retaining its existing simulator scripts, accessible touch targets and forms. The Agora voice lab is unchanged. The illustration and schedule are conceptual examples, not hardware validation or real patient records.

## Mobile-first revision

Phone layouts are the base rules, with progressive enhancements at 480/768/800/1100px. The landing page keeps section navigation visible, uses full-width primary touch actions and stacks its product illustration. The care workspace uses bottom navigation, 16px form inputs, 44px+ touch controls, safe-area spacing, readable reminder rows, and a full-width patient mode without caregiver navigation. The original browser simulator JavaScript and Agora lab remain unchanged. Device and browser testing is still required.
