# Alert email implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Email every new alert to the addresses saved on the Integrations page, through Resend, from the same hook that fires the webhook.

**Architecture:** Settings gain three email fields merged into the existing integrations document. A new mailer module builds the message, enforces an hourly cap and posts to Resend over fetch. `notifyAlert` fans out to webhook and mailer together. Two small routes and one form card expose it.

**Tech Stack:** Next.js 15 route handlers, Firestore (in memory fake under test), vitest, the existing e2e runner.

**Spec:** docs/superpowers/specs/2026-12-28-alert-email-design.md

## Global Constraints

- No em dashes or en dashes in code, copy, tests, docs or commit messages. Use commas, colons or full stops.
- Commits authored as Fredler21 with no co-author trailer and no generated-with line.
- firebase-admin stays on the 13 line. No new npm dependency.
- Default `emailMinSeverity` is `low`. Cap is 60 emails per hour per instance. Recipients max 5, max 254 characters each.
- Sender default `Bulletproof Sentinel <alerts@bulletproofsentinel.com>`. Resend endpoint `https://api.resend.com/emails`. Timeout 4000 ms.
- Alert creation never fails because mail fails.

## Review Focus

- A PUT to the webhook route must not wipe saved email settings, and the reverse. Test in Task 1.
- A recipients string with spaces, mixed case and duplicates saves one clean list. Test in Task 1.
- Resend answering 429 or a network error logs a warning and the alert still exists. Test in Task 2.
- The 61st email in an hour is held, and the first email after the hour says 1 was held. Test in Task 2.
- A Security Analyst gets 403 on both new routes. Test in Task 5.

---

### Task 1: Email settings in the integrations document

**Files:**
- Modify: `src/lib/types.ts` (IntegrationSettings)
- Modify: `src/lib/server/integrations.ts`
- Test: `tests/unit/integrations.test.ts`

**Interfaces:**
- Produces: `IntegrationSettings.emailEnabled: boolean`, `emailRecipients: string[]`, `emailMinSeverity: ThreatSeverity`; `parseEmailInput(body: unknown): ParseResult<EmailInput>` with `EmailInput = { emailEnabled: boolean; emailRecipients: string[]; emailMinSeverity: ThreatSeverity }`; `parseRecipients(value: unknown): { ok: true; value: string[] } | { ok: false; error: string }`; `saveEmailSettings(input: EmailInput, updatedBy: string): Promise<IntegrationSettings>`; `environmentStatus()` gains key `email`.

- [ ] Write failing tests: parseEmailInput accepts an array and a comma or newline string, lower cases, trims, dedupes, caps at 5, rejects a malformed address, rejects enabling with no recipients, defaults severity to low; saveEmailSettings keeps webhook fields and saveIntegrationSettings keeps email fields; getIntegrationSettings returns the three defaults.
- [ ] Run `npx vitest run tests/unit/integrations.test.ts`, expect failures on missing exports.
- [ ] Implement in integrations.ts. Both save functions read current settings first and merge.
- [ ] Add `email` to environmentStatus: on when `RESEND_API_KEY` is set, detail "Resend key present, email can send" or "No RESEND_API_KEY, email stays off".
- [ ] Tests pass. Typecheck passes. Commit "feat: email settings beside the webhook on the integrations document".

### Task 2: Mailer

**Files:**
- Create: `src/lib/server/mailer.ts`
- Modify: `src/lib/server/notify.ts`
- Test: `tests/unit/mailer.test.ts`

**Interfaces:**
- Consumes: `getIntegrationSettings`, `AlertItem`, `SecurityEvent`.
- Produces: `resolveEmailTarget(): Promise<EmailTarget | null>` with `EmailTarget = { recipients: string[]; minSeverity: ThreatSeverity }`; `buildAlertEmail(alert, event, heldBack = 0): { subject; text; html }`; `sendEmail(to: string[], message, opts?: { fetchImpl?, now? }): Promise<TestDelivery>`; `notifyAlertByEmail(alert, event): Promise<void>`; `emailCap = { take(now): { send: boolean; heldBack: number } }` exported as `_emailCapForTests` reset helper; `EMAIL_CAP_PER_HOUR = 60`.

- [ ] Write failing tests: subject format; text contains severity, ip, route, links when SENTINEL_PUBLIC_URL set; no dash characters in subject or text; sendEmail posts the expected JSON with the Authorization header and returns ok with the id; a 429 returns ok false and status 429; a thrown fetch returns ok false with the error; cap: 60 sends then held, after 3600001 ms the next send carries heldBack 1; resolveEmailTarget null when disabled, when no key, when no recipients.
- [ ] Run, expect failures.
- [ ] Implement mailer.ts. `notifyAlertByEmail` wraps everything in try and catch and `console.warn("[mail] delivery failed", ...)`.
- [ ] In notify.ts, `notifyAlert` runs `Promise.allSettled([deliverWebhook(alert, event), notifyAlertByEmail(alert, event)])` where `deliverWebhook` is the existing body.
- [ ] Tests pass. Commit "feat: mail every alert through Resend with an hourly cap".

### Task 3: Routes

**Files:**
- Create: `src/app/api/integrations/email/route.ts` (PUT)
- Create: `src/app/api/integrations/email/test/route.ts` (POST)

- [ ] PUT: same gate as `/api/integrations`; parseEmailInput; 400 invalid_input with message; 200 `{ settings }`.
- [ ] POST test: gate; `checkRateLimit("integrations:email-test", uid, 3, 60_000)`; 400 `missing_key` when no `RESEND_API_KEY`; recipients from body (parsed with parseRecipients) else saved; 400 `missing_recipients` when none; send the sample alert from the webhook test with `buildAlertEmail`; 200 `{ delivery }`.
- [ ] Typecheck. Commit "feat: routes to save and test the alert email card".

### Task 4: Integrations page card

**Files:**
- Create: `src/app/dashboard/integrations/_components/EmailForm.tsx`
- Modify: `src/app/dashboard/integrations/page.tsx`

- [ ] EmailForm mirrors IntegrationsForm: textarea `Recipients` placeholder "you@example.com, oncall@example.com", hint "Up to five addresses, comma or new line separated."; select "Send alerts at or above" with Low (every alert) first; checkbox "Email is on"; Send test disabled without recipients; Save; delivery, notice, error messages. Success notice "Saved. Every new alert at or above the chosen severity will be emailed."
- [ ] Page: section "Alert email" after Alert webhook, with a muted line "Sent through Resend. Set RESEND_API_KEY on the server; the sender is ALERT_EMAIL_FROM." Deployment status grid becomes `xl:grid-cols-3`.
- [ ] Lint and typecheck. Commit "feat: alert email card on the integrations page".

### Task 5: End to end checks, env example, README

**Files:**
- Modify: `tests/e2e/run.mjs` (Integrations block)
- Modify: `.env.example`, `README.md`

- [ ] Checks: viewer PUT email 403; bad address 400; enabling with none 400; save two addresses with one duplicate and mixed case, read back two lower cased; webhook PUT afterwards keeps them; test route without key 400 missing_key; page contains "Alert email".
- [ ] `.env.example`: `RESEND_API_KEY=` and `ALERT_EMAIL_FROM=` with two comment lines each.
- [ ] README: short "Alert email" paragraph under the webhook paragraph.
- [ ] `npm run build` then `npm run test:e2e`, all green. Commit "test: alert email end to end, env example and README".
