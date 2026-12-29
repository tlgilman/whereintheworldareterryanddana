import { User } from "@/app/types/User";
import { dynamoCreateUser, dynamoGetUsers, dynamoUpdateUser, usersTableEnabled } from "@/lib/users-dynamodb";

// Accounts live only in the DynamoDB table named by USERS_TABLE. This server remembers the list
// for 15 seconds. If the setting is missing, every account read or write fails closed: the site
// must not fall back to the sheet, which would recreate an empty Users tab.

let cache: { data: User[]; timestamp: number } | null = null;
const CACHE_MS = 15 * 1000;

export class UsersTableMissingError extends Error {
  constructor() {
    super("USERS_TABLE is not set");
    this.name = "UsersTableMissingError";
  }
}

const requireUsersTable = () => {
  if (usersTableEnabled()) return;
  console.error("USERS_TABLE is not set, so accounts cannot be read or written.");
  throw new UsersTableMissingError();
};

export const invalidateUsersCache = () => {
  cache = null;
};

export async function getUsers(): Promise<User[]> {
  requireUsersTable();
  const now = Date.now();
  if (cache && now - cache.timestamp < CACHE_MS) return cache.data;
  const data = await dynamoGetUsers();
  cache = { data, timestamp: Date.now() };
  return data;
}

export async function getUserByEmail(email: string): Promise<User | null> {
  // A single-account read still goes through the short list cache, so a burst of session checks
  // does not become a burst of table reads. Callers that must see a fresh row clear the cache first.
  const users = await getUsers();
  return users.find((user) => user.email.toLowerCase() === email.toLowerCase()) || null;
}

export async function createUser(user: Omit<User, "createdAt" | "updatedAt">): Promise<User> {
  requireUsersTable();
  const created = await dynamoCreateUser(user);
  invalidateUsersCache();
  return created;
}

export async function updateUser(email: string, updates: Partial<User>): Promise<User | null> {
  requireUsersTable();
  const updated = await dynamoUpdateUser(email, updates);
  invalidateUsersCache();
  return updated;
}

export { usersTableEnabled };
