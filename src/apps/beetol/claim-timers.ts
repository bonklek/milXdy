import type { NormalizedOfficialBeetleUser } from './official-beetle-reads';

export const CHEESE_RESET_ZONE = 'America/Los_Angeles';
const pacific = new Intl.DateTimeFormat('en-US', { timeZone: CHEESE_RESET_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
function localParts(timestamp: number): Record<string, number> {
  return Object.fromEntries(pacific.formatToParts(timestamp).filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
}
function resetOnDate(year: number, month: number, day: number): number {
  const target = Date.UTC(year, month - 1, day, 17);
  let guess = target;
  for (let attempt = 0; attempt < 3; attempt++) {
    const p = localParts(guess);
    guess += target - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  return guess;
}
/** Calendar days in Pacific time, including 23/25-hour daylight-saving days. */
export function nextCheeseReset(now = Date.now()): number {
  const p = localParts(now);
  const today = resetOnDate(p.year, p.month, p.day);
  if (today > now) return today;
  const tomorrow = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  return resetOnDate(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate());
}
export type ClaimTimer = { label: string; value: string; detail: string; source: 'api' | 'schedule' | 'unknown' };
export function formatClaimCountdown(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
}
export function claimTimer(user: NormalizedOfficialBeetleUser | null, action: 'claimUBC' | 'catchBeetle', now = Date.now(), fetchedAt = now): ClaimTimer {
  const label = action === 'claimUBC' ? 'Cheese claim' : 'Beetle claim';
  const expiry = user?.cooldownExpiresAt?.[action];
  const remaining = user?.cooldowns?.[action];
  const milliseconds = typeof expiry === 'number' && Number.isFinite(expiry) ? Math.max(0, expiry - now)
    : typeof remaining === 'number' && Number.isFinite(remaining) ? Math.max(0, remaining - (now - fetchedAt)) : null;
  if (milliseconds !== null) return { label, value: milliseconds > 0 ? formatClaimCountdown(milliseconds) : 'Available now', detail: 'From RemiliaNET · refreshes every minute', source: 'api' };
  if (action === 'claimUBC') return { label: 'Next cheese reset', value: formatClaimCountdown(nextCheeseReset(now) - now), detail: 'Daily at 5 p.m. Pacific · schedule, not claim eligibility', source: 'schedule' };
  return { label, value: user ? 'Not provided' : 'Sign in to view', detail: user ? 'The API did not return a Beetle claim cooldown.' : 'Connect RemiliaNET to load your claim status.', source: 'unknown' };
}
