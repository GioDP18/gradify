import { useEffect, useRef, useState } from 'react';
import { CircleCheck, FileUp, TriangleAlert } from 'lucide-react';
import Modal from '../common/Modal';
import Spinner from '../common/Spinner';
import { SEMESTER_LABELS } from '../../context/ClassContext';
import { MAX_PDF_BYTES, readPdfLines } from '../../services/pdfText';
import { parseClassList } from '../../utils/classListPdf';
import { SCHEDULE_GROUPS, SCHEDULE_MAX_LENGTH, emptySchedule, scheduleFormValues, schedulePayload } from '../../utils/classSchedule';

const SEMESTER_OPTIONS = Object.entries(SEMESTER_LABELS);
const EMPTY = { subjectCode: '', subjectTitle: '', section: '', schoolYear: '', semester: '', termEndDate: '', course: '', ...emptySchedule() };
const MAX_STUDENTS = 300;

/** What is still wrong with the class details, in the order the boxes appear (empty = ready to check). */
function problemsOf(form) {
  const problems = {};
  if (!form.subjectCode.trim()) problems.subjectCode = 'Subject code is required.';
  else if (form.subjectCode.trim().length > 20 || !/^[A-Za-z0-9 .-]+$/.test(form.subjectCode.trim())) problems.subjectCode = 'At most 20 letters, numbers, spaces, dots, or dashes.';
  if (!form.section.trim()) problems.section = 'Section is required.';
  if (!form.subjectTitle.trim()) problems.subjectTitle = 'Subject title is required.';
  const year = /^(\d{4})-(\d{4})$/.exec(form.schoolYear.trim());
  if (!year || Number(year[2]) !== Number(year[1]) + 1) problems.schoolYear = 'Use the format 2026-2027.';
  if (!form.semester) problems.semester = 'Select a semester.';
  if (!form.termEndDate) problems.termEndDate = 'Term end date is required.';
  if (!form.course.trim()) problems.course = 'Course is required.';
  return problems;
}

/**
 * Creates a class and its students from the registrar's "Class List" PDF, in three steps:
 * choose the file (it is read here in the browser), check what was found and fill in what the
 * list does not say, then the server checks everything (nothing saved) before the class is made.
 *
 * `onImport(payload)` sends { …class details, students, dryRun | skipInvalid } and returns the
 * server's report; `onDone(result)` is called after the class was created.
 */
