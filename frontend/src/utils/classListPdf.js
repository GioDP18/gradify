/**
 * Reads the registrar's "Class List" (the PDF an instructor downloads for a subject and section)
 * into a class and its students.
 *
 * `parseClassList` is a pure function over the page's text, already grouped into rows of cells
 * (services/pdfText.js does that), so it can be tested without a PDF:
 *
 *   ["Subject:", "2CCIT IT233 - Object Oriented Programming", "Instructor:", "…"]
 *   ["Section:", "2A", "Lec. Time:", …]
 *   ["ID No.", "NAME", "MAJOR", "LEVEL"]
 *   ["1", "2025-25637", "ABUDA, RAMISSES O.", "CC BSIT", "2"]
 *
 * The list does not say the school year or semester; they are taken from the file's name when it
 * has them ("…-for-AY-2026-2027-SEM-1-Class-List.pdf"). Everything found is shown to the
 * instructor to check before anything is created.
 */

import { SCHEDULE_FIELDS } from './classSchedule.js';

const STUDENT_NUMBER = /^(?=.*\d)[A-Z0-9]{2,}(-[A-Z0-9]+)+$/i;
const SEMESTERS = { 1: 'FIRST', 2: 'SECOND', 3: 'SUMMER', S: 'SUMMER' };

/** "DELA PEÑA" → "Dela Peña", "JE-AN" → "Je-An", "MA. CHRISTINA" → "Ma. Christina". */
export function titleCase(text) {
  return String(text ?? '').toLocaleLowerCase().replace(/(^|[\s\-'’.])(\p{L})/gu, (_, before, letter) => before + letter.toLocaleUpperCase());
}

/**
 * "DELA PEÑA, HANNAH BETTY G." → { lastName: 'Dela Peña', firstName: 'Hannah Betty', middleName: 'G' }.
 * A single letter at the end of the given names is the middle initial. Returns null when the
 * text is not "Last name, Given names".
 */
export function parseName(text) {
  const clean = String(text ?? '').replace(/\*/g, ' ').replace(/\s+/g, ' ').trim();
  const comma = clean.indexOf(',');
  if (comma < 1) return null;
  const lastName = clean.slice(0, comma).trim();
  const given = clean.slice(comma + 1).trim().split(' ').filter(Boolean);
  if (!lastName || given.length === 0) return null;
  let middleName = '';
  if (given.length > 1 && /^\p{L}\.?$/u.test(given[given.length - 1])) middleName = given.pop().replace('.', '').toLocaleUpperCase();
  return { lastName: titleCase(lastName), firstName: titleCase(given.join(' ')), middleName };
}

/** The cell after the one that reads `label` ("Subject:" → "2CCIT IT233 - …"), or ''. A label and its value may share a cell. */
function valueAfter(rows, label) {
  const wanted = label.toLowerCase();
  for (const row of rows) {
    for (let i = 0; i < row.length; i += 1) {
      const cell = row[i].trim();
      const lower = cell.toLowerCase();
      if (lower === wanted) {
        const next = row[i + 1]?.trim() ?? '';
        return next.endsWith(':') ? '' : next; // the next cell is another label: this one is empty
      }
      if (lower.startsWith(wanted) && cell.length > wanted.length) return cell.slice(wanted.length).trim();
    }
  }
  return '';
}

/** School year and semester from the file name, e.g. "…AY-2026-2027-SEM-1…". */
export function termFromFileName(fileName) {
  const name = String(fileName ?? '');
  const year = /AY[\s_-]*(\d{4})[\s_-]+(\d{4})/i.exec(name);
  const sem = /SEM(?:ESTER)?[\s_-]*([123S])(?![a-z0-9])/i.exec(name);
  return {
    schoolYear: year && Number(year[2]) === Number(year[1]) + 1 ? `${year[1]}-${year[2]}` : '',
    semester: sem ? SEMESTERS[sem[1].toUpperCase()] : '',
  };
}

/**
 * @param {string[][]} rows the PDF's text, one array of cells per printed line, top to bottom
 * @param {string} fileName the uploaded file's name
 * @returns {{ subjectCode, subjectTitle, section, schoolYear, semester, course, lecTime, lecDay, lecRoom, lecBuilding, labTime, labDay, labRoom, labBuilding, students: object[], unread: string[] }}
 *   the schedule values are '' where the list leaves them empty
 *   students: { studentNumber, lastName, firstName, middleName, course, yearLevel, unconfirmed }
 *   unread: lines that look like a student but could not be read (shown to the instructor)
 */
export function parseClassList(rows, fileName = '') {
  const lines = (rows ?? []).map((row) => row.map((cell) => String(cell ?? '').trim()).filter(Boolean)).filter((row) => row.length);

  // "2CCIT IT233 - Object Oriented Programming": the subject code is the last word before the dash.
  const subject = valueAfter(lines, 'Subject:');
  const dash = subject.search(/\s[-–—]\s/);
  const codePart = (dash === -1 ? subject : subject.slice(0, dash)).trim();
  const subjectTitle = dash === -1 ? '' : subject.slice(dash).replace(/^\s[-–—]\s/, '').trim();
  const subjectCode = codePart.split(/\s+/).pop() ?? '';
  const section = valueAfter(lines, 'Section:');
  // "Lec. Time: 2:00-4:00", "Lab. Room: CLab 1" and so on; an empty one stays ''.
  const schedule = Object.fromEntries(SCHEDULE_FIELDS.map((field) => [field.name, valueAfter(lines, field.printed)]));

  const students = [];
  const unread = [];
  for (const row of lines) {
    const at = row.findIndex((cell) => STUDENT_NUMBER.test(cell));
    if (at === -1 || at > 1) continue; // a student line starts with its number in the list, then the ID number
    const rest = row.slice(at + 1);
    const name = parseName(rest[0]);
    const level = rest.length > 1 && /^\d$/.test(rest[rest.length - 1]) ? Number(rest[rest.length - 1]) : null;
    const major = rest.slice(1, level === null ? rest.length : -1).join(' ').trim();
    if (!name || level === null) {
      unread.push(row.join(' '));
      continue;
    }
    students.push({ studentNumber: row[at].toUpperCase(), ...name, course: major.toUpperCase(), yearLevel: level, unconfirmed: /\*\*/.test(rest[0]) });
  }

  // The course most of the list has (one class is normally one program).
  const tally = new Map();
  for (const s of students) if (s.course) tally.set(s.course, (tally.get(s.course) ?? 0) + 1);
  const course = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';

  return { subjectCode: subjectCode.toUpperCase(), subjectTitle, section: section.toUpperCase(), ...termFromFileName(fileName), course, ...schedule, students, unread };
}
