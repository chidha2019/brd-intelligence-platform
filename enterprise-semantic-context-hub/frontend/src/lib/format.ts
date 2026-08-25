import { format, formatDistanceToNowStrict, isValid, parseISO } from 'date-fns';

export function formatNumber(value: number | null | undefined): string {
  return new Intl.NumberFormat('en-US').format(value ?? 0);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not recorded';
  const date = parseISO(value);
  return isValid(date) ? format(date, 'MMM d, yyyy · HH:mm:ss') : value;
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return 'Never';
  const date = parseISO(value);
  return isValid(date) ? `${formatDistanceToNowStrict(date)} ago` : value;
}

export function titleCase(value: string | null | undefined): string {
  if (!value) return 'Unknown';
  return value
    .toLowerCase()
    .split(/[_-]/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function percentage(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${Math.round(value * 100)}%`;
}

