#!/usr/bin/env node
// Loads researched trails into a Google Sheet tab named Hikes.
//
// Default, and --apply on an empty tab: dry run unless --apply. Refuses a tab that already has data rows.
// --append: dry run unless --apply is also passed. Adds only rows whose id is not already present.
// Missing new header columns are added at the END of the existing header. Existing columns are not moved.
// Existing data rows are never edited or deleted.
//
// Prints counts and hike ids only. Never prints the sheet id, the service account, or the key.
//
//   node --env-file=.env.local scripts/seed-hikes.cjs
//   node --env-file=.env.local scripts/seed-hikes.cjs --apply
//   node --env-file=.env.local scripts/seed-hikes.cjs --append
//   node --env-file=.env.local scripts/seed-hikes.cjs --append --apply
//   node --env-file=.env.local scripts/seed-hikes.cjs --fill
//   node --env-file=.env.local scripts/seed-hikes.cjs --fill --apply
//
// --fill adds the four numeric columns at the end when they are missing, then fills only empty
// cells in those columns for ids already on the sheet. It never changes a non-empty cell,
// any other column, or the row order.
//
// The site itself never creates this tab and never writes these rows. Do not run --apply
// against the live sheet until the dry run looks right.

const fs = require("fs");
const path = require("path");
const { GoogleSpreadsheet } = require("google-spreadsheet");
const { JWT } = require("google-auth-library");

const HEADERS = [
  "id", "stop", "name", "area", "link", "difficulty", "distance", "gain", "drive",
  "bestMonths", "dogs", "dogNotes", "accessNotes", "permitLink", "permitDeadlineNotes",
  "description", "status", "plannedDate", "visible", "permitType", "permitIds",
  "driveMinutes", "lengthMiles", "trailheadLat", "trailheadLon",
];
const ORIGINAL = HEADERS.slice(0, 19);
const FILL = ["driveMinutes", "lengthMiles", "trailheadLat", "trailheadLon"];

const apply = process.argv.includes("--apply");
const append = process.argv.includes("--append");
const fill = process.argv.includes("--fill");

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

function readRecords() {
  const csv = parseCsv(fs.readFileSync(path.join(__dirname, "hikes-seed.csv"), "utf8"));
  if (csv[0].join(",") !== HEADERS.join(",")) throw new Error("The seed file header does not match the Hikes columns.");
  const records = csv.slice(1).map((row) => Object.fromEntries(HEADERS.map((key, i) => [key, row[i] || ""])));
  if (records.length !== 38) throw new Error("Expected 38 seed rows.");
  if (records.some((row) => row.visible !== "yes")) {
    throw new Error("Every seed row must be visible yes.");
  }
  if (records.some((row) => row.id !== "hurricane-coyote-gulch" && row.status !== "idea")) {
    throw new Error("Every seed row except Coyote Gulch must start as status idea.");
  }
  const coyote = records.find((row) => row.id === "hurricane-coyote-gulch");
  if (!coyote || coyote.status !== "planned" || coyote.plannedDate) {
    throw new Error("Coyote Gulch must be planned, with no planned date yet.");
  }
  return records;
}

async function openDoc() {
  const missing = ["GOOGLE_SHEET_ID", "GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_PRIVATE_KEY"].filter((name) => !process.env[name]);
  if (missing.length) throw new Error("Missing settings: " + missing.join(", "));
  const doc = new GoogleSpreadsheet(
    process.env.GOOGLE_SHEET_ID,
    new JWT({
      email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    }),
  );
  await doc.loadInfo();
  return doc;
}

async function appendRows(doc, records, write = apply) {
  const sheet = doc.sheetsByTitle["Hikes"];
  if (!sheet) throw new Error("The Hikes tab is missing. Append does not create it.");
  await sheet.loadHeaderRow();
  const header = sheet.headerValues.map((value) => String(value || "").trim()).filter(Boolean);
  if (ORIGINAL.some((name, i) => header[i] !== name)) {
    throw new Error("The existing Hikes header does not start with the original columns. Nothing was written.");
  }
  const missingHeaders = HEADERS.filter((name) => !header.includes(name));
  const rows = await sheet.getRows();
  const present = new Set(rows.map((row) => String(row.get("id") || "").trim().toLowerCase()));
  const added = records.filter((row) => !present.has(row.id));

  console.log(write ? "Append" : "Append dry run");
  console.log(missingHeaders.length ? "Would add header columns at the end: " + missingHeaders.join(", ") : "Header already has the new columns.");
  console.log(`Would append ${added.length} hikes.`);
  console.log("Ids: " + (added.map((row) => row.id).join(", ") || "(none)"));
  if (!write) {
    console.log("Nothing was written. Pass --append --apply to add the missing columns and rows.");
    return;
  }
  if (missingHeaders.length) {
    await sheet.setHeaderRow([...header, ...missingHeaders]);
    // Rows loaded before the header change still use the old column map.
    await sheet.loadHeaderRow();
  }
  if (added.length) await sheet.addRows(added, { raw: true });
  console.log(`Appended ${added.length} hikes.`);
}

