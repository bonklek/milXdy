export function fmtMs(ms: number | null) {
  if (ms === null || Number.isNaN(ms)) return '--';
  if (ms <= 0) return 'Available now';
  const seconds = Math.ceil(ms / 1000);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function normalizeCooldownMs(value: unknown): number {
  if (value == null || value === false) return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return 0;
    if (value > 1000000000000) return Math.max(0, value - Date.now());
    return value < 1000 ? value * 1000 : value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 0;
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric)) return normalizeCooldownMs(numeric);
    const colonMatch = trimmed.match(/\b(?:(\d+):)?([0-5]?\d):([0-5]\d)\b/);
    if (colonMatch) {
      const hours = Number(colonMatch[1] || 0);
      const minutes = Number(colonMatch[2] || 0);
      const seconds = Number(colonMatch[3] || 0);
      return ((hours * 60 + minutes) * 60 + seconds) * 1000;
    }
    const match = trimmed.match(/(?:(\d+)\s*d)?\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?/i);
    if (match && match[0].trim()) {
      const days = Number(match[1] || 0);
      const hours = Number(match[2] || 0);
      const minutes = Number(match[3] || 0);
      const seconds = Number(match[4] || 0);
      return (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
    }
    const timestamp = Date.parse(trimmed);
    if (Number.isFinite(timestamp) && timestamp > Date.now()) return timestamp - Date.now();
  }
  return 0;
}

export function firstFiniteNumber(values: unknown[]) {
  for (const value of values) {
    if (value == null || value === '' || typeof value === 'boolean') continue;
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return null;
}

export function firstBoolean(values: unknown[]) {
  for (const value of values) {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number' && Number.isFinite(value) && (value === 0 || value === 1)) return Boolean(value);
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (['true', 'yes', 'ready', 'available', 'enabled', '1'].includes(normalized)) return true;
      if (['false', 'no', 'not_ready', 'not ready', 'unavailable', 'disabled', '0'].includes(normalized)) return false;
    }
  }
  return null;
}

export function isCooldownMessage(message: unknown) {
  return /cool\s*down|try again|not ready|wait/i.test(String(message || ''));
}
