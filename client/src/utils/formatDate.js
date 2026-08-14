/**
 * Date formatting utilities for the Performance Evaluation module (client-side).
 *
 * All dates are formatted in the timezone specified by `VITE_TIMEZONE`
 * (defaults to 'Asia/Manila' if not set).
 *
 * Output formats:
 *   formatDate     → MMM-DD-YYYY                  e.g. Jun-15-2026
 *   formatDateTime → MMM-DD-YYYY at h:mm AM/PM    e.g. Jun-15-2026 at 2:30 PM
 *
 * Requirements: 9.1, 9.2, 9.4
 */

const getTimeZone = () => import.meta.env.VITE_TIMEZONE || 'Asia/Manila';

/**
 * Formats a date as `MMM-DD-YYYY`.
 *
 * @param {Date|string|number|null|undefined} date - The date to format.
 * @returns {string} Formatted date string, or `''` for null/undefined input.
 *
 * @example
 * formatDate(new Date('2026-06-15')) // 'Jun-15-2026'
 * formatDate(new Date('2026-06-05')) // 'Jun-05-2026'
 * formatDate(null)                   // ''
 */
export function formatDate(date) {
  if (date == null) return '';

  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';

  const timeZone = getTimeZone();

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });

  // Parts from Intl.DateTimeFormat look like: { month: 'Jun', day: '05', year: '2026' }
  const parts = formatter.formatToParts(d).reduce((acc, part) => {
    if (part.type !== 'literal') acc[part.type] = part.value;
    return acc;
  }, {});

  // month abbreviation is already title-cased (e.g. 'Jun') by en-US locale
  // day is already zero-padded to 2 digits by the '2-digit' option
  return `${parts.month}-${parts.day}-${parts.year}`;
}

/**
 * Formats a date as `MMM-DD-YYYY at h:mm AM/PM`.
 *
 * @param {Date|string|number|null|undefined} date - The date to format.
 * @returns {string} Formatted datetime string, or `''` for null/undefined input.
 *
 * @example
 * formatDateTime(new Date('2026-06-15T14:30:00')) // 'Jun-15-2026 at 2:30 PM'
 * formatDateTime(null)                             // ''
 */
export function formatDateTime(date) {
  if (date == null) return '';

  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';

  const timeZone = getTimeZone();

  const datePart = formatDate(d);

  const timeParts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(d).reduce((acc, part) => {
    if (part.type !== 'literal') acc[part.type] = part.value;
    return acc;
  }, {});

  // hour is already without leading zero for 12-hour format (e.g. '2', not '02')
  // minute is zero-padded to 2 digits by '2-digit' option (e.g. '05')
  // dayPeriod is 'AM' or 'PM'
  return `${datePart} at ${timeParts.hour}:${timeParts.minute} ${timeParts.dayPeriod}`;
}
