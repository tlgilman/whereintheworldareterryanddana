# Google Sheets API Setup Guide

Follow these steps to generate the credentials needed for your Travel Tracker.

> **Why it is set up this way.** The key for the first version of this setup was stolen. That service account
> had the project-wide **Editor** role and the project had billing turned on, so the thief could run paid
> Google AI services on our bill. The rules below make a stolen key worth nothing:
>
> 1. **The project has no billing account.** A project without billing cannot run any paid service, so it
>    cannot cost anything. The Sheets API is free and works without billing.
> 2. **The service account has no project role at all.** It cannot turn on other APIs or create anything.
>    Its only access is the one spreadsheet that is shared with it.
> 3. **The downloaded key file is deleted** as soon as its values are copied into `.env.local` and Amplify.
>
> If Google ever asks you to "enable billing" or "upgrade" in this project, stop: that is never needed here.

## 1. Create a project with no billing
1.  Go to the [Google Cloud Console](https://console.cloud.google.com/).
2.  Click the project picker at the top, then **New Project**. Name it (e.g., "Travel Tracker Sheets").
3.  If you are asked to pick a **Billing account**, choose **No billing account**. If the console insists,
    create it anyway and then go to **Billing** → **Account management** → **Disable billing** for this project.
4.  Check: **Billing** for this project should say *"This project has no billing account."*

## 2. Turn on only the Sheets API
1.  With the new project selected, go to **APIs & Services** → **Library**.
2.  Search for **Google Sheets API** and click **Enable**. Do not enable anything else.

## 3. Create a Service Account with NO role
1.  In the search bar at the top, type **"Service Accounts"** and select it (under IAM & Admin).
2.  Click **+ CREATE SERVICE ACCOUNT** at the top.
3.  **Step 1:** Give it a name (e.g., "travel-tracker-bot"). Click **Create and Continue**.
4.  **Step 2 (Grant this service account access to project):** leave it **empty**. Do **not** pick a role.
    Click **Continue**.
5.  **Step 3:** Click **Done**.

## 4. Generate the JSON Key
1.  You should now see your new service account in the list. Click on its **Email address** link.
2.  Go to the **KEYS** tab (top navigation bar).
3.  Click **ADD KEY** > **Create new key**.
4.  Select **JSON** and click **Create**.
5.  A file will automatically download to your computer.

## 5. Configure Your Project, then delete the key file
1.  Open the downloaded JSON file with a text editor (Notepad, VS Code, etc.).
2.  Copy values from this file into your `.env.local` file in the project folder, and into the Amplify
    environment variables (see `DEPLOYMENT.md`).
    *   `client_email` -> `GOOGLE_SERVICE_ACCOUNT_EMAIL`
    *   `private_key` -> `GOOGLE_PRIVATE_KEY` (Copy the *entire* string, including `-----BEGIN PRIVATE KEY...`)
3.  **Delete the downloaded JSON file** (and empty the Recycle Bin). Never commit it, email it, or paste it
    into a chat or an AI tool. `.env*` files are already in `.gitignore`.

## 6. Share Your Spreadsheet (this is the bot's only access)
1.  Open your Google Sheet with the travel data.
2.  Click the big green **Share** button.
3.  In the "Add people and groups" box, paste the service account email (`GOOGLE_SERVICE_ACCOUNT_EMAIL` in `.env.local`) (e.g., `travel-tracker-bot@your-project.iam.gserviceaccount.com`).
4.  Make sure "Editor" is selected. The site writes the Visitors, Photos and Albums tabs, so it needs to edit this sheet, and only this sheet. Accounts live in DynamoDB, not in the sheet.
5.  Click **Send** (unchecked "Notify people" if you want, it doesn't matter).

## 7. Get Sheet ID and Tab ID
1.  Look at the URL of your Google Sheet:
    `https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=123456789`
2.  The long string between `/d/` and `/edit` is your `GOOGLE_SHEET_ID`.
    *   Example: `1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms`
3.  The number after `gid=` at the end of the URL is your `GOOGLE_SHEET_TAB_ID`.
    *   Example: `123456789`
    *   **Note:** If `gid` is `0`, you can leave it as `0`. If it's a different number, you MUST update `GOOGLE_SHEET_TAB_ID` in your `.env.local` file.

## 8. Prepare Your Sheet Data
**IMPORTANT:** Your Google Sheet must have the following column headers in the first row (exact spelling is important):

| Column Header | Description | Example |
| :--- | :--- | :--- |
| `location` | City and State/Region | Paris, France |
| `country` | Country Name | France |
| `travelTimeToHere` | Travel time description | 8h flight |
| `timeZone` | Timezone identifier | Europe/Paris |
| `arrivalDate` | Date of arrival | 2023-10-01 |
| `departureDate` | Date of departure | 2023-10-15 |
| `daysAtPlace` | Number of days stayed | 14 |
| `residing` | TRUE if currently living there | FALSE |
| `booked` | TRUE if trip is booked | TRUE |
| `vacationStart` | Start date if vacation | |
| `vacationEnd` | End date if vacation | |
| `lat` | Latitude | 48.8566 |
| `lon` | Longitude | 2.3522 |
