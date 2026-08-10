# Airbrick Infra — Automated NPS & CSAT Measurement System

A live, working prototype built for AirBrick Infra's Founder's Office assignment: an automation that detects a project lifecycle stage
change, dispatches a customer survey, scores the response, and escalates
detractors — with zero manual steps once set up.

**Stack:** Google Sheets · Google Forms · Google Apps Script · Gmail (MailApp)

**Status:** All three lifecycle stages — Onboarding, Work-in-Progress
(40–50% complete), and Handover — are fully live and tested end-to-end,
each with its own Google Form and each verified with a real response:

| Stage | Test outcome | Alert fired? |
|---|---|---|
| Onboarding | Detractor (NPS 4, CSAT 2) | Yes |
| Work-in-Progress | Passive (NPS 8, CSAT 4) | No (correctly silent) |
| Handover | Promoter (NPS 10, CSAT 5) | No (correctly silent) |

One project (AB-1042) was carried through both its Onboarding and Handover
surveys independently, proving the per-stage "already sent" guard works
correctly across a project's full lifecycle, not just in isolation.

---

## How it works

```
Project Tracker (Google Sheet)
        |
        v
checkTriggers()  — time-driven Apps Script trigger, runs every 5 minutes
        |  detects any of: Status == "Onboarding Complete", % Complete
        |  in 40-50 range, or Status == "Handover Certificate Issued"
        |  (whichever survey hasn't been sent yet for that stage)
        v
Gmail (MailApp) — auto-sends a pre-filled Google Form link to the customer
        |
        v
Customer submits the Form (NPS 0–10, CSAT 1–5, optional comment)
        |
        v
onFormSubmit(e) — installable trigger, fires instantly on submission
        |  recalculates NPS + CSAT for the project from all its responses
        v
Dashboard sheet updated automatically
        |
        v
If NPS ≤ 6 or CSAT < 4 → Alerts sheet + automatic email to project owner
```

No step in this chain requires a human to click "send," "calculate," or
"notify" — that's the core requirement the assignment brief asks for.

## Scoring formulas

- **NPS** = %Promoters (rating 9–10) − %Detractors (rating 0–6)
- **CSAT** = (responses rated 4 or 5 ÷ total responses) × 100

Both are recalculated from the full set of responses for a project every time
a new one comes in — never cached or manually entered.

## Files in this repo

- `Code.gs` — the full Apps Script source, bound to the Google Sheet. Contains
  both `checkTriggers()` (the polling/dispatch engine) and `onFormSubmit()`
  (the scoring/escalation engine).

The Google Sheet, Google Form, and Apps Script project itself live in Google
Workspace (Apps Script isn't hosted from GitHub) — this repo exists to document
and version the logic in a reviewable, portable form. Live links are in the
submission.

## How the three stages share one engine

`checkTriggers()` checks all three stage conditions per project in a single
pass, and `onFormSubmit()` detects which of the three linked Google Forms
was just submitted (via `e.range.getSheet().getName()`) to score and route
the response correctly — one engine, not three separate scripts:

```js
if (status === "Onboarding Complete" && !sentOnboarding) { stage = "Onboarding"; }
else if (pctComplete >= 40 && pctComplete <= 50 && !sentWIP) { stage = "Work-in-Progress"; }
else if (status === "Handover Certificate Issued" && !sentHandover) { stage = "Handover"; }
```

Each stage has its own Google Form (same 3-question structure — NPS, CSAT,
optional comment — different wording per stage) and its own Responses tab
and "Survey Sent" tracking column, but all three run through the same
trigger, dispatch, scoring, and escalation logic.

## Why this stack

Every layer (Sheets, Forms, Apps Script, Gmail) is free, requires no new
infrastructure, and matches the tools AirBrick's own brief suggested —
making it realistic for a startup to actually adopt, not just a technical
demo.

---
Built by Sonu Kumar Singh for AirBrick Infra's Program Manager assignment.
