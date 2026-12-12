export function cleanUsername(value: unknown) {
  if (typeof value !== 'string') return '';
  const match = value.replace(/^@/, '').trim().match(/[A-Za-z0-9_]{1,32}/);
  return match ? match[0] : '';
}

export function cleanRemiliaUsername(value: unknown) {
  if (typeof value !== 'string') return '';
  const candidate = value.trim().replace(/^[@~]+/, '');
  return /^[A-Za-z0-9_.-]{1,64}$/.test(candidate) ? candidate : '';
}

export function cleanExactXHandle(value: unknown) {
  if (typeof value !== 'string') return '';
  const candidate = value.trim().replace(/^@/, '');
  return /^[A-Za-z0-9_]{1,15}$/.test(candidate) ? candidate : '';
}

type PokeError = { error?: unknown; message?: unknown; reason?: unknown; code?: unknown };

export function isExplicitPokeCooldownResponse(response?: {
  authRequired?: boolean;
  error?: unknown;
  code?: unknown;
  data?: PokeError & { data?: PokeError };
}) {
  if (!response || response.authRequired) return false;
  if (response.code === 'poke_cooldown') return true;
  const data = response?.data || {};
  const nested = data?.data || {};
  const fields = [
    response?.error,
    data?.error,
    data?.message,
    data?.reason,
    data?.code,
    nested?.error,
    nested?.message,
    nested?.reason,
    nested?.code,
  ];
  return fields.some(isExplicitPokeCooldownText);
}

function isExplicitPokeCooldownText(value: unknown) {
  const text = String(value || '');
  return /already\s+poked|poke(?:\s+is)?\s+on\s+cool\s*down|poke\s+cool\s*down|cool\s*down/i.test(text)
    || /try again(?:\s+\w+){0,4}\s+to\s+poke/i.test(text)
    || /try again(?:\s+\w+){0,4}\s+(?:after|when|once)(?:\s+\w+){0,4}\s+cool\s*down/i.test(text);
}
