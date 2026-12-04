import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, instructor, sampleClass } from './renderApp';
import * as authApi from '../services/authApi';
import * as classesApi from '../services/classesApi';
import * as pdfText from '../services/pdfText';
import { ApiClientError } from '../services/apiClient';
import { parseClassList, parseName, termFromFileName, titleCase } from '../utils/classListPdf';

vi.mock('../services/authApi', () => ({ restoreSession: vi.fn(), login: vi.fn(), logout: vi.fn() }));
vi.mock('../services/classesApi', () => ({ listClasses: vi.fn(), importClass: vi.fn() }));
vi.mock('../services/pdfText', () => ({ MAX_PDF_BYTES: 5 * 1024 * 1024, readPdfLines: vi.fn() }));

/** The registrar's class list as the PDF reader hands it over: one array of cells per printed line. (Made-up students.) */
const LINES = [
  ['Republic of the Philippines'],
  ['Eastern Visayas State University - Carigara Campus'],
  ['Class List'],
  ['Subject:', '2CCIT IT233 - Object Oriented Programming', 'Instructor:', 'SANTOS, MARIA L.'],
  ['Section:', '2A', 'Lec. Time:', '2:00-4:00', 'Lec. Day:', 'SAT', 'Lec. Room:', 'Lec. Bldg.:'],
  ['Lab. Time:', '2:00-5:00', 'Lab. Day:', 'WED', 'Lab. Room:', 'CLab 1', 'Lab. Bldg.:', 'CC IT'],
  ['NOTE: Name with ** is NOT confirmed by Registrar.'],
  ['ID No.', 'NAME', 'MAJOR', 'LEVEL'],
  ['1', '2025-10001', 'REYES, MIGUEL O.', 'CC BSIT', '2'],
  ['2', '2025-10002', 'DELA PEÑA, MARIA CLARA L.', 'CC BSIT', '2'],
  ['3', '2025-10003', 'DE LA RAMA, ROMEO JR. A.', 'CC BSIT', '2'],
  ['4', '2022-10004', 'VILLANUEVA, JE-AN', 'CC BSIT', '4'],
  ['5', '2025-10005', '**MACARAEG, MA. TERESA B.', 'CC BSCS', '3'],
  ['6', '2025-10006', 'NO COMMA HERE', 'CC BSIT', '2'],
  ['Downloaded: Wed, Dec 2, 2026 3:56 PM'],
];
const FILE_NAME = '2CCIT-IT233-2A-for-AY-2026-2027-SEM-1-Class-List.pdf';
const pdf = (name = FILE_NAME, size = 2000) => {
  const file = new File(['%PDF-1.4'], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('reading a class list', () => {
  it('finds the class, the term in the file name, and every student', () => {
    const found = parseClassList(LINES, FILE_NAME);
    expect(found).toMatchObject({ subjectCode: 'IT233', subjectTitle: 'Object Oriented Programming', section: '2A', schoolYear: '2026-2027', semester: 'FIRST', course: 'CC BSIT' });
    // The schedule lines; the list leaves the lecture room and building empty.
    expect(found).toMatchObject({ lecTime: '2:00-4:00', lecDay: 'SAT', lecRoom: '', lecBuilding: '', labTime: '2:00-5:00', labDay: 'WED', labRoom: 'CLab 1', labBuilding: 'CC IT' });
    expect(found.students).toEqual([
      { studentNumber: '2025-10001', lastName: 'Reyes', firstName: 'Miguel', middleName: 'O', course: 'CC BSIT', yearLevel: 2, unconfirmed: false },
      { studentNumber: '2025-10002', lastName: 'Dela Peña', firstName: 'Maria Clara', middleName: 'L', course: 'CC BSIT', yearLevel: 2, unconfirmed: false },
      { studentNumber: '2025-10003', lastName: 'De La Rama', firstName: 'Romeo Jr.', middleName: 'A', course: 'CC BSIT', yearLevel: 2, unconfirmed: false },
      { studentNumber: '2022-10004', lastName: 'Villanueva', firstName: 'Je-An', middleName: '', course: 'CC BSIT', yearLevel: 4, unconfirmed: false },
      { studentNumber: '2025-10005', lastName: 'Macaraeg', firstName: 'Ma. Teresa', middleName: 'B', course: 'CC BSCS', yearLevel: 3, unconfirmed: true },
    ]);
    expect(found.unread).toEqual(['6 2025-10006 NO COMMA HERE CC BSIT 2']); // shown, never guessed
  });

  it('copes with what a list may leave out', () => {
    expect(parseClassList([], 'anything.pdf')).toMatchObject({ subjectCode: '', subjectTitle: '', section: '', schoolYear: '', semester: '', students: [], unread: [] });
    expect(parseClassList([['Subject: IT 101 - Introduction to Computing'], ['Section:', 'Lec. Time:']], 'list.pdf')).toMatchObject({ subjectCode: '101', subjectTitle: 'Introduction to Computing', section: '' });
    expect(termFromFileName('IT233 AY 2026-2027 SEM 2.pdf')).toEqual({ schoolYear: '2026-2027', semester: 'SECOND' });
    expect(termFromFileName('AY-2026-2028-SEMESTER-S.pdf')).toEqual({ schoolYear: '', semester: 'SUMMER' }); // not two years in a row
    expect(termFromFileName('class list.pdf')).toEqual({ schoolYear: '', semester: '' });
    expect(parseName('O’BRIEN-CRUZ, ANA')).toEqual({ lastName: 'O’Brien-Cruz', firstName: 'Ana', middleName: '' });
    expect(parseName('CRUZ, A.')).toEqual({ lastName: 'Cruz', firstName: 'A.', middleName: '' }); // a lone initial is the given name
    expect(parseName('CRUZ,')).toBeNull();
    expect(titleCase('PEÑARANDA')).toBe('Peñaranda');
  });
});

describe('Classes page: import a class list', () => {
  const report = { dryRun: true, classExists: false, totalRows: 5, toCreate: 4, toEnrollExisting: 1, invalidRows: 0, errors: [], warnings: [] };
  const openDialog = async () => {
    renderApp('/classes');
    await userEvent.click(await screen.findByRole('button', { name: /Import class list/ }));
    return screen.findByRole('dialog', { name: 'Import a class list' });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authApi.restoreSession).mockResolvedValue(instructor);
    vi.mocked(classesApi.listClasses).mockResolvedValue([sampleClass]);
    vi.mocked(pdfText.readPdfLines).mockResolvedValue(LINES);
  });

  it('reads the PDF, shows what it found to check, then creates the class with its students', async () => {
    vi.mocked(classesApi.importClass).mockImplementation(async (data) => (data.dryRun ? report : { ...report, dryRun: false, created: 4, enrolledExisting: 1, skipped: 0, class: { id: 'c9', subjectCode: 'IT233', section: '2A' } }));
    const dialog = await openDialog();
    await userEvent.upload(within(dialog).getByLabelText(/Class list \(PDF/), pdf());

    expect(await within(dialog).findByRole('heading', { name: '5 students found' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Subject code/)).toHaveValue('IT233');
    expect(within(dialog).getByLabelText(/Section/)).toHaveValue('2A');
    expect(within(dialog).getByLabelText(/Subject title/)).toHaveValue('Object Oriented Programming');
    expect(within(dialog).getByLabelText(/School year/)).toHaveValue('2026-2027');
    expect(within(dialog).getByLabelText(/Semester/)).toHaveValue('FIRST');
    expect(within(dialog).getByText('Dela Peña, Maria Clara L.')).toBeInTheDocument();
    expect(within(dialog).getByText('Not confirmed by the registrar')).toBeInTheDocument();
    expect(within(dialog).getByText(/1 line could not be read/)).toBeInTheDocument();

    // The list does not say when the term ends: it has to be filled in before anything is checked.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Check' }));
    expect(within(dialog).getByText('Term end date is required.')).toBeInTheDocument();
    expect(classesApi.importClass).not.toHaveBeenCalled();

    await userEvent.type(within(dialog).getByLabelText(/Term end date/), '2026-12-18');
    const course = within(dialog).getByLabelText(/Course of the students/);
    await userEvent.clear(course);
    await userEvent.type(course, 'BSIT');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Check' }));

    expect(await within(dialog).findByText('4 new')).toBeInTheDocument();
    expect(within(dialog).getByText('1 already in your roster, to enroll')).toBeInTheDocument();
    const checked = vi.mocked(classesApi.importClass).mock.calls[0][0];
    expect(checked).toMatchObject({ lecTime: '2:00-4:00', lecDay: 'SAT', lecRoom: null, lecBuilding: null, labTime: '2:00-5:00', labDay: 'WED', labRoom: 'CLab 1', labBuilding: 'CC IT' });
    expect(checked).toMatchObject({ dryRun: true, subjectCode: 'IT233', subjectTitle: 'Object Oriented Programming', section: '2A', schoolYear: '2026-2027', semester: 'FIRST', termEndDate: '2026-12-18' });
    expect(checked.students).toHaveLength(5);
    expect(checked.students[1]).toEqual({ studentNumber: '2025-10002', lastName: 'Dela Peña', firstName: 'Maria Clara', middleName: 'L', course: 'BSIT', yearLevel: 2 });
    expect(checked.students[3]).toEqual({ studentNumber: '2022-10004', lastName: 'Villanueva', firstName: 'Je-An', middleName: undefined, course: 'BSIT', yearLevel: 4 });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Create class with 5 students' }));
    await waitFor(() => expect(classesApi.importClass).toHaveBeenCalledTimes(2));
    expect(vi.mocked(classesApi.importClass).mock.calls[1][0]).toMatchObject({ skipInvalid: false, subjectCode: 'IT233' });
    expect(vi.mocked(classesApi.importClass).mock.calls[1][0].dryRun).toBeUndefined();
    expect(await screen.findByText('IT233 · 2A created with 5 students.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Import a class list' })).not.toBeInTheDocument());
    await waitFor(() => expect(classesApi.listClasses).toHaveBeenCalledTimes(2)); // the list shows the new class
  }, 20000);

  it('says what is wrong: a class that already exists, students that are not valid, and a refusal from the server', async () => {
    vi.mocked(classesApi.importClass)
      .mockResolvedValueOnce({ ...report, classExists: true })
      .mockResolvedValueOnce({ ...report, toCreate: 3, toEnrollExisting: 0, invalidRows: 2, errors: [{ row: 2, studentNumber: '2025-10002', errors: [{ field: 'studentNumber', message: 'Matches an archived student; restore them first' }] }, { row: 5, studentNumber: null, errors: [{ field: 'lastName', message: 'Last name is required' }] }] })
      .mockRejectedValueOnce(new ApiClientError({ status: 409, code: 'CONFLICT', message: 'You already have this subject and section for the same school year and semester.' }));
    const dialog = await openDialog();
    await userEvent.upload(within(dialog).getByLabelText(/Class list \(PDF/), pdf());
    await userEvent.type(await within(dialog).findByLabelText(/Term end date/), '2026-12-18');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Check' }));
    expect(await within(dialog).findByText(/You already have this subject and section/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Create class with 5 students' })).toBeDisabled();

    // Changing a detail asks for a new check.
    await userEvent.type(within(dialog).getByLabelText(/Section/), 'X');
    expect(within(dialog).queryByRole('button', { name: /Create class/ })).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Check' }));
    expect(await within(dialog).findByText('2 not valid')).toBeInTheDocument();
    expect(within(dialog).getByText('Matches an archived student; restore them first')).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Create class with 3 students, skip 2' }));
    expect(await within(dialog).findByText('You already have this subject and section for the same school year and semester.')).toBeInTheDocument();
    expect(vi.mocked(classesApi.importClass).mock.calls[2][0]).toMatchObject({ skipInvalid: true, section: '2AX' });
    expect(screen.getByRole('dialog', { name: 'Import a class list' })).toBeInTheDocument(); // still open to fix
  }, 20000);

  it('refuses files it cannot use, without sending anything', async () => {
    const dialog = await openDialog();
    const input = within(dialog).getByLabelText(/Class list \(PDF/);

    vi.mocked(pdfText.readPdfLines).mockResolvedValueOnce([['Some other document'], ['with no students']]);
    await userEvent.upload(input, pdf('memo.pdf'));
    expect(await within(dialog).findByText(/No students were found in this file/)).toBeInTheDocument();

    vi.mocked(pdfText.readPdfLines).mockRejectedValueOnce(new Error('InvalidPDFException: bad XRef'));
    await userEvent.upload(input, pdf('broken.pdf'));
    const alert = await within(dialog).findByText(/This file could not be read/);
    expect(alert).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent('XRef'); // no technical words

    vi.mocked(pdfText.readPdfLines).mockClear();
    await userEvent.upload(input, pdf('huge.pdf', 6 * 1024 * 1024));
    expect(await within(dialog).findByText(/larger than 5 MB/)).toBeInTheDocument();
    expect(pdfText.readPdfLines).not.toHaveBeenCalled();
    expect(within(dialog).queryByRole('button', { name: 'Check' })).not.toBeInTheDocument();
    expect(classesApi.importClass).not.toHaveBeenCalled();
  });
});
