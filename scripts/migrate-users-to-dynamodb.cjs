#!/usr/bin/env node
// Historical restore only. The live site no longer reads a Users tab, and that tab has been
// removed from the sheet. This script copies account rows from a Users tab, if one still exists
// in an older copy of the sheet, into the DynamoDB table named by USERS_TABLE.
// Dry-run by default. Pass --apply to write. Does not change or delete any sheet row.
// Prints counts only: no emails, names, or password hashes.
//
//   node --env-file=.env.local scripts/migrate-users-to-dynamodb.cjs
//   node --env-file=.env.local scripts/migrate-users-to-dynamodb.cjs --apply
//
// Needs the Google settings already used by the site, plus USERS_TABLE and AWS credentials
// from the default chain (the owner's own sign-in). Do not put access keys in the repository.

const { GoogleSpreadsheet } = require("google-spreadsheet");
const { JWT } = require("google-auth-library");
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, GetCommand, PutCommand } = require("@aws-sdk/lib-dynamodb");

const apply = process.argv.includes("--apply");
const table = (process.env.USERS_TABLE || "").trim();

const keyFor = (email) => email.trim().toLowerCase();
const versionOf = (value) => {
  const n = parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

async function readSheetUsers() {
  const missing = ["GOOGLE_SHEET_ID", "GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_PRIVATE_KEY"].filter((name) => !process.env[name]);
  if (missing.length) throw new Error("Missing settings: " + missing.join(", "));
  const doc = new GoogleSpreadsheet(
    process.env.GOOGLE_SHEET_ID,
    new JWT({
      email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
    }),
  );
  await doc.loadInfo();
  const sheet = doc.sheetsByTitle["Users"];
  if (!sheet) throw new Error("The sheet has no Users tab.");
  await sheet.loadHeaderRow();
  const rows = await sheet.getRows();
  return rows.map((row) => ({
    id: String(row.get("id") || ""),
    name: String(row.get("name") || ""),
    email: String(row.get("email") || "").trim(),
    password: String(row.get("password") || ""),
    role: String(row.get("role") || ""),
    mustChangePassword: String(row.get("mustChangePassword") || "").toLowerCase() === "true",
    sessionVersion: versionOf(row.get("sessionVersion")),
    createdAt: String(row.get("createdAt") || ""),
    updatedAt: String(row.get("updatedAt") || ""),
  }));
}

async function main() {
  if (!table) throw new Error("USERS_TABLE is not set.");
  const users = await readSheetUsers();
  const usable = users.filter((user) => user.email && user.id);
  const skipped = users.length - usable.length;

  const endpoint = process.env.AWS_ENDPOINT_URL_DYNAMODB || process.env.DYNAMODB_ENDPOINT;
  const client = DynamoDBDocumentClient.from(
    new DynamoDBClient({
      region: (process.env.USERS_TABLE_REGION || "").trim() || "us-east-1",
      ...(endpoint ? { endpoint } : {}),
    }),
  );

  let already = 0;
  let copied = 0;
  let wouldCopy = 0;
  for (const user of usable) {
    const emailKey = keyFor(user.email);
    const existing = await client.send(new GetCommand({ TableName: table, Key: { emailKey } }));
    if (existing.Item) {
      already++;
      continue;
    }
    if (!apply) {
      wouldCopy++;
      continue;
    }
    await client.send(
      new PutCommand({
        TableName: table,
        Item: {
          emailKey,
          id: user.id,
          name: user.name,
          email: user.email,
          password: user.password,
          role: user.role,
          mustChangePassword: user.mustChangePassword,
          sessionVersion: user.sessionVersion,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        },
        ConditionExpression: "attribute_not_exists(emailKey)",
      }),
    );
    copied++;
  }

  console.log(apply ? "Applied." : "Dry run. Nothing was written. Pass --apply to copy.");
  console.log(`Sheet rows read: ${users.length}`);
  console.log(`Rows skipped because id or email was empty: ${skipped}`);
  console.log(`Already in the table: ${already}`);
  console.log(apply ? `Copied: ${copied}` : `Would copy: ${wouldCopy}`);
  console.log("Sheet rows were not changed.");
}

main().catch((error) => {
  console.error("Migration failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
