import { describe, expect, it } from 'vitest';
import { canShowPokeSignInHint } from './poke-sign-in-hint';
const profile = { twitterHandle: 'member', remiliaUsername: 'member.remilia' };
describe('inert poke sign-in hint', () => {
  it('requires an authentication failure and an exact public Remilia profile', () => {
    expect(canShowPokeSignInHint(true, profile, 'MEMBER')).toBe(true);
    expect(canShowPokeSignInHint(false, profile, 'member')).toBe(false);
    expect(canShowPokeSignInHint(true, undefined, 'member')).toBe(false);
    expect(canShowPokeSignInHint(true, profile, 'someone_else')).toBe(false);
    expect(canShowPokeSignInHint(true, { twitterHandle: 'member' }, 'member')).toBe(false);
    expect(canShowPokeSignInHint(true, { ...profile, remiliaUsername: 'invalid name' }, 'member')).toBe(false);
  });
});
