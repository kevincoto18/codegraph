/** Text helpers. `value.normalize()` is the string method, not `normalize` below. */
export function slugify(value: string): string {
  return normalize(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function normalize(value: string): string {
  return value.normalize('NFKD').toLowerCase();
}

export default function truncate(value: string, length = 20): string {
  return value.length <= length ? value : `${value.slice(0, length - 1)}…`;
}
