/**
 * Importing a class list: one request creates the class, its new students and the enrollments.
 * (The app reads the registrar's PDF in the browser; the server only ever gets what it found.)
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createApp } from '../src/app.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { Class } from '../src/models/Class.js';
import { Student } from '../src/models/Student.js';
import { Enrollment } from '../src/models/Enrollment.js';
import { useTestDatabase } from './helpers/db.js';
import { instructorSession, adminSession, validClass, validStudent } from './helpers/factories.js';

useTestDatabase();
const app = createApp();

let me;
const listed = (overrides = {}) => ({ studentNumber: '2025-10001', lastName: 'Reyes', firstName: 'Miguel', middleName: 'O', course: 'CC BSIT', yearLevel: 2, ...overrides });
const three = () => [
  listed(),
  listed({ studentNumber: '2025-10002', lastName: 'Dela Peña', firstName: 'Maria Clara', middleName: 'L' }),
  listed({ studentNumber: '2022-10003', lastName: 'Villanueva', firstName: 'Jose Mari', middleName: 'O', yearLevel: 4 }),
];
const request = (overrides = {}) => ({ ...validClass({ subjectCode: 'IT233', subjectTitle: 'Object Oriented Programming', section: '2A' }), students: three(), ...overrides });

beforeEach(async () => {
  me = await instructorSession(app);
});

describe('importing a class list', () => {
  it('creates the class, its students (no email needed) and the enrollments in one step', async () => {
    const res = await me.post('/api/classes/import', request({ lecTime: '2:00-4:00', lecDay: 'SAT', lecRoom: '', labRoom: 'CLab 1', labBuilding: 'CC IT' }));
    expect(res.status).toBe(201);
    // The schedule printed on the list is saved with the class; what the list leaves empty stays empty.
    expect(res.body.data.class).toMatchObject({ lecTime: '2:00-4:00', lecDay: 'SAT', lecRoom: null, lecBuilding: null, labTime: null, labRoom: 'CLab 1', labBuilding: 'CC IT' });
    expect(res.body.data).toMatchObject({ created: 3, enrolledExisting: 0, skipped: 0, class: { subjectCode: 'IT233', section: '2A', schoolYear: '2026-2027', semester: 'FIRST', status: 'ACTIVE' } });
    expect(res.body.data.class.components).toHaveLength(3); // the class is ready to use like any other

    const cls = await Class.findById(res.body.data.class.id).lean();
    expect(cls.instructor.toString()).toBe(me.user.id);
    const students = await Student.find({ instructor: me.user.id }).sort({ studentNumber: 1 }).lean();
    expect(students.map((s) => [s.studentNumber, s.lastName, s.firstName, s.middleName, s.course, s.yearLevel, s.section, s.email])).toEqual([
      ['2022-10003', 'Villanueva', 'Jose Mari', 'O', 'CC BSIT', 4, '2A', null],
      ['2025-10001', 'Reyes', 'Miguel', 'O', 'CC BSIT', 2, '2A', null],
      ['2025-10002', 'Dela Peña', 'Maria Clara', 'L', 'CC BSIT', 2, '2A', null],
    ]);
    expect(await Enrollment.countDocuments({ class: cls._id, status: 'ENROLLED' })).toBe(3);

    const audit = await AuditLog.findOne({ action: 'CLASS_IMPORT' }).lean();
    expect(audit.newValue).toMatchObject({ subjectCode: 'IT233', studentsCreated: 3, enrolledExisting: 0 });

    // The roster and the grading sheet work straight away.
    expect((await me.get(`/api/classes/${cls._id}/enrollments`)).body.data).toHaveLength(3);
    expect((await me.get(`/api/grading/overall?classId=${cls._id}`)).body.data.rows).toHaveLength(3);
  });

  it('checks first without writing anything, and enrolls students already in the roster as they are', async () => {
    const existing = (await me.post('/api/students', validStudent({ studentNumber: '2025-10001', lastName: 'Reyes-Santos' }))).body.data;
    const dry = await me.post('/api/classes/import', request({ dryRun: true }));
    expect(dry.status).toBe(200);
    expect(dry.body.data).toMatchObject({ dryRun: true, classExists: false, totalRows: 3, toCreate: 2, toEnrollExisting: 1, invalidRows: 0 });
    expect(dry.body.data.warnings[0]).toMatchObject({ row: 1, studentNumber: '2025-10001', message: expect.stringMatching(/Reyes-Santos/) });
    expect(await Class.countDocuments({})).toBe(0);
    expect(await Student.countDocuments({})).toBe(1);

    const res = await me.post('/api/classes/import', request());
    expect(res.body.data).toMatchObject({ created: 2, enrolledExisting: 1 });
    expect(await Student.countDocuments({ instructor: me.user.id })).toBe(3);
    expect((await Student.findById(existing.id).lean()).lastName).toBe('Reyes-Santos'); // not overwritten
    expect(await Enrollment.countDocuments({ class: res.body.data.class.id, student: existing.id })).toBe(1);
  });

  it('reports students that are not valid, writes nothing unless told to skip them', async () => {
    const archived = (await me.post('/api/students', validStudent({ studentNumber: '2024-10006' }))).body.data;
    await me.del(`/api/students/${archived.id}`);
    const students = [
      listed(),
      listed({ studentNumber: '2025-10001', lastName: 'Twice' }), // the same number again
      listed({ studentNumber: '2025-10004', lastName: '' }),
      listed({ studentNumber: 'x', lastName: 'Short' }),
      listed({ studentNumber: '2025-10005', yearLevel: 9 }),
      listed({ studentNumber: '2024-10006' }), // archived in the roster
      'not a student',
      listed({ studentNumber: '2025-10007', lastName: ['Not', 'text'] }),
    ];
    const dry = await me.post('/api/classes/import', request({ students, dryRun: true }));
    expect(dry.body.data).toMatchObject({ totalRows: 8, toCreate: 1, invalidRows: 7 });
    expect(dry.body.data.errors.map((e) => e.row)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    expect(dry.body.data.errors[0].errors[0].message).toBe('The same student number as student 1 in this list');
    expect(dry.body.data.errors[4].errors[0].message).toMatch(/archived/);

    const refused = await me.post('/api/classes/import', request({ students }));
    expect(refused.status).toBe(422);
    expect(JSON.stringify(refused.body)).not.toMatch(/stack|TypeError|CastError/);
    expect(await Class.countDocuments({})).toBe(0);
    expect(await Student.countDocuments({ archivedAt: null })).toBe(0);

    const skipped = await me.post('/api/classes/import', request({ students, skipInvalid: true }));
    expect(skipped.status).toBe(201);
    expect(skipped.body.data).toMatchObject({ created: 1, skipped: 7 });

    // Nothing valid at all: no empty class is left behind.
    const none = await me.post('/api/classes/import', request({ section: '2B', students: [listed({ studentNumber: 'x' })], skipInvalid: true }));
    expect(none.status).toBe(400);
    expect(await Class.countDocuments({ section: '2B' })).toBe(0);
  });

  it('refuses a class that already exists, bad class details, and anyone who is not an instructor', async () => {
    expect((await me.post('/api/classes/import', request())).status).toBe(201);
    const dry = await me.post('/api/classes/import', request({ dryRun: true, subjectCode: 'it233', section: '2a' }));
    expect(dry.body.data.classExists).toBe(true);
    const again = await me.post('/api/classes/import', request({ students: [listed({ studentNumber: '2025-99999' })] }));
    expect(again.status).toBe(409);
    expect(await Student.countDocuments({ studentNumber: '2025-99999' })).toBe(0);

    for (const bad of [{ termEndDate: '' }, { schoolYear: '2026-2028' }, { semester: 'THIRD' }, { subjectTitle: '' }, { students: [] }, { students: 'all' }, { students: Array.from({ length: 301 }, () => listed()) }]) {
      expect((await me.post('/api/classes/import', request({ section: '2C', ...bad }))).status).toBe(422);
    }
    expect(await Class.countDocuments({ section: '2C' })).toBe(0);

    // Another instructor's roster is their own: the same student numbers are new for them.
    const other = await instructorSession(app);
    expect((await other.post('/api/classes/import', request())).body.data).toMatchObject({ created: 3, enrolledExisting: 0 });
    const admin = await adminSession(app);
    expect((await admin.post('/api/classes/import', request())).status).toBe(403);
  });
});
