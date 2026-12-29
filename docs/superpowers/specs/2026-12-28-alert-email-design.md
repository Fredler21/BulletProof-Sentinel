# Alert email design

Date: 2026-12-28. Branch `feat/alert-email`, cut from `feat/obsidian-gold`.

## Intent

The owner wants an email for every alert Sentinel raises, the moment it is raised, without opening the console. Today the only outbound channel is the Slack, Discord and Teams webhook saved on the Integrations page.

## Goals

- One email per alert, sent from the same place the webhook fires, so nothing is polled and nothing is missed.
- Set up from the Integrations page: recipients, lowest severity (default low, so every alert), an on switch and a Send test button.
- Never break alert creation when mail fails. Never spam: a cap per hour with a summary line when it trips.

## Non goals

- A daily digest. Not asked for.
- Threads, replies, or per recipient preferences.
- A new dependency. Resend's HTTP API is called with the platform fetch.

## Anti goals

- An email that leaks a password. Alert bodies already carry password length only.
- An inbox flooded by one attacker. The cap and the "one alert per address" rule in detections take care of that.

## Approaches considered

1. **Send at the alert hook with Resend over HTTP.** Chosen. Immediate, no new package, mirrors the webhook code exactly, settings live beside the webhook card.
2. A Claude scheduled agent that polls alerts and emails. Rejected: minutes late, costs tokens on every run, needs its own access to the console.
3. A Zapier or Make bridge on the existing webhook. Rejected: a second account to keep alive, and it takes the one webhook slot away from Slack.

## Design

**Settings.** The integrations document gains `emailEnabled` (false), `emailRecipients` (up to 5 addresses, lower cased, deduplicated) and `emailMinSeverity` (default `low`). The webhook save and the email save each merge into the stored document, so saving one card never wipes the other.

**Environment.** `RESEND_API_KEY` turns the channel on. `ALERT_EMAIL_FROM` is the sender, default `Bulletproof Sentinel <alerts@bulletproofsentinel.com>`. `SENTINEL_PUBLIC_URL` is reused for links. Deployment status shows an Alert email card.

**Sending.** `notifyAlert` fans out to the webhook and the mailer at the same time, each with its own timeout and its own try and catch. The mailer resolves a target (enabled, at least one recipient, key present), checks severity, then posts to `https://api.resend.com/emails`.

**Email.** Subject `[Sentinel] High: <title>`. Plain text and a simple HTML body: severity, the attacker's address, what it touched, the event type, the time, then two links: Open alert and Investigate address. No dashes anywhere.

**Cap.** At most 60 emails per hour per server instance. Past that, alerts are counted, not sent. The first email of the next hour opens with how many were held back and points at the console.

**Routes.** `PUT /api/integrations/email` saves the card. `POST /api/integrations/email/test` sends a sample alert to the saved or given recipients, rate limited to 3 a minute, and answers 400 with `missing_key` when the server has no Resend key. Both need Super Admin or IT Administrator, like the webhook.

**Page.** A new Alert email section under Alert webhook: recipients field (comma or new line separated), severity select with "Low (every alert)" first, "Email is on" checkbox, Send test, Save, and the same delivery and error messages the webhook card uses.

## Left to the builder

Exact HTML of the email, the module layout of the mailer, and wording of error messages, within the no dash rule.
