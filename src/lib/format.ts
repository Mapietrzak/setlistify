/** A yyyy-MM-dd date in the user's own style, such as "19 Oct 2023". */
export function formatDate(isoDate: string, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' });
}

export function countLabel(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function placeName(venue: { city: string; country: string }): string {
  return [venue.city, venue.country].filter(Boolean).join(', ');
}

export function dateRange(first: string, last: string): string {
  return first === last ? formatDate(first) : `${formatDate(first)} to ${formatDate(last)}`;
}