async function seedEmpty(doc, records) {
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
  await target.addRows(records, { raw: true });
  console.log(`Wrote ${records.length} hikes.`);
}

function columnLetter(index) {
  let n = index + 1;
  let label = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

function plannedFills(rows, records) {
  const byId = new Map(records.map((row) => [row.id, row]));
  const changes = [];
  for (const row of rows) {
    const id = String(row.get("id") || "").trim().toLowerCase();
    const seed = byId.get(id);
    if (!seed) continue;
    for (const column of FILL) {
      const current = String(row.get(column) || "").trim();
      const next = String(seed[column] || "").trim();
      if (!current && next) changes.push({ row, id, column, next });
    }
  }
  return changes;
}

async function fillCells(doc, records, write = apply) {
  const sheet = doc.sheetsByTitle["Hikes"];
  if (!sheet) throw new Error("The Hikes tab is missing. Fill does not create it.");
  await sheet.loadHeaderRow();
  const header = sheet.headerValues.map((value) => String(value || "").trim()).filter(Boolean);
  if (ORIGINAL.some((name, i) => header[i] !== name)) {
    throw new Error("The existing Hikes header does not start with the original columns. Nothing was written.");
  }
  const missingHeaders = FILL.filter((name) => !header.includes(name));
  const rows = await sheet.getRows();
  const changes = plannedFills(rows, records);
  console.log(write ? "Fill" : "Fill dry run");
  console.log(missingHeaders.length ? "Would add header columns at the end: " + missingHeaders.join(", ") : "Header already has the numeric columns.");
  for (const column of FILL) {
    const ids = changes.filter((change) => change.column === column).map((change) => change.id);
    console.log(`${column}: ${ids.length}${ids.length ? " (" + ids.join(", ") + ")" : ""}`);
  }
  if (!write) {
    console.log("Nothing was written. Pass --fill --apply to add the missing columns and fill empty cells.");
    return;
  }
  if (missingHeaders.length) {
    await sheet.setHeaderRow([...header, ...missingHeaders]);
    // Rows loaded before the header change still use the old column map.
    await sheet.loadHeaderRow();
  }
  const fresh = await sheet.getRows();
  const ready = plannedFills(fresh, records);
  if (ready.length) {
    const headerNow = sheet.headerValues.map((value) => String(value || "").trim());
    const columns = FILL.map((name) => headerNow.indexOf(name));
    if (columns.some((index) => index < 0)) throw new Error("The numeric columns are missing after the header update. Nothing was filled.");
    const firstRow = Math.min(...ready.map((change) => change.row.rowNumber));
    const lastRow = Math.max(...ready.map((change) => change.row.rowNumber));
    const firstCol = Math.min(...columns);
    const lastCol = Math.max(...columns);
    await sheet.loadCells(`${columnLetter(firstCol)}${firstRow}:${columnLetter(lastCol)}${lastRow}`);
    for (const change of ready) {
      const cell = sheet.getCell(change.row.rowNumber - 1, headerNow.indexOf(change.column));
      if (String(cell.value || "").trim()) continue;
      cell.value = change.next;
    }
    await sheet.saveUpdatedCells();
  }
  console.log(`Filled ${ready.length} cells.`);
}

async function main() {
  const records = readRecords();
  const doc = await openDoc();
  if (fill) await fillCells(doc, records);
  else if (append) await appendRows(doc, records);
  else await seedEmpty(doc, records);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Seed failed.");
    process.exit(1);
  });
}

module.exports = { fillCells, appendRows, plannedFills, HEADERS, FILL, ORIGINAL };
