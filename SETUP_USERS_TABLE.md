# Moving accounts to DynamoDB

The site can keep accounts in the sheet's Users tab, or in one DynamoDB table. Until `USERS_TABLE` is set, it uses the Users tab exactly as before. Merging the code does not move any account.

Do these steps in order. The agent that wrote this cannot create AWS resources or change Amplify settings.

## 1. Create the table and the access policy

In CloudFormation, region N. Virginia, create a stack from `infra/users-table.yaml`. Leave the table name as `travel-site-users` unless you want another name. The table uses on-demand billing. The stack also creates a managed policy that can only read and write that one table.

Or, in the console, create a table with partition key `emailKey` (string), on-demand capacity, and encryption left at the AWS default. Then create a policy that allows only `GetItem`, `PutItem`, `UpdateItem`, `Scan`, and `DescribeTable` on that table's ARN.

## 2. Let the Amplify compute role use the table

The live site must use the Amplify Hosting compute role, not an access key.

1. In the Amplify console, open the app, then App settings, then IAM roles. Note the compute role. If none is set, create or choose one for server-side rendering.
2. Attach the managed policy from the stack to that compute role.
3. Do not create an access key for this.

## 3. Copy the current accounts

On the owner's computer, from the project folder, with `.env.local` already holding the Google settings:

```bash
USERS_TABLE=travel-site-users AWS_REGION=us-east-1 node --env-file=.env.local scripts/migrate-users-to-dynamodb.cjs
```

That is a dry run. It prints counts only. If the counts look right:

```bash
USERS_TABLE=travel-site-users AWS_REGION=us-east-1 node --env-file=.env.local scripts/migrate-users-to-dynamodb.cjs --apply
```

The script inserts an account only when the table does not already have that email. It never changes or deletes a sheet row. Running it again is safe. It does not overwrite an account that is already in the table.

## 4. Point the site at the table

In the Amplify console, add environment variable `USERS_TABLE` with the table name. Add `AWS_REGION` as `us-east-1` if it is not already present. Redeploy. The build copies those two names into the server settings.

After the deploy, sign in and open `/admin/users`. The list should match the accounts that were copied.

## 5. Leave the Users tab alone for now

The sheet still has the old rows, including password hashes. Removing that tab is a separate decision, after the table has been in use and a sign-in has been checked. Until then the tab is the fallback if `USERS_TABLE` is removed and the site is redeployed. New accounts created after the switch live only in the table, so a fallback would miss them.

## Session versions

A password change, a forced password change, and an admin reset or expiry bump a session version. Other sessions for that account end on the next check. The session that changed its own password refreshes and stays signed in.

DynamoDB stores `sessionVersion` on each account. The sheet backend uses a `sessionVersion` column only if that column is already in the Users tab. The site will not add the column, because rewriting the header row can shift older account rows. Without the column, sheet sessions keep working as they did before: a password change does not end other sessions. To get that on the sheet, add a `sessionVersion` header by hand and put `0` in each existing row. Do not let the site rewrite the header.
