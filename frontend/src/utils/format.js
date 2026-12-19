/**
 * Display formatting only. These never feed back into any grade computation —
 * official values (and their rounding) come from the backend grading engine.
 */
export function formatPercent(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const fixed = Number(value).toFixed(digits);
  return `${fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed}%`;
}

/** Official grades are stored with one decimal by the engine; show them as "2.1", "1.0". */
export function formatGrade(value) {
  return value === null || value === undefined ? '—' : Number(value).toFixed(1);
}

/** Percentages from the engine are full precision; display with 2 decimals. */
export function formatPercentFixed(value) {
  return value === null || value === undefined ? '—' : `${Number(value).toFixed(2)}%`;
}

/** "2026-09-01" → "Tue, Sep 1, 2026" (calendar date, no time-zone shift). */
export function formatDateOnly(value, options = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) {
  if (!value) return '—';
  return new Date(`${value}T00:00:00Z`).toLocaleDateString('en-PH', { ...options, timeZone: 'UTC' });
}

/** Today's date in Philippine time as "YYYY-MM-DD". */
export function todayDateOnly() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const ROMAN_SUFFIX = /^(II|III|IV|V|VI|VII|VIII|IX)$/;

/**
 * A name as it should be shown: "DELA CRUZ" → "Dela Cruz", "JUAN PAULO" → "Juan Paulo".
 * Class lists arrive in capital letters. Only a name written all in capitals (or all in small
 * letters) is changed: one typed with mixed case, such as "McArthur" or "de la Cruz", is kept
 * exactly. Display only: the stored name is never changed.
 */
export function titleCaseName(name) {
  if (typeof name !== 'string' || !name) return name;
  if (name !== name.toLocaleUpperCase() && name !== name.toLocaleLowerCase()) return name;
  return name
    .split(/(\s+)/)
    .map((word) => (ROMAN_SUFFIX.test(word.toUpperCase()) ? word.toUpperCase() : word.toLocaleLowerCase().replace(/(^|[-'’.(])(\p{L})/gu, (_, before, letter) => before + letter.toLocaleUpperCase())))
    .join('');
}
