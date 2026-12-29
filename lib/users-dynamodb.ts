import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { User } from "@/app/types/User";
import { readSessionVersion } from "@/lib/session-version";

// Accounts live in one DynamoDB table when USERS_TABLE is set. Credentials come from the default chain:
// on Amplify that is the hosting compute role. This file never reads an access key from the site's settings.

const tableName = () => process.env.USERS_TABLE?.trim() || "";

export const usersTableEnabled = () => Boolean(tableName());

let doc: DynamoDBDocumentClient | undefined;
const client = () => {
  if (!doc) {
    const endpoint = process.env.AWS_ENDPOINT_URL_DYNAMODB || process.env.DYNAMODB_ENDPOINT;
    doc = DynamoDBDocumentClient.from(
      new DynamoDBClient({
        // Amplify Hosting will not store a setting whose name starts with AWS_, so the
        // region defaults here. USERS_TABLE_REGION overrides it when the table is elsewhere.
        region: process.env.USERS_TABLE_REGION?.trim() || "us-east-1",
        ...(endpoint ? { endpoint } : {}),
      }),
      { marshallOptions: { removeUndefinedValues: true } },
    );
  }
  return doc;
};

const keyFor = (email: string) => email.trim().toLowerCase();

const fromItem = (item: Record<string, unknown>): User => ({
  id: String(item.id ?? ""),
  name: String(item.name ?? ""),
  email: String(item.email ?? ""),
  password: item.password == null ? undefined : String(item.password),
  role: (item.role as User["role"]) || "user",
  mustChangePassword: item.mustChangePassword === true || String(item.mustChangePassword).toLowerCase() === "true",
  sessionVersion: readSessionVersion(item.sessionVersion),
  createdAt: item.createdAt == null ? undefined : String(item.createdAt),
  updatedAt: item.updatedAt == null ? undefined : String(item.updatedAt),
});

export async function dynamoGetUsers(): Promise<User[]> {
  const users: User[] = [];
  let start: Record<string, unknown> | undefined;
  do {
    const page = await client().send(new ScanCommand({ TableName: tableName(), ExclusiveStartKey: start }));
    for (const item of page.Items ?? []) users.push(fromItem(item));
    start = page.LastEvaluatedKey;
  } while (start);
  return users;
}

export async function dynamoGetUserByEmail(email: string): Promise<User | null> {
  const got = await client().send(new GetCommand({ TableName: tableName(), Key: { emailKey: keyFor(email) } }));
  return got.Item ? fromItem(got.Item) : null;
}

export async function dynamoCreateUser(user: Omit<User, "createdAt" | "updatedAt">): Promise<User> {
  const timestamp = new Date().toISOString();
  const newUser: User = {
    ...user,
    email: user.email.trim(),
    mustChangePassword: user.mustChangePassword ?? true,
    sessionVersion: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await client().send(
    new PutCommand({
      TableName: tableName(),
      Item: {
        emailKey: keyFor(newUser.email),
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        password: newUser.password || "",
        role: newUser.role,
        mustChangePassword: Boolean(newUser.mustChangePassword),
        sessionVersion: 0,
        createdAt: newUser.createdAt,
        updatedAt: newUser.updatedAt,
      },
      ConditionExpression: "attribute_not_exists(emailKey)",
    }),
  );
  return newUser;
}

export async function dynamoUpdateUser(email: string, updates: Partial<User>): Promise<User | null> {
  const current = await dynamoGetUserByEmail(email);
  if (!current) return null;

  const names: Record<string, string> = { "#updatedAt": "updatedAt" };
  const values: Record<string, unknown> = { ":updatedAt": new Date().toISOString() };
  const sets = ["#updatedAt = :updatedAt"];

  const assign = (field: string, value: unknown) => {
    names[`#${field}`] = field;
    values[`:${field}`] = value;
    sets.push(`#${field} = :${field}`);
  };

  if (typeof updates.name === "string") assign("name", updates.name);
  if (typeof updates.password === "string") assign("password", updates.password);
  if (typeof updates.role === "string") assign("role", updates.role);
  if (typeof updates.mustChangePassword === "boolean") assign("mustChangePassword", updates.mustChangePassword);

  const bump = updates.password !== undefined || updates.mustChangePassword === true;
  if (bump) assign("sessionVersion", readSessionVersion(current.sessionVersion) + 1);

  const updated = await client().send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { emailKey: keyFor(email) },
      UpdateExpression: `SET ${sets.join(", ")}`,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ConditionExpression: "attribute_exists(emailKey)",
      ReturnValues: "ALL_NEW",
    }),
  );
  return updated.Attributes ? fromItem(updated.Attributes) : null;
}
