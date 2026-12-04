/**
 * Creates a class together with its students in one step, from a class list the instructor
 * uploaded (the app reads the registrar's "Class List" PDF and sends what it found here, after
 * the instructor has checked it).
 *
 * Nothing in the request is trusted: the class fields go through the same rules as a class made
 * by hand, and every student through the same rules as any other student. A class list has no
 * email addresses, so email is optional here.
 *
 *  - dryRun: validate only and report what would happen.
 *  - Without skipInvalid, any invalid student stops the import (nothing is written).
 *  - A student whose number is already in the instructor's roster is enrolled as they are.
 * Everything is written in one transaction: the class, the new students and the enrollments.
 */
import { Class } from '../models/Class.js';
import { Student } from '../models/Student.js';
import { ApiError } from '../utils/ApiError.js';
import { runInTransaction } from '../utils/transaction.js';
import { validateStudentInput } from '../validators/student.rules.js';
import { recordAudit } from './audit.service.js';
import { getClass, scheduleValues } from './class.service.js';
import { enrollStudentIds } from './enrollment.service.js';

export const MAX_CLASS_LIST_STUDENTS = 300;
const CLASS_FIELDS = ['subjectCode', 'subjectTitle', 'section', 'schoolYear', 'semester', 'termEndDate'];
const STUDENT_INPUT = ['studentNumber', 'firstName', 'middleName', 'lastName', 'email', 'course', 'yearLevel', 'section'];
const DUPLICATE_CLASS = 'You already have this subject and section for the same school year and semester.';

export async function importClass(instructorId, data, { dryRun = false, skipInvalid = false } = {}, req) {
  const classData = { ...Object.fromEntries(CLASS_FIELDS.map((f) => [f, data[f]])), ...scheduleValues(data) };
  const section = String(classData.section).trim().toUpperCase();
  const classExists = Boolean(await Class.exists({
    instructor: instructorId, subjectCode: String(classData.subjectCode).trim().toUpperCase(), section, schoolYear: classData.schoolYear, semester: classData.semester,
  }));

  // Row numbers are the student's position in the list (1 = first student).
  const seen = new Map();
  const validated = data.students.map((raw, index) => {
    const row = index + 1;
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const input = Object.fromEntries(STUDENT_INPUT.filter((f) => source[f] !== undefined).map((f) => [f, source[f]]));
    if (input.section === undefined || input.section === null || input.section === '') input.section = section; // the class's section
    const { value, errors } = validateStudentInput(input, { optional: ['email'] });
    const number = value.studentNumber ?? (typeof source.studentNumber === 'string' ? source.studentNumber.trim().slice(0, 40) : '');
    if (value.studentNumber) {
      if (seen.has(value.studentNumber)) errors.push({ field: 'studentNumber', message: `The same student number as student ${seen.get(value.studentNumber)} in this list` });
      else seen.set(value.studentNumber, row);
    }
    return { row, studentNumber: number, value, errors };
  });

  const numbers = validated.filter((r) => r.errors.length === 0).map((r) => r.value.studentNumber);
  const existing = await Student.find({ instructor: instructorId, studentNumber: { $in: numbers } }).lean();
  const existingByNumber = new Map(existing.map((s) => [s.studentNumber, s]));

  const report = { dryRun, classExists, totalRows: validated.length, toCreate: 0, toEnrollExisting: 0, errors: [], warnings: [] };
  const createRows = [];
  const enrollExistingIds = [];
  for (const r of validated) {
    if (r.errors.length) {
      report.errors.push({ row: r.row, studentNumber: r.studentNumber || null, errors: r.errors });
      continue;
    }
    const match = existingByNumber.get(r.value.studentNumber);
    if (!match) createRows.push(r);
    else if (match.archivedAt) {
      report.errors.push({ row: r.row, studentNumber: r.value.studentNumber, errors: [{ field: 'studentNumber', message: 'Matches an archived student; restore them first' }] });
    } else {
      enrollExistingIds.push(match._id);
      if (match.lastName.toLowerCase() !== r.value.lastName.toLowerCase()) {
        report.warnings.push({ row: r.row, studentNumber: r.value.studentNumber, message: `Already in your roster with the last name "${match.lastName}"; that record is enrolled unchanged` });
      }
    }
  }
  report.toCreate = createRows.length;
  report.toEnrollExisting = enrollExistingIds.length;
  report.invalidRows = report.errors.length;
  if (dryRun) return report;

  if (classExists) throw ApiError.conflict(DUPLICATE_CLASS, { fields: ['subjectCode', 'section', 'schoolYear', 'semester'] });
  if (report.errors.length && !skipInvalid) {
    throw ApiError.validation(report.errors.map((e) => ({ field: `student ${e.row}`, message: e.errors.map((x) => x.message).join('; ') })), 'Some students in the list are not valid. Fix them or choose to skip them.');
  }
  if (createRows.length === 0 && enrollExistingIds.length === 0) throw ApiError.badRequest('There are no valid students to import.');

  let result;
  try {
    result = await runInTransaction(async (session) => {
      const [cls] = await Class.create([{ ...classData, instructor: instructorId }], { session });
      const docs = createRows.length ? await Student.insertMany(createRows.map((r) => ({ ...r.value, instructor: instructorId })), { session }) : [];
      await enrollStudentIds(instructorId, cls._id, [...docs.map((d) => d._id), ...enrollExistingIds], req, { session, audit: false, classChecked: true });
      await recordAudit(
        {
          userId: instructorId,
          action: 'CLASS_IMPORT',
          collection: 'classes',
          recordId: cls._id,
          classId: cls._id,
          newValue: {
            ...Object.fromEntries(CLASS_FIELDS.map((f) => [f, cls[f]])),
            studentsCreated: docs.length, enrolledExisting: enrollExistingIds.length, skippedRows: report.errors.length, studentNumbers: docs.map((d) => d.studentNumber),
          },
          req,
        },
        { session },
      );
      return { classId: cls._id, created: docs.length };
    });
  } catch (error) {
    // Another request made the same class at the same moment.
    if (error?.code === 11000 && error?.keyPattern?.subjectCode) throw ApiError.conflict(DUPLICATE_CLASS, { fields: ['subjectCode', 'section', 'schoolYear', 'semester'] });
    throw error;
  }

  return { ...report, class: await getClass(instructorId, result.classId), created: result.created, enrolledExisting: enrollExistingIds.length, skipped: report.errors.length };
}
