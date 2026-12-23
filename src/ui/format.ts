import type { RoleInCharge } from '../core/model';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const AGE_SCALE_DAYS = 7;

/** Plain age: "5 min", "2 h", "1 d 3 h", "6 d". Hours are only shown while the age is under three days. */
export function ageLabel(iso: string | null | undefined, now: Date): string {
  if (!iso) return 'no date';
  const ms = Math.max(0, now.getTime() - new Date(iso).getTime());
  if (ms < MIN) return 'now';
  if (ms < HOUR) return `${Math.floor(ms / MIN)} min`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h`;
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / HOUR);
  return d < 3 && h > 0 ? `${d} d ${h} h` : `${d} d`;
}

/** 0 to 1 along the seven-day age ruler. Older than seven days pins to 1. */
export function ageFraction(iso: string | null | undefined, now: Date): number {
  if (!iso) return 0;
  return Math.min(1, Math.max(0, (now.getTime() - new Date(iso).getTime()) / (AGE_SCALE_DAYS * DAY)));
}

export const repoName = (repoId: string): string => repoId.split('/')[1] ?? repoId;

export const agentFirstName = (role: RoleInCharge | null): string | null => (role ? role.split(' ')[0]! : null);

export const pad2 = (n: number): string => String(n).padStart(2, '0');

export function clockTime(iso: string | null | undefined): string {
  if (!iso) return 'unknown';
  const d = new Date(iso);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
}
