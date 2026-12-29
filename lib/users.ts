import { User } from "@/app/types/User";
import {
  createUser as sheetCreateUser,
  getUserByEmail as sheetGetUserByEmail,
  getUsers as sheetGetUsers,
  invalidateUsersCache as sheetInvalidateUsersCache,
  updateUser as sheetUpdateUser,
} from "@/lib/google-sheets";
import { dynamoCreateUser, dynamoGetUsers, dynamoUpdateUser, usersTableEnabled } from "@/lib/users-dynamodb";

// The account list. USERS_TABLE unset: the Users tab, exactly as before. USERS_TABLE set: DynamoDB.
// Either way this server remembers the list for 15 seconds.

let cache: { data: User[]; timestamp: number } | null = null;
const CACHE_MS = 15 * 1000;

export const invalidateUsersCache = () => {
  cache = null;
  sheetInvalidateUsersCache();
};

export async function getUsers(): Promise<User[]> {
  if (!usersTableEnabled()) return sheetGetUsers();
  const now = Date.now();
  if (cache && now - cache.timestamp < CACHE_MS) return cache.data;
  const data = await dynamoGetUsers();
  cache = { data, timestamp: Date.now() };
  return data;
}

export async function getUserByEmail(email: string): Promise<User | null> {
  if (!usersTableEnabled()) return sheetGetUserByEmail(email);
  // A single-account read still goes through the short list cache, so a burst of session checks
  // does not become a burst of table reads. Callers that must see a fresh row clear the cache first.
  const users = await getUsers();
  return users.find((user) => user.email.toLowerCase() === email.toLowerCase()) || null;
}

export async function createUser(user: Omit<User, "createdAt" | "updatedAt">): Promise<User> {
  const created = usersTableEnabled() ? await dynamoCreateUser(user) : await sheetCreateUser(user);
  invalidateUsersCache();
  return created;
}

export async function updateUser(email: string, updates: Partial<User>): Promise<User | null> {
  const updated = usersTableEnabled() ? await dynamoUpdateUser(email, updates) : await sheetUpdateUser(email, updates);
  invalidateUsersCache();
  return updated;
}

export { usersTableEnabled };
