# DemenCare mobile web application (frontend)
Source specification: DemenCare Architecture Overview v3 — Familiar Face Assist and Project Summary v2 — Familiar Face Assist. The marketing homepage and Agora developer lab remain separate.

## Routes
- /caregiver.html — fictional caregiver sign-in and care workspace.
- /caregiver.html#patient — touch-first patient device simulator.
- /caregiver.html#schedule, #memory, #activity, #more, #contacts, #faces, #profile, #device, #access — workspace screens after demo sign-in.

## Frontend implementation
Local model (model.js) and UI controller (workspace.js) are separate, with a mobile-first stylesheet. All records use a new browser-local demo data store. No real patient data. No external calls or camera permission. Profile role and pairing are demonstrations, not security controls. Device schedule cache, offline event queue, reminder activity and timestamps are simulated. Browser must remain running. The device should implement independent scheduling in the real architecture. Speech output uses optional browser speech synthesis where available; no microphone is used. Call outcomes are explicitly simulated. Familiar Face Assist is off by default; only fictional enrolled contacts with demo consent are eligible for a synthetic possible-match result; unknown/poor quality/ambiguous/multiple-face outcomes reject identity. One explicit test and at most one explicit retry; no photos or biometric processing.

## Backend integration contract (proposed, not implemented)
Replace the local model adapter with authenticated API requests after team agreement:
- POST /auth/session; GET /profiles/{profileId}; role/permission checks
- POST /profiles/{profileId}/reminders; PATCH /reminders/{reminderId}; delete route to be agreed
- GET /devices/{deviceId}/schedule; POST /devices/{deviceId}/events; secure expiring pairing endpoint to be agreed
- GET /profiles/{profileId}/facts; approved fact create/update/delete endpoints to be agreed
- POST /rtc/session; actual Agora session status
- POST /profiles/{profileId}/trusted-faces; POST /devices/{deviceId}/face-match (UI status contract only; backend privacy/legal/technical review required)
- contacts, preferences and audit endpoints to be agreed.
The backend is authoritative, with real access controls, timestamps, consent, withdrawal/deletion, device cache and event sync. Do not deploy with real patient information.

## Validation
Pure model checks cover local time, fact confirmed/stale/missing/conflicting, one-use demo pairing, offline cache, duplicate suppression, snoozing, sync, consent withdrawal and ambiguous/unknown synthetic scenarios. Vercel build validates the Next.js site, not device/browser behaviours. Browser/device usability, hardware, independent scheduler, actual auth, database, RTC and privacy verification remain required.

The care-team screen supports adding fictional role records and toggling their local permission status (not authentication). Patient mode uses the cached schedule, not unsynced caregiver edits, and refreshes the reminder panel independently of memory/call/face flows. Run the pure model regression suite with `node scripts/test-demencare-model.cjs`.
