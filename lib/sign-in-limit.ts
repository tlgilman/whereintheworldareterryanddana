// Failed sign-ins are counted per email address, in this server's memory. After MAX_FAILURES within WINDOW_MS, the
// address is refused without its password being checked, until the oldest of those failures is WINDOW_MS old. That
// leaves anyone guessing about 5 tries every 15 minutes.
//
// Amplify can run more than one server at a time, and each keeps its own count. For a site with a handful of
// accounts that is still plenty. The count is kept for any address, whether or not it has an account, so being
// refused says nothing about who has one.

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const MAX_ADDRESSES = 1000;

// Each address's recent failure times, oldest first. The map itself is ordered by each address's latest failure, so
// when it grows too large the addresses that failed longest ago are forgotten first.
const failures = new Map<string, number[]>();

const keyFor = (email: string) => email.trim().toLowerCase();

function recentFailures(key: string, now: number): number[] {
  return (failures.get(key) ?? []).filter((at) => now - at < WINDOW_MS);
}

/** How many minutes this address must wait before its next try, or 0 if it may try now. */
export function signInWaitMinutes(email: string, now = Date.now()): number {
  const recent = recentFailures(keyFor(email), now);
  if (recent.length < MAX_FAILURES) return 0;
  const freeAt = recent[recent.length - MAX_FAILURES] + WINDOW_MS;
  return Math.max(1, Math.ceil((freeAt - now) / 60_000));
}

export function recordFailedSignIn(email: string, now = Date.now()): void {
  const key = keyFor(email);
  const recent = recentFailures(key, now);
  recent.push(now);
  failures.delete(key);
  failures.set(key, recent);
  while (failures.size > MAX_ADDRESSES) {
    const oldest = failures.keys().next().value;
    if (oldest === undefined) break;
    failures.delete(oldest);
  }
}

/** A correct password wipes the address's count. */
export function clearFailedSignIns(email: string): void {
  failures.delete(keyFor(email));
}
