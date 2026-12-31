#!/usr/bin/env node
// Loads the researched trails into a Google Sheet tab named Hikes.
// Dry run unless --apply is passed. Refuses to change a Hikes tab that already has any data row.
// Creates the tab and its header only when --apply is given and the tab is missing or empty.
// Prints counts and hike ids only. Never prints the sheet id, the service account, or the key.
//
//   node --env-file=.env.local scripts/seed-hikes.cjs
//   node --env-file=.env.local scripts/seed-hikes.cjs --apply
//
// The site itself never creates this tab and never writes these rows. Do not run --apply
// against the live sheet until the dry run looks right, and do not run it twice: the second
// run stops because the tab is no longer empty.

const fs = require("fs");
const path = require("path");
const { GoogleSpreadsheet } = require("google-spreadsheet");
const { JWT } = require("google-auth-library");

const HEADERS = [
  "id", "stop", "name", "area", "link", "difficulty", "distance", "gain", "drive",
  "bestMonths", "dogs", "dogNotes", "accessNotes", "permitLink", "permitDeadlineNotes",
  "description", "status", "plannedDate", "visible",
];

const apply = process.argv.includes("--apply");

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => v !== ""));
}

async function main() {
  const missing = ["GOOGLE_SHEET_ID", "GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_PRIVATE_KEY"].filter((name) => !process.env[name]);
  if (missing.length) throw new Error("Missing settings: " + missing.join(", "));

  const csv = parseCsv(fs.readFileSync(path.join(__dirname, "hikes-seed.csv"), "utf8"));
  if (csv[0].join(",") !== HEADERS.join(",")) throw new Error("The seed file header does not match the Hikes columns.");
  const records = csv.slice(1).map((row) => Object.fromEntries(HEADERS.map((key, i) => [key, row[i] || ""])));
  if (records.length !== 30) throw new Error("Expected 30 seed rows.");
  if (records.some((row) => row.status !== "idea" || row.visible !== "yes")) {
    throw new Error("Every seed row must start as status idea and visible yes.");
  }

  const doc = new GoogleSpreadsheet(
    process.env.GOOGLE_SHEET_ID,
    new JWT({
      email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    }),
  );
  await doc.loadInfo();
  const sheet = doc.sheetsByTitle["Hikes"];
  if (sheet) {
    let rows = [];
    try {
      await sheet.loadHeaderRow();
      rows = await sheet.getRows();
    } catch (error) {
      if (!/No values in the header row|All your header cells are blank/.test(error instanceof Error ? error.message : "")) throw error;
    }
    if (rows.length > 0) {
      console.log("Refusing: the Hikes tab already has data. Nothing was written.");
      process.exit(1);
    }
  }

  console.log(apply ? "Apply" : "Dry run");
  console.log(`Would write ${records.length} hikes.`);
  console.log("Ids: " + records.map((row) => row.id).join(", "));
  if (!apply) {
    console.log("Nothing was written. Pass --apply to create an empty Hikes tab and add these rows.");
    return;
  }

  const target = sheet || (await doc.addSheet({ title: "Hikes", headerValues: HEADERS }));
  if (sheet) await sheet.setHeaderRow(HEADERS);
  // Raw, so a cell that starts with = stays text.
  await target.addRows(records, { raw: true });
  console.log(`Wrote ${records.length} hikes.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Seed failed.");
  process.exit(1);
});
