# DemenCare website

The homepage at / introduces the Physical AI hackathon concept. /caregiver.html is the standalone fictional-data caregiver and patient-simulator demonstration (browser localStorage; reminders only while page is open). /voice retains the team's original Agora voice client, board serial panel and API routes without changes.

The public caregiver demonstration is NOT connected to Agora, real hardware, a shared database or clinical systems. Do not enter real patient information. The voice lab is a developer quickstart, not a personal-memory assistant. Configure Agora credentials only in an appropriately protected test environment; the original quickstart endpoints do not implement user authentication.

Build with `npm ci` and `npm run build` (the npm lockfile matches the current Agora SDK; the pnpm lockfile is older). Deploy the Next.js project using its existing vercel.json. No extra paid infrastructure is required for the static introduction and caregiver preview. No credentials are included.

## Frontend branch

The landing page includes a guided three-capability journey and accessible FAQ. Use `/caregiver.html#patient` to open the simulated patient screen directly; `/caregiver.html` opens the caregiver overview. The portal brand links back to the landing page. All demos are fictional and browser-local. The frontend branch can be reviewed independently without changing main.

## Editorial visual identity

Approved design: warm paper (#f7f6f0), charcoal (#222821), deep forest (#243b32), terracotta (#c54f32), and muted sage (#c8d0bc). Lowercase wordmark, product-led split hero, editorial typography, ruled feature rows, dark caregiver section and an original SVG companion concept. The portal applies the same palette and more restrained geometry, while retaining its existing simulator scripts, accessible touch targets and forms. The Agora voice lab is unchanged. The illustration and schedule are conceptual examples, not hardware validation or real patient records.

## Mobile-first revision

Phone layouts are the base rules, with progressive enhancements at 480/768/800/1100px. The landing page keeps section navigation visible, uses full-width primary touch actions and stacks its product illustration. The care workspace uses bottom navigation, 16px form inputs, 44px+ touch controls, safe-area spacing, readable reminder rows, and a full-width patient mode without caregiver navigation. The original browser simulator JavaScript and Agora lab remain unchanged. Device and browser testing is still required.
