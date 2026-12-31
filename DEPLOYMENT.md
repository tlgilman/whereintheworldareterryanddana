# Deployment Guide

This application requires specific environment variables to function correctly. If you are seeing 500 errors after deployment, it is likely because one or more of these variables are missing.

## Required Environment Variables

You must configure the following environment variables in your deployment platform (e.g., AWS Amplify, Vercel).

| Variable Name | Description | How to Get It |
| :--- | :--- | :--- |
| `GOOGLE_SHEET_ID` | The ID of your Google Sheet. | From the URL of your Google Sheet: `docs.google.com/spreadsheets/d/[ID]/edit` |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Email of the Google Service Account. | From Google Cloud Console > IAM & Admin > Service Accounts. See `SETUP_GOOGLE_SHEETS.md`. |
| `GOOGLE_PRIVATE_KEY` | Private key for the Service Account. | Generated when creating a key in Google Cloud Console. **Must include `-----BEGIN PRIVATE KEY-----` and `-----END PRIVATE KEY-----`.** |

> **Keep the Google side free.** The service account must live in a Google Cloud project with **no billing
> account**, and must have **no project role** (its only access is the shared spreadsheet). Then a leaked key
> cannot cost anything. Full steps and the reason are in `SETUP_GOOGLE_SHEETS.md`.
| `NEXTAUTH_SECRET` | Secret key for NextAuth. | Generate one using `openssl rand -base64 32` or any random string generator. |
| `NEXTAUTH_URL` | The URL of your deployed site. | Your domain name (e.g., `https://www.example.com`). |
| `USERS_TABLE` | DynamoDB table for accounts. The site does not read a Users tab. | See `SETUP_USERS_TABLE.md`. |

### Optional Variables

| Variable Name | Description | Default |
| :--- | :--- | :--- |
| `GOOGLE_SHEET_TAB_ID` | The ID of the specific tab in the sheet. | `0` (the first tab) |
| `USERS_TABLE_REGION` | Region of the accounts table. Amplify cannot store names that start with `AWS_`. | `us-east-1` |

People sign in only with the accounts in that DynamoDB table, which admins manage at `/admin/users`. The site no
longer reads `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GUEST_PASSWORD`, `GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_SECRET`: delete
them from Amplify if an older setup still has them.

## AWS Amplify Specific Instructions

1. Go to your App in the AWS Amplify Console.
2. Navigate to **App settings** > **Environment variables**.
3. Click **Manage variables**.
4. Add each of the required variables listed above.
5. **Important:** For `GOOGLE_PRIVATE_KEY`, ensure you paste the entire key including the header and footer. If you have issues with newlines, you might need to replace actual newlines with `\n` depending on how Amplify handles multiline secrets, though usually pasting it directly works.
6. **Redeploy** your application for the changes to take effect.

## Hikes

The public `/hikes` page reads a Google Sheet tab named `Hikes`. The site never creates that tab and never writes its rows. Until the tab exists, the page shows an empty list.

Columns, in order: `id`, `stop`, `name`, `area`, `link`, `difficulty`, `distance`, `gain`, `drive`, `bestMonths`, `dogs`, `dogNotes`, `accessNotes`, `permitLink`, `permitDeadlineNotes`, `description`, `status`, `plannedDate`, `visible`. Optional columns, added at the end when missing: `permitType` (`lottery`, `reservation`, `timed ticket`, `ticket`, or `none`), `permitIds` (comma-separated permit window ids), `driveMinutes`, `lengthMiles`, `trailheadLat`, and `trailheadLon`. A sheet that does not have those columns still loads. Missing or bad numbers sort last.

`stop` must match a trip location exactly (`Hurricane, UT` and `Salt Lake City, Utah` for the 2027 stays). `bestMonths` is a comma-separated list of `YYYY-MM`. `status` is `idea`, `planned`, `booked`, or `done`. `visible` is `yes` or `no`. Planned hikes are the rows marked `planned` or `booked`.

Seed an empty Hikes tab with the script. It is a dry run unless `--apply` is passed, and it refuses a tab that already has data:

```bash
node --env-file=.env.local scripts/seed-hikes.cjs
node --env-file=.env.local scripts/seed-hikes.cjs --apply
```

If the tab already has the original 30 rows, append the permit hikes instead. Append is also a dry run unless `--apply` is passed. It adds only ids that are not already present, and it adds `permitType` and `permitIds` at the end of the header without moving the existing columns or editing existing rows:

```bash
node --env-file=.env.local scripts/seed-hikes.cjs --append
node --env-file=.env.local scripts/seed-hikes.cjs --append --apply
```

To add the numeric columns and fill only the empty cells, without changing any other cell or the row order:

```bash
node --env-file=.env.local scripts/seed-hikes.cjs --fill
node --env-file=.env.local scripts/seed-hikes.cjs --fill --apply
```

Signed-in visitors can send a hike request. The first request creates a `HikeRequests` tab with these columns: `id`, `createdAt`, `email`, `name`, `arrival`, `departure`, `hikeIds`, `partySize`, `note`. Admins read them at `/admin/hike-requests`. If SMTP is configured, each admin is emailed; the request is still saved if the email fails.

## Troubleshooting

- **500 Error on Load:** Check the build logs or runtime logs. If you see "Google Sheets credentials are missing", you missed one of the Google variables.
- **Authentication Error:** Check `NEXTAUTH_SECRET` and `NEXTAUTH_URL`.
