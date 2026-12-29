# Accounts in DynamoDB

Sign-in needs `USERS_TABLE`. The site does not read a Users tab, and that tab is no longer in the sheet. Do these steps in order if the table is not set up yet. Nothing here needs an AWS access key.

## 1. Create the stack

1. Open the CloudFormation console in **N. Virginia**.
2. Choose **Create stack** → **With new resources**.
3. Choose **Upload a template file**, upload `infra/users-table.yaml`, then **Next**.
4. Leave the stack name and the table name as they are, unless you want another table name. Choose **Next**.
5. Leave the options as they are. Choose **Next**.
6. Check **I acknowledge that AWS CloudFormation might create IAM resources with custom names**. Choose **Submit**.
7. Wait until the stack status is **CREATE_COMPLETE**.
8. Open the **Outputs** tab. Note `TableName` and `ComputeRoleArn`.

The table uses on-demand billing. Point-in-time recovery is off, so the table does not add that storage charge.

## 2. Give the site that compute role

1. Open the Amplify console, then this app.
2. Open **App settings** → **IAM roles**.
3. Under **Compute role**, choose **Edit**.
4. Select the role named `travel-site-users-amplify-compute` (or the name that matches your table).
5. Save.

If the app already has a compute role you want to keep, leave that role selected and attach the stack's managed policy `travel-site-users-amplify-access` to it instead.

## 3. Copy accounts only from an older Users tab

The live sheet no longer has a Users tab. `scripts/migrate-users-to-dynamodb.cjs` is only for a historical restore, if an older copy of the sheet still has that tab. On your computer, in the project folder:

```bash
aws login
USERS_TABLE=travel-site-users node --env-file=.env.local scripts/migrate-users-to-dynamodb.cjs
```

That is a dry run. It prints counts only. If the counts look right:

```bash
USERS_TABLE=travel-site-users node --env-file=.env.local scripts/migrate-users-to-dynamodb.cjs --apply
```

The script writes only missing accounts. It does not change or delete any sheet row.

## 4. Point the site at the table

1. In the Amplify console, open **Hosting** → **Environment variables**.
2. Set `USERS_TABLE` to the table name from the stack output.
3. Save.
4. Redeploy the `master` branch.

The table is in `us-east-1`. You do not set a region. If `USERS_TABLE` is missing, sign-in and the account pages fail, and the rest of the site still opens.

## 5. Check

Sign in and open `/admin/users`.

## 6. If sign-in must stop

Remove `USERS_TABLE` and redeploy. Sign-in then fails closed. The site will not recreate a Users tab, and it will not read one.
