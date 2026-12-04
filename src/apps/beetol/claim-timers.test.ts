import { describe, expect, it } from 'vitest';
import { claimTimer, nextCheeseReset } from './claim-timers';
import { normalizeOfficialBeetleSnapshot } from './official-beetle-reads';
const time = (iso: string) => Date.parse(iso);
describe('Pacific daily cheese schedule', () => {
  it.each([
    ['2026-07-10T23:59:59Z', '2026-07-11T00:00:00Z'],
    ['2026-01-10T23:59:59Z', '2026-01-11T01:00:00Z'],
    ['2026-07-11T00:00:00Z', '2026-07-12T00:00:00Z'],
    ['2026-03-08T01:00:00Z', '2026-03-09T00:00:00Z'],
    ['2026-11-01T00:00:00Z', '2026-11-02T01:00:00Z'],
    ['2026-12-31T23:00:00Z', '2027-01-01T01:00:00Z'],
  ])('maps %s to the next 5 p.m. Pacific reset', (now, expected) => {
    expect(nextCheeseReset(time(now))).toBe(time(expected));
  });
  it('labels a schedule fallback without inventing eligibility or a beetle cooldown', () => {
    const now = time('2026-07-10T23:00:00Z');
    expect(claimTimer(null, 'claimUBC', now)).toMatchObject({ label: 'Next cheese reset', value: '01:00:00', source: 'schedule' });
    const user = normalizeOfficialBeetleSnapshot({}, {}, { now }).user;
    expect(claimTimer(user, 'catchBeetle', now)).toMatchObject({ value: 'Not provided', source: 'unknown' });
  });
  it('prefers API deadlines and counts down without resetting on each render', () => {
    const now = time('2026-07-10T23:00:00Z');
    const user = normalizeOfficialBeetleSnapshot({ cooldowns: { claim_cheese: { remaining_seconds: 90 }, claim_beetle: { next_allowed_at: (now + 120_000) / 1000 } } }, {}, { now }).user;
    expect(claimTimer(user, 'claimUBC', now + 30_000, now)).toMatchObject({ label: 'Cheese claim', value: '00:01:00', source: 'api' });
    expect(claimTimer(user, 'catchBeetle', now + 60_000, now)).toMatchObject({ value: '00:01:00', source: 'api' });
    expect(claimTimer(user, 'catchBeetle', now + 120_000, now).value).toBe('Available now');
  });
  it('keeps sub-second API values in milliseconds and respects explicit readiness', () => {
    const now = Date.now();
    const user = normalizeOfficialBeetleSnapshot({ cooldowns: { claimUBC: { remaining_ms: 500 }, catch_beetle: 0 } }, {}, { now }).user;
    expect(claimTimer(user, 'claimUBC', now, now).value).toBe('00:00:01');
    expect(claimTimer(user, 'claimUBC', now + 500, now).value).toBe('Available now');
    expect(claimTimer(user, 'catchBeetle', now).value).toBe('Available now');
  });
});
