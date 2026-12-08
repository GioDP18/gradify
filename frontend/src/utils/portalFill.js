import { formatGrade } from './format';

/**
 * Sending grades to the Gradify Portal Helper, the browser add-on that types them into the
 * university portal. Gradify only hands the grades over; the helper keeps them in this browser.
 */
export const HELPER_DOWNLOAD = '/gradify-portal-helper.zip';

export const VALUE_KINDS = [
  { value: 'grade', label: 'Grade', example: '1.5', sentAs: 'Grade (1.0 to 5.0)' },
  { value: 'percentage', label: 'Percentage', example: '87.50', sentAs: 'Percentage' },
  { value: 'rounded', label: 'Rounded percentage', example: '88', sentAs: 'Rounded percentage' },
];

/** What goes in one student's box; '' when there is nothing to write for them. */
export function portalValue(row, kind, withMarks) {
  if (!row.current) return '';
  if (row.completionStatus === 'INCOMPLETE') return withMarks ? 'INC' : '';
  if (row.completionStatus === 'DROPPED') return withMarks ? 'DRP' : '';
  if (row.completionStatus === 'NOT_COMPUTABLE') return '';
  // A lapsed INC has a grade but no percentage, so it is always sent as its grade.
  if (kind === 'grade' || row.completionStatus === 'INC_LAPSED') return row.grade === null || row.grade === undefined ? '' : formatGrade(row.grade);
  if (row.percentage === null || row.percentage === undefined) return '';
  if (kind === 'rounded') return String(row.roundedPercent ?? Math.round(row.percentage));
  return Number(row.percentage).toFixed(2);
}

export function buildPortalGrades({ rows, kind, withMarks, classLabel, period, periodLabel }) {
  return {
    classLabel,
    period,
    periodLabel,
    valueLabel: VALUE_KINDS.find((k) => k.value === kind).sentAs,
    students: rows.map((row) => ({ studentNumber: row.studentNumber, name: row.fullName, value: portalValue(row, kind, withMarks) })),
  };
}

/** The helper marks every Gradify page it is installed for. */
export const helperInstalled = () => Boolean(document.documentElement.dataset.gradifyHelper);

/** Hands the grades to the helper. Resolves true once it has stored them, false when it did not answer. */
export function sendToHelper(payload, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const finish = (ok) => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      resolve(ok);
    };
    function onMessage(event) {
      const message = event.data;
      if (event.origin !== window.location.origin || message?.source !== 'gradify-helper' || message.type !== 'GRADIFY_PORTAL_GRADES_RESULT' || message.id !== id) return;
      finish(Boolean(message.ok));
    }
    const timer = setTimeout(() => finish(false), timeoutMs);
    window.addEventListener('message', onMessage);
    window.postMessage({ source: 'gradify', type: 'GRADIFY_PORTAL_GRADES', id, payload }, window.location.origin);
  });
}
