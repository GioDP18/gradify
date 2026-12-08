/**
 * When and where a class meets, as printed on the registrar's class list. Every field is
 * optional free text ("2:00-4:00", "SAT", "CLab 1", "CC IT").
 */
export const SCHEDULE_MAX_LENGTH = 60;

export const SCHEDULE_GROUPS = [
  {
    title: 'Lecture',
    fields: [
      { name: 'lecTime', label: 'Lecture time', placeholder: '2:00-4:00', printed: 'Lec. Time:' },
      { name: 'lecDay', label: 'Lecture day', placeholder: 'SAT', printed: 'Lec. Day:' },
      { name: 'lecRoom', label: 'Lecture room', placeholder: 'Room 201', printed: 'Lec. Room:' },
      { name: 'lecBuilding', label: 'Lecture building', placeholder: 'CC IT', printed: 'Lec. Bldg.:' },
    ],
  },
  {
    title: 'Laboratory',
    fields: [
      { name: 'labTime', label: 'Laboratory time', placeholder: '2:00-5:00', printed: 'Lab. Time:' },
      { name: 'labDay', label: 'Laboratory day', placeholder: 'WED', printed: 'Lab. Day:' },
      { name: 'labRoom', label: 'Laboratory room', placeholder: 'CLab 1', printed: 'Lab. Room:' },
      { name: 'labBuilding', label: 'Laboratory building', placeholder: 'CC IT', printed: 'Lab. Bldg.:' },
    ],
  },
];

export const SCHEDULE_FIELDS = SCHEDULE_GROUPS.flatMap((group) => group.fields);
export const SCHEDULE_NAMES = SCHEDULE_FIELDS.map((field) => field.name);

/** Empty schedule values for a form. */
export const emptySchedule = () => Object.fromEntries(SCHEDULE_NAMES.map((name) => [name, '']));

/** A class's schedule as form values ('' where nothing is saved). */
export const scheduleFormValues = (cls) => Object.fromEntries(SCHEDULE_NAMES.map((name) => [name, cls?.[name] ?? '']));

/** Form values as sent to the server: trimmed, and null where nothing was typed. */
export const schedulePayload = (values) => Object.fromEntries(SCHEDULE_NAMES.map((name) => [name, String(values[name] ?? '').trim() || null]));

/**
 * The schedule in words, one line per kind of meeting that has anything saved:
 *   [{ title: 'Lecture', text: 'SAT 2:00-4:00' }, { title: 'Laboratory', text: 'WED 2:00-5:00 · CLab 1, CC IT' }]
 */
export function scheduleLines(cls) {
  const lines = [];
  for (const [title, prefix] of [['Lecture', 'lec'], ['Laboratory', 'lab']]) {
    const when = [cls?.[`${prefix}Day`], cls?.[`${prefix}Time`]].filter(Boolean).join(' ');
    const where = [cls?.[`${prefix}Room`], cls?.[`${prefix}Building`]].filter(Boolean).join(', ');
    const text = [when, where].filter(Boolean).join(' · ');
    if (text) lines.push({ title, text });
  }
  return lines;
}