export default function ImportClassModal({ open, onClose, onImport, onDone }) {
  const [fileName, setFileName] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [students, setStudents] = useState(null); // null = no file read yet
  const [unread, setUnread] = useState([]);
  const [touched, setTouched] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null); // 'read' | 'check' | 'create'
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setFileName('');
    setForm(EMPTY);
    setStudents(null);
    setUnread([]);
    setTouched(false);
    setReport(null);
    setError(null);
    setBusy(null);
  }, [open]);

  const readFile = async (file) => {
    setStudents(null);
    setUnread([]);
    setReport(null);
    setError(null);
    setTouched(false);
    setFileName(file?.name ?? '');
    if (!file) return;
    if (file.size > MAX_PDF_BYTES) return setError({ message: 'This file is larger than 5 MB. Choose the class list PDF from the registrar.' });
    setBusy('read');
    try {
      const found = parseClassList(await readPdfLines(file), file.name);
      if (found.students.length === 0) {
        setError({ message: 'No students were found in this file. Choose the Class List PDF downloaded from the registrar (not a scanned copy or a photo).' });
        return;
      }
      if (found.students.length > MAX_STUDENTS) {
        setError({ message: `This list has ${found.students.length} students. One class list can have at most ${MAX_STUDENTS}.` });
        return;
      }
      setForm({ ...EMPTY, subjectCode: found.subjectCode, subjectTitle: found.subjectTitle, section: found.section, schoolYear: found.schoolYear, semester: found.semester, course: found.course, ...scheduleFormValues(found) });
      setStudents(found.students);
      setUnread(found.unread);
    } catch {
      setError({ message: 'This file could not be read. Choose the Class List PDF downloaded from the registrar.' });
    } finally {
      setBusy(null);
    }
  };

  const setField = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setReport(null); // what was checked no longer matches
    setError(null);
  };

  const problems = problemsOf(form);
  const ready = Object.keys(problems).length === 0;
  const payload = (extra) => ({
    subjectCode: form.subjectCode.trim(), subjectTitle: form.subjectTitle.trim(), section: form.section.trim(), schoolYear: form.schoolYear.trim(), semester: form.semester, termEndDate: form.termEndDate, ...schedulePayload(form),
    students: students.map((s) => ({ studentNumber: s.studentNumber, lastName: s.lastName, firstName: s.firstName, middleName: s.middleName || undefined, course: form.course.trim(), yearLevel: s.yearLevel })),
    ...extra,
  });

  const check = async () => {
    setTouched(true);
    if (!ready) return;
    setBusy('check');
    setError(null);
    try {
      setReport(await onImport(payload({ dryRun: true })));
    } catch (err) {
      setReport(null);
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  const create = async () => {
    setBusy('create');
    setError(null);
    try {
      onDone(await onImport(payload({ skipInvalid: report.invalidRows > 0 })));
    } catch (err) {
      setError(err);
      setBusy(null);
    }
  };

  const validCount = report ? report.toCreate + report.toEnrollExisting : 0;
  const canCreate = report && !report.classExists && validCount > 0;
  const field = (name, label, props = {}) => (
    <div className="mb-3">
      <label htmlFor={`import-class-${name}`} className="form-label">{label} <span className="text-danger" aria-hidden="true">*</span></label>
      <input id={`import-class-${name}`} className={`form-control ${touched && problems[name] ? 'is-invalid' : ''}`} value={form[name]} disabled={Boolean(busy)} required
        aria-invalid={touched && problems[name] ? true : undefined} aria-describedby={`import-class-${name}-note`} onChange={(e) => setField(name, e.target.value)} {...props} />
      <div id={`import-class-${name}-note`} className={touched && problems[name] ? 'invalid-feedback d-block' : 'form-text'}>{touched && problems[name] ? problems[name] : props.hint ?? ''}</div>
    </div>
  );

  return (
    <Modal
      open={open}
      size="lg"
      title="Import a class list"
      onClose={onClose}
      closeDisabled={Boolean(busy)}
      footer={(
        <>
          <button type="button" className="btn btn-light" onClick={onClose} disabled={Boolean(busy)}>Cancel</button>
          {students && !report && (
            <button type="button" className="btn btn-primary" onClick={check} disabled={Boolean(busy)}>
              {busy === 'check' && <Spinner size="sm" label="" className="me-2" />}
              Check
            </button>
          )}
          {report && (
            <button type="button" className="btn btn-primary" onClick={create} disabled={Boolean(busy) || !canCreate}>
              {busy === 'create' && <Spinner size="sm" label="" className="me-2" />}
              {report.invalidRows > 0 ? `Create class with ${validCount} student${validCount === 1 ? '' : 's'}, skip ${report.invalidRows}` : `Create class with ${validCount} student${validCount === 1 ? '' : 's'}`}
            </button>
          )}
        </>
      )}
    >
      <p className="small text-muted-evsu">
        Choose the <strong>Class List</strong> PDF you downloaded from the registrar. Gradify reads the subject, the section and the students from it,
        and creates the class with every student enrolled. Nothing is saved until you click <strong>Create class</strong>.
      </p>

      <div className="mb-3">
        <label htmlFor="import-class-file" className="form-label">Class list (PDF, max 5 MB)</label>
        <input ref={inputRef} id="import-class-file" type="file" accept=".pdf,application/pdf" className="form-control" disabled={Boolean(busy)}
          onChange={(e) => readFile(e.target.files?.[0] ?? null)} />
      </div>

      {busy === 'read' && <p className="small" role="status"><Spinner size="sm" label="" className="me-2" />Reading {fileName}…</p>}

      {error && (
        <div className="alert alert-danger small" role="alert">
          <strong>{error.message}</strong>
          {Array.isArray(error.details) && error.details.some((d) => d?.message) && (
            <ul className="mb-0 mt-1">
              {error.details.filter((d) => d?.message).map((d) => <li key={`${d.field}-${d.message}`}>{d.field ? `${d.field}: ` : ''}{d.message}</li>)}
            </ul>
          )}
        </div>
      )}

      {students && (
        <>
          <section aria-labelledby="import-class-details">
            <h3 id="import-class-details" className="h6">Class details</h3>
            <p className="small text-muted-evsu">Read from the file. Check them, and fill in what the list does not say.</p>
            <div className="row">
              <div className="col-sm-5">{field('subjectCode', 'Subject code', { maxLength: 20 })}</div>
              <div className="col-sm-7">{field('section', 'Section', { maxLength: 30 })}</div>
            </div>
            {field('subjectTitle', 'Subject title', { maxLength: 150 })}
            <div className="row">
              <div className="col-sm-4">{field('schoolYear', 'School year', { placeholder: '2026-2027' })}</div>
              <div className="col-sm-4">
                <div className="mb-3">
                  <label htmlFor="import-class-semester" className="form-label">Semester <span className="text-danger" aria-hidden="true">*</span></label>
                  <select id="import-class-semester" className={`form-select ${touched && problems.semester ? 'is-invalid' : ''}`} value={form.semester} disabled={Boolean(busy)} required
                    aria-invalid={touched && problems.semester ? true : undefined} onChange={(e) => setField('semester', e.target.value)}>
                    <option value="">Select semester</option>
                    {SEMESTER_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                  {touched && problems.semester && <div className="invalid-feedback d-block">{problems.semester}</div>}
                </div>
              </div>
              <div className="col-sm-4">{field('termEndDate', 'Term end date', { type: 'date' })}</div>
            </div>
            <p className="form-text mt-n2 mb-3">The term end date is used for INC deadlines: an INC not completed within one year after it becomes 5.0.</p>
            <fieldset className="mb-2">
              <legend className="h6 mb-1">Schedule <span className="fw-normal text-muted-evsu small">(optional)</span></legend>
              <p className="small text-muted-evsu mb-2">Read from the file. Leave empty what the list leaves empty.</p>
              {SCHEDULE_GROUPS.map((group) => (
                <div className="row gx-3" key={group.title}>
                  {group.fields.map((f) => (
                    <div className="col-6 col-sm-3 mb-3" key={f.name}>
                      <label htmlFor={`import-class-${f.name}`} className="form-label">{f.label}</label>
                      <input id={`import-class-${f.name}`} className="form-control" value={form[f.name]} disabled={Boolean(busy)} maxLength={SCHEDULE_MAX_LENGTH}
                        placeholder={f.placeholder} onChange={(e) => setField(f.name, e.target.value)} />
                    </div>
                  ))}
                </div>
              ))}
            </fieldset>
            {field('course', 'Course of the students', { maxLength: 60, hint: 'Saved as each student’s course, as printed under MAJOR in the list. Change it here if you write it differently (for example BSIT).' })}
          </section>

          <section aria-labelledby="import-class-students">
            <h3 id="import-class-students" className="h6">{students.length} student{students.length === 1 ? '' : 's'} found</h3>
            <div className="evsu-table-wrap mb-3" style={{ maxHeight: 240, overflowY: 'auto' }}>
              <table className="table evsu-table table-sm mb-0">
                <caption className="visually-hidden">Students read from the class list</caption>
                <thead><tr><th scope="col">No.</th><th scope="col">Student no.</th><th scope="col">Name</th><th scope="col" className="text-end">Year</th></tr></thead>
                <tbody>
                  {students.map((s, i) => (
                    <tr key={`${s.studentNumber}-${i}`}>
                      <td data-label="No.">{i + 1}</td>
                      <td data-label="Student no.">{s.studentNumber}</td>
                      <td data-label="Name">{s.lastName}, {s.firstName}{s.middleName ? ` ${s.middleName}.` : ''}{s.unconfirmed && <span className="evsu-status evsu-status--neutral ms-2">Not confirmed by the registrar</span>}</td>
                      <td data-label="Year" className="text-end">{s.yearLevel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small text-muted-evsu">The list has no email addresses; you can add them later on the Students page.</p>
            {unread.length > 0 && (
              <div className="alert alert-warning small" role="alert">
                <strong>{unread.length} line{unread.length === 1 ? '' : 's'} could not be read and will not be imported:</strong>
                <ul className="mb-0 mt-1">{unread.map((line) => <li key={line}>{line}</li>)}</ul>
              </div>
            )}
          </section>
        </>
      )}

      {report && (
        <section aria-label="Check results">
          <div className="d-flex flex-wrap gap-2 mb-3">
            <span className="evsu-status evsu-status--ok"><CircleCheck size={14} aria-hidden="true" /> {report.toCreate} new</span>
            {report.toEnrollExisting > 0 && <span className="evsu-status evsu-status--info"><FileUp size={14} aria-hidden="true" /> {report.toEnrollExisting} already in your roster, to enroll</span>}
            <span className={`evsu-status ${report.invalidRows ? 'evsu-status--error' : 'evsu-status--neutral'}`}>
              <TriangleAlert size={14} aria-hidden="true" /> {report.invalidRows} not valid
            </span>
            <span className="small text-muted-evsu align-self-center">{report.totalRows} students checked · nothing saved yet</span>
          </div>
          {report.classExists && (
            <div className="alert alert-danger small" role="alert">
              You already have this subject and section for the same school year and semester. To add these students to it, open Students and use Import there; or change the class details above.
            </div>
          )}
          {report.errors.length > 0 && (
            <div className="evsu-table-wrap mb-3" style={{ maxHeight: 220, overflowY: 'auto' }}>
              <table className="table evsu-table table-sm mb-0">
                <caption className="visually-hidden">Students that are not valid</caption>
                <thead><tr><th scope="col">No.</th><th scope="col">Student no.</th><th scope="col">Problem</th></tr></thead>
                <tbody>
                  {report.errors.map((row) => (
                    <tr key={row.row}>
                      <td data-label="No.">{row.row}</td>
                      <td data-label="Student no.">{row.studentNumber || '—'}</td>
                      <td data-label="Problem" className="text-danger">{row.errors.map((e) => e.message).join('; ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {report.warnings.length > 0 && (
            <div className="alert alert-warning small">
              <ul className="mb-0">{report.warnings.map((w) => <li key={w.row}>No. {w.row} ({w.studentNumber}): {w.message}</li>)}</ul>
            </div>
          )}
        </section>
      )}
    </Modal>
  );
}
