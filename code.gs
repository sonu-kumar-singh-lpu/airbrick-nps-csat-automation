/**
 * AIRBRICK INFRA — NPS/CSAT AUTOMATION ENGINE (all 3 stages)
 *   1. checkTriggers()  — time-driven, runs every 5 minutes.
 *                         Watches Project Tracker, auto-emails the
 *                         stage-appropriate survey the moment a project
 *                         crosses ANY of the three stage thresholds.
 *   2. onFormSubmit(e)  — installable trigger, fires the instant a customer
 *                         submits ANY of the three Forms. Scores NPS/CSAT
 *                         for that stage, updates the Dashboard, and
 *                         auto-alerts the owner if needed.
 */

const STAGES = {
  Onboarding: {
    formBase: "https://docs.google.com/forms/d/e/1FAIpQLSeh5VEXwGMOlI5OnRF3rhHRDwNclUD1nUvkVROBftqxiMONFQ/viewform",
    entry: "entry.1198957235",
    responsesSheet: "Responses",
    sentColumn: 9, // I
  },
  "Work-in-Progress": {
    formBase: "https://docs.google.com/forms/d/e/1FAIpQLSdXtT1xYx42Xa24gyMfAfbhr04EkLfloH8THSQfMJOu1ujZ7Q/viewform",
    entry: "entry.1191690535",
    responsesSheet: "Responses_WIP",
    sentColumn: 10, // J
  },
  Handover: {
    formBase: "https://docs.google.com/forms/d/e/1FAIpQLSelGY2Tck5lV94b7fvXQPcn2NhCFMSIoKIuUv86s1HQ7kR4fA/viewform",
    entry: "entry.6631419",
    responsesSheet: "Responses_Handover",
    sentColumn: 11, // K
  },
};

// Maps a Responses tab name back to its stage name — used by onFormSubmit
const SHEET_TO_STAGE = {
  Responses: "Onboarding",
  Responses_WIP: "Work-in-Progress",
  Responses_Handover: "Handover",
};

// ---------------------------------------------------------------------
// TRIGGER 1: watches the tracker, auto-sends the right survey per stage
// ---------------------------------------------------------------------
function checkTriggers() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tracker = ss.getSheetByName("Project Tracker");
  const data = tracker.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const [projectId, customer, customerEmail, city, status, pctComplete, owner, ownerEmail,
           sentOnboarding, sentWIP, sentHandover] = row;

    const sentFlags = { Onboarding: sentOnboarding, "Work-in-Progress": sentWIP, Handover: sentHandover };

    // Determine which stage (if any) this project newly qualifies for
    let stage = null;
    if (status === "Onboarding Complete" && !sentFlags["Onboarding"]) {
      stage = "Onboarding";
    } else if (pctComplete >= 40 && pctComplete <= 50 && !sentFlags["Work-in-Progress"]) {
      stage = "Work-in-Progress";
    } else if (status === "Handover Certificate Issued" && !sentFlags["Handover"]) {
      stage = "Handover";
    }

    if (!stage) continue;

    const cfg = STAGES[stage];
    const link = `${cfg.formBase}?usp=pp_url&${cfg.entry}=${encodeURIComponent(projectId)}`;

    const subject = `Quick feedback on your Airbrick Infra project (${stage}) — ${projectId}`;
    const body =
      `Hi ${customer},\n\n` +
      `We'd love a minute of your feedback on your project's ${stage} stage.\n\n` +
      `Please take our short survey (under 90 seconds): ${link}\n\n` +
      `Thanks,\nAirbrick Infra Team`;

    MailApp.sendEmail(customerEmail, subject, body);
    tracker.getRange(i + 1, cfg.sentColumn).setValue(new Date());

    Logger.log(`Auto-dispatched ${stage} survey for ${projectId} to ${customerEmail}`);
  }
}

// ---------------------------------------------------------------------
// TRIGGER 2: fires on every Form submission (any of the 3 forms)
// ---------------------------------------------------------------------
function onFormSubmit(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetName = e.range.getSheet().getName();
  const stage = SHEET_TO_STAGE[sheetName];
  if (!stage) return; // submission landed on a sheet we don't recognize — ignore

  const responses = ss.getSheetByName(sheetName);
  const tracker = ss.getSheetByName("Project Tracker");
  const dashboard = ss.getSheetByName("Dashboard");
  const alerts = ss.getSheetByName("Alerts");

  const lastRow = e.range.getRow();
  const rowData = responses.getRange(lastRow, 1, 1, 5).getValues()[0];
  const [timestamp, npsScore, csatScore, comment, projectId] = rowData;

  // --- Look up the project's owner from the tracker ---
  const trackerData = tracker.getDataRange().getValues();
  let ownerName = "Unknown", ownerEmail = null, customerName = projectId;
  for (let i = 1; i < trackerData.length; i++) {
    if (trackerData[i][0] === projectId) {
      customerName = trackerData[i][1];
      ownerName = trackerData[i][6];
      ownerEmail = trackerData[i][7];
      break;
    }
  }

  // --- Recalculate NPS + CSAT for this project+stage from ALL matching responses on THIS stage's sheet ---
  const allResponses = responses.getDataRange().getValues();
  let npsScores = [], csatScores = [];
  for (let i = 1; i < allResponses.length; i++) {
    if (allResponses[i][4] === projectId) {
      npsScores.push(allResponses[i][1]);
      csatScores.push(allResponses[i][2]);
    }
  }
  const n = npsScores.length;
  const promoters = npsScores.filter(s => s >= 9).length;
  const detractors = npsScores.filter(s => s <= 6).length;
  const nps = Math.round(((promoters / n) - (detractors / n)) * 100);
  const satisfied = csatScores.filter(s => s >= 4).length;
  const csatPct = Math.round((satisfied / n) * 100);

  // --- Write/update the Dashboard row for this (Project ID + Stage) ---
  const dashData = dashboard.getDataRange().getValues();
  let found = false;
  for (let i = 1; i < dashData.length; i++) {
    if (dashData[i][0] === projectId && dashData[i][1] === stage) {
      dashboard.getRange(i + 1, 3, 1, 3).setValues([[nps, csatPct, n]]);
      found = true;
      break;
    }
  }
  if (!found) {
    dashboard.appendRow([projectId, stage, nps, csatPct, n]);
  }

  // --- Auto-escalation: Detractor (NPS 0-6) or low CSAT (<4) ---
  const reasons = [];
  if (npsScore <= 6) reasons.push(`Detractor (NPS rating ${npsScore}/10)`);
  if (csatScore < 4) reasons.push(`Low CSAT (rating ${csatScore}/5)`);

  if (reasons.length > 0 && ownerEmail) {
    reasons.forEach(reason => {
      alerts.appendRow([new Date(), projectId, stage, reason, ownerEmail]);
    });

    const subject = `⚠️ Customer alert — ${projectId} (${customerName}) — ${stage}`;
    const body =
      `Hi ${ownerName},\n\n` +
      `A customer response just came in for ${projectId} (${customerName}) at the ${stage} stage that needs your attention:\n\n` +
      `${reasons.join("\n")}\n` +
      (comment ? `Customer comment: "${comment}"\n\n` : "\n") +
      `Please follow up with the customer soon.\n\nAirbrick Infra Automated Alert System`;

    MailApp.sendEmail(ownerEmail, subject, body);
    Logger.log(`Alert sent to ${ownerEmail} for ${projectId} (${stage}): ${reasons.join(", ")}`);
  }
}
