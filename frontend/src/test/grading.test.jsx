import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, instructor, sampleClass } from './renderApp';
import * as authApi from '../services/authApi';
import * as classesApi from '../services/classesApi';
import * as gradingApi from '../services/gradingApi';
import { ApiClientError } from '../services/apiClient';

vi.mock('../services/authApi', () => ({ restoreSession: vi.fn(), login: vi.fn(), logout: vi.fn() }));
vi.mock('../services/classesApi', () => ({ listClasses: vi.fn() }));
vi.mock('../services/gradingApi', () => ({
  getClassGrades: vi.fn(),
  getStudentGrade: vi.fn(),
  getStudentGradesAcrossClasses: vi.fn(),
  recalculateClass: vi.fn(),
  recalculateStudent: vi.fn(),
  getClassCriteria: vi.fn(),
  saveClassCriteria: vi.fn(),
  resetClassCriteria: vi.fn(),
  exportClassGrades: vi.fn(),
  exportStudentReport: vi.fn(),
  getGradeShare: vi.fn().mockResolvedValue({ share: null, student: { fullName: 'Bautista, Ana', email: null }, emailAvailable: false }),
}));

const components = (a, w, p, e) => [
  { key: 'ATTENDANCE', label: 'Attendance', weight: 10, percentage: a, weightedContribution: a * 0.1, rawScore: 9, maxScore: 10, present: 9, absent: 1, excused: 0 },
  { key: 'WRITTEN', label: 'Written Tasks/Quizzes', weight: 30, percentage: w, weightedContribution: w * 0.3, rawScore: w, maxScore: 100 },
  { key: 'PERFORMANCE', label: 'Performance Tasks/Assignments', weight: 20, percentage: p, weightedContribution: p * 0.2, rawScore: p, maxScore: 100 },
  { key: 'EXAM', label: 'Exam (Mid-term)', weight: 40, percentage: e, weightedContribution: e === null ? null : e * 0.4, rawScore: e ?? 0, maxScore: 100 },
];

const configuration = {
  version: 1,
  periodWeights: { MIDTERM: 40, FINALS: 60 },
  periods: {
    MIDTERM: { label: 'Midterm Grade', components: components(0, 0, 0, 0).map(({ key, label, weight }) => ({ key, label, weight })) },
    FINALS: { label: 'Final Grade', components: components(0, 0, 0, 0).map(({ key, label, weight }) => ({ key, label: key === 'EXAM' ? 'Exam (Final Exam)' : label, weight })) },
  },
  passingGrade: 3,
};

const ana = {
  studentId: 's1', studentNumber: '2026-001', fullName: 'Bautista, Ana', period: 'MIDTERM', current: true, calcStatus: 'CURRENT',
  completionStatus: 'COMPLETE', percentage: 84.1, roundedPercent: 84, grade: 2.1, remarks: 'Very Good', components: components(90, 85, 88, 80), missingItems: [], emptyComponents: [],
};
const ben = {
  studentId: 's2', studentNumber: '2026-002', fullName: 'Cruz, Ben', period: 'MIDTERM', current: true, calcStatus: 'CURRENT',
  completionStatus: 'INCOMPLETE', percentage: null, roundedPercent: null, grade: null, remarks: 'INC', components: components(100, 100, 100, null),
  missingItems: [{ component: 'EXAM', componentLabel: 'Exam (Mid-term)', id: 'e1', title: 'Midterm Exam' }], emptyComponents: [],
};
const carla = {
  studentId: 's3', studentNumber: '2026-003', fullName: 'Dizon, Carla', period: 'MIDTERM', current: false, calcStatus: 'FAILED',
  completionStatus: null, percentage: null, grade: null, remarks: null, components: components(100, 100, 100, 100), missingItems: [], emptyComponents: [],
  lastKnown: { grade: 1.0, remarks: 'Excellent' },
};
const summary = {
  totalStudents: 3, complete: 1, incomplete: 1, notComputable: 0, dropped: 0, lapsed: 0, pending: 1,
  averagePercentage: 84.1, highestGrade: 2.1, lowestGrade: 2.1, passed: 1,
  distribution: [{ label: '2.0–2.4', count: 1 }, { label: 'INC', count: 1 }],
};
const sheet = { period: 'MIDTERM', class: { id: 'c1' }, configuration, summary, rows: [ana, ben, carla] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(authApi.restoreSession).mockResolvedValue(instructor);
  vi.mocked(classesApi.listClasses).mockResolvedValue([sampleClass]);
  vi.mocked(gradingApi.getClassGrades).mockResolvedValue(sheet);
});

describe('grading sheet', () => {
  it('shows engine results with official component columns, INC details, and summary', async () => {
    renderApp('/grading');
    expect(await screen.findByRole('link', { name: 'Bautista, Ana' })).toBeInTheDocument();
    expect(gradingApi.getClassGrades).toHaveBeenCalledWith('midterm', 'c1');

    for (const header of ['Attendance (10%)', 'Written Tasks/Quizzes (30%)', 'Performance Tasks/Assignments (20%)', 'Exam (Mid-term) (40%)']) {
      expect(screen.getByRole('columnheader', { name: new RegExp(header.replace(/[()]/g, '\\$&')) })).toBeInTheDocument();
    }
    const anaRow = screen.getByRole('link', { name: 'Bautista, Ana' }).closest('tr');
    expect(within(anaRow).getByText('84.10%')).toBeInTheDocument();
    expect(within(anaRow).getByText('2.1')).toBeInTheDocument();
    expect(within(anaRow).getByText('Very Good')).toBeInTheDocument();

    const benRow = screen.getByRole('link', { name: 'Cruz, Ben' }).closest('tr');
    expect(within(benRow).getByText('INC')).toBeInTheDocument();
    expect(within(benRow).getByText('Missing: Midterm Exam')).toBeInTheDocument();

    expect(screen.getByText(/1 grade is pending recalculation/)).toBeInTheDocument();
  });

  it('never shows a pending grade as current (last known value hidden)', async () => {
    renderApp('/grading');
    const carlaRow = (await screen.findByRole('link', { name: 'Dizon, Carla' })).closest('tr');
    expect(within(carlaRow).getByText('Pending (retrying)')).toBeInTheDocument();
    expect(within(carlaRow).queryByText('1.0')).not.toBeInTheDocument();
    expect(within(carlaRow).queryByText('Excellent')).not.toBeInTheDocument();
  });

  it('switches to the Final Grade tab and requests the overall sheet', async () => {
    renderApp('/grading');
    await screen.findByRole('link', { name: 'Bautista, Ana' });
    await userEvent.click(screen.getByRole('button', { name: 'Final Grade' }));
    await waitFor(() => expect(gradingApi.getClassGrades).toHaveBeenLastCalledWith('overall', 'c1'));
  });

  it('filters by result and sorts by grade', async () => {
    renderApp('/grading');
    await screen.findByRole('link', { name: 'Bautista, Ana' });
    await userEvent.selectOptions(screen.getByLabelText('Filter by result'), 'INCOMPLETE');
    expect(screen.queryByRole('link', { name: 'Bautista, Ana' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cruz, Ben' })).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Filter by result'), '');
    await userEvent.type(screen.getByLabelText('Search students'), 'dizon');
    expect(within(screen.getByRole('table')).getAllByRole('link').map((l) => l.textContent).filter(Boolean)).toEqual(['Dizon, Carla']); // name links (the "View calculation" links are icons)
  });

  it('recalculates, exports CSV and Excel through the backend', async () => {
    vi.mocked(gradingApi.recalculateClass).mockResolvedValue({ recalculated: 3, failed: 0 });
    vi.mocked(gradingApi.exportClassGrades).mockResolvedValue();
    renderApp('/grading');
    await screen.findByRole('link', { name: 'Bautista, Ana' });
    await userEvent.click(screen.getAllByRole('button', { name: /Recalculate/ })[0]);
    expect(await screen.findByText('Recalculated 3 students.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'CSV' }));
    await userEvent.click(screen.getByRole('button', { name: 'Excel' }));
    expect(gradingApi.exportClassGrades).toHaveBeenCalledWith('midterm', 'c1', 'csv');
    expect(gradingApi.exportClassGrades).toHaveBeenCalledWith('midterm', 'c1', 'xlsx');
  });

  it('links each student to how their grade was computed', async () => {
    renderApp('/grading');
    const anaRow = (await screen.findByRole('link', { name: 'Bautista, Ana' })).closest('tr');
    expect(within(anaRow).getByRole('link', { name: 'View calculation for Bautista, Ana' })).toHaveAttribute('href', '/grading/midterm/student/s1?classId=c1');
    expect(within(anaRow).queryByRole('button', { name: /Recalculate/ })).not.toBeInTheDocument(); // recalculating one student lives on the report
  });

  it('prints the class sheet', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderApp('/grading');
    await screen.findByRole('link', { name: 'Bautista, Ana' });
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalled();
    print.mockRestore();
  });
});

describe('individual grade report', () => {
  it('shows the transparent breakdown and the final result', async () => {
    vi.mocked(gradingApi.getStudentGrade).mockResolvedValue({
      period: 'MIDTERM',
      class: { id: 'c1', subjectCode: 'IT 101', subjectTitle: 'Introduction to Computing', section: 'BSIT-1A', schoolYear: '2026-2027', semester: 'FIRST' },
      configuration,
      grade: { ...ana, student: { id: 's1', studentNumber: '2026-001', fullName: 'Bautista, Ana', course: 'BSIT', yearLevel: 1, section: 'A' }, lastCalculatedAt: '2026-11-22T00:00:00Z' },
    });
    renderApp('/grading/midterm/student/s1?classId=c1');
    expect(await screen.findByRole('heading', { name: 'Bautista, Ana' })).toBeInTheDocument();
    expect(gradingApi.getStudentGrade).toHaveBeenCalledWith('midterm', 'c1', 's1');

    const breakdown = screen.getByRole('region', { name: 'Midterm grade' });
    const exam = within(breakdown).getByRole('rowheader', { name: 'Exam (Mid-term)' }).closest('tr');
    expect(within(exam).getByText('80.00%')).toBeInTheDocument();
    expect(within(exam).getByText('40%')).toBeInTheDocument();
    expect(within(exam).getByText('32')).toBeInTheDocument();
    expect(within(breakdown).getByText('Present 9 · Excused 0 · Absent 1')).toBeInTheDocument();

    const result = screen.getByRole('region', { name: 'Midterm result' });
    expect(within(result).getByText('84.10%')).toBeInTheDocument();
    expect(within(result).getByText('84%')).toBeInTheDocument();
    expect(within(result).getByText('2.1')).toBeInTheDocument();

    vi.mocked(gradingApi.exportStudentReport).mockResolvedValue();
    await userEvent.click(screen.getByRole('button', { name: 'Excel' }));
    expect(gradingApi.exportStudentReport).toHaveBeenCalledWith('midterm', 'c1', 's1', 'xlsx');
  });

  it('recalculates this student, showing the calculating animation until the new figures are ready', async () => {
    const report = (percentage) => ({
      period: 'MIDTERM',
      class: { id: 'c1', subjectCode: 'IT 101', subjectTitle: 'Introduction to Computing', section: 'BSIT-1A', schoolYear: '2026-2027', semester: 'FIRST' },
      configuration,
      grade: { ...ana, percentage, student: { id: 's1', studentNumber: '2026-001', fullName: 'Bautista, Ana', course: 'BSIT', yearLevel: 1, section: 'A' } },
    });
    vi.mocked(gradingApi.getStudentGrade).mockResolvedValue(report(84.1));
    let finish;
    vi.mocked(gradingApi.recalculateStudent).mockImplementation(() => new Promise((resolve) => { finish = () => resolve({ recalculated: 1, failed: 0 }); }));
    renderApp('/grading/midterm/student/s1?classId=c1');
    expect(await screen.findByRole('region', { name: 'Midterm result' })).toHaveTextContent('84.10%');

    await userEvent.click(screen.getByRole('button', { name: 'Recalculate' }));
    expect(gradingApi.recalculateStudent).toHaveBeenCalledWith('c1', 's1');
    expect(screen.getByRole('status')).toHaveTextContent('Calculating Bautista, Ana’s grade');
    expect(screen.queryByRole('region', { name: 'Midterm result' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recalculate' })).toBeDisabled();

    vi.mocked(gradingApi.getStudentGrade).mockResolvedValue(report(90));
    finish();
    expect(await screen.findByRole('region', { name: 'Midterm result' }, { timeout: 3000 })).toHaveTextContent('90.00%');
    expect(screen.getByText('Recalculated Bautista, Ana.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recalculate' })).toBeEnabled();
  });

  it('lists lacking requirements and the INC deadline', async () => {
    vi.mocked(gradingApi.getStudentGrade).mockResolvedValue({
      period: 'OVERALL',
      class: { id: 'c1', subjectCode: 'IT 101', subjectTitle: 'Intro', section: 'BSIT-1A', schoolYear: '2026-2027', semester: 'FIRST' },
      configuration,
      grade: {
        ...ben, period: 'OVERALL', components: [], incDeadline: '2027-12-18T00:00:00.000Z',
        missingItems: [{ period: 'MIDTERM', component: 'EXAM', componentLabel: 'Exam (Mid-term)', id: 'e1', title: 'Midterm Exam' }],
        periodResults: { MIDTERM: { status: 'INCOMPLETE', percentage: null, grade: null, weight: 40, weightedContribution: null }, FINALS: { status: 'COMPLETE', percentage: 100, grade: 1, weight: 60, weightedContribution: 60 } },
        periods: { MIDTERM: ben, FINALS: { ...ana, period: 'FINALS' } },
        student: { id: 's2', studentNumber: '2026-002', fullName: 'Cruz, Ben', course: 'BSIT', yearLevel: 1, section: 'A' },
      },
    });
    renderApp('/grading/overall/student/s2?classId=c1');
    expect(await screen.findByText('Lacking requirements')).toBeInTheDocument();
    expect(screen.getByText('Midterm — Midterm Exam (Exam (Mid-term))')).toBeInTheDocument();
    expect(screen.getByText('Incomplete (INC)')).toBeInTheDocument();
    expect(screen.getByText(/Dec 18, 2027/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Final grade computation' })).toHaveTextContent('60');
  });
});

describe('grading sheet of a class that computes all scores as one', () => {
  it('says so, and shows Midterm for reference beside the whole term', async () => {
    const overallRow = { ...ana, period: 'OVERALL', components: [], periodResults: { MIDTERM: { status: 'COMPLETE', percentage: 80, grade: 2.5, weight: 0 }, FINALS: { status: 'COMPLETE', percentage: 84.1, grade: 2.1, weight: 100 } } };
    vi.mocked(gradingApi.getClassGrades).mockResolvedValue({ ...sheet, period: 'OVERALL', configuration: { ...configuration, combined: true, periodWeights: { MIDTERM: 0, FINALS: 100 } }, rows: [overallRow] });
    renderApp('/grading?period=overall');
    expect(await screen.findByText(/all Midterm and Finals scores computed as one \(no period weights\)/)).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Whole term/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Midterm.*for reference/ })).toBeInTheDocument();
    expect(screen.queryByText(/Midterm × /)).not.toBeInTheDocument();
  });
});

describe('grading criteria (per class)', () => {
  const admin = { id: 'a1', name: 'Registrar Admin', email: 'admin@evsu.edu.ph', role: 'ADMIN', status: 'ACTIVE' };
  const secondClass = { ...sampleClass, id: 'c2', subjectCode: 'IT 202', subjectTitle: 'Data Structures', section: 'BSIT-2B' };
  const list = (examLabel, records = 0) => [
    { key: 'ATTENDANCE', label: 'Attendance', weight: 10, source: 'attendance', records },
    { key: 'WRITTEN', label: 'Written Tasks/Quizzes', weight: 30, source: 'writtenQuizzes', records: 3 },
    { key: 'PERFORMANCE', label: 'Performance Tasks/Assignments', weight: 20, source: 'performanceActivities', records },
    { key: 'EXAM', label: examLabel, weight: 40, source: 'examinations', records },
  ];
  const criteriaFor = (cls, overrides = {}) => ({
    class: { id: cls.id, subjectCode: cls.subjectCode, subjectTitle: cls.subjectTitle, section: cls.section, status: 'ACTIVE' },
    isDefault: true, updatedAt: null, maxComponents: 12,
    periodWeights: { MIDTERM: 40, FINALS: 60 },
    periods: { MIDTERM: { label: 'Midterm Grade', components: list('Exam (Mid-term)') }, FINALS: { label: 'Final Grade', components: list('Exam (Final Exam)') } },
    gradeConversion: { passingGrade: 3, table: [{ minPercent: 95, maxPercent: 100, grade: 1 }, { minPercent: 75, maxPercent: 75, grade: 3 }], remarks: [{ minGrade: 1, maxGrade: 1.4, label: 'Excellent' }] },
    incompleteRule: { complianceMonths: 12, lapseGrade: 5 },
    ...overrides,
  });
  const retype = async (input, value) => {
    await userEvent.clear(input);
    await userEvent.type(input, value);
  };

  beforeEach(() => {
    vi.mocked(classesApi.listClasses).mockResolvedValue([sampleClass, secondClass]);
    vi.mocked(gradingApi.getClassCriteria).mockImplementation(async (classId) => criteriaFor(classId === 'c2' ? secondClass : sampleClass, classId === 'c2' ? { isDefault: false, updatedAt: '2026-11-20T00:00:00Z', periodWeights: { MIDTERM: 50, FINALS: 50 } } : {}));
  });

  it('lives under Settings, with a dropdown to choose the class whose criteria are shown', async () => {
    const { router } = renderApp('/grading/settings'); // old address still works
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/grading'));
    expect(await screen.findByRole('heading', { name: 'Grading criteria of IT 101 · BSIT-1A' })).toBeInTheDocument();
    expect(gradingApi.getClassCriteria).toHaveBeenCalledWith('c1');
    expect(screen.getByText(/uses the default criteria/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Use the default criteria/ })).not.toBeInTheDocument();

    const picker = screen.getByRole('combobox', { name: 'Class' });
    expect(within(picker).getAllByRole('option').map((o) => o.textContent)).toEqual(['IT 101 · BSIT-1A — Introduction to Computing', 'IT 202 · BSIT-2B — Data Structures']);
    await userEvent.selectOptions(picker, 'c2');
    expect(await screen.findByRole('heading', { name: 'Grading criteria of IT 202 · BSIT-2B' })).toBeInTheDocument();
    expect(gradingApi.getClassCriteria).toHaveBeenCalledWith('c2');
    expect(screen.getByText(/has its own criteria, last changed/)).toBeInTheDocument();
    expect(screen.getAllByText('50%')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Use the default criteria/ })).toBeInTheDocument();
  });

  it('can compute all scores of the term as one: no period weights to fill in', async () => {
    let saved = criteriaFor(sampleClass);
    vi.mocked(gradingApi.getClassCriteria).mockImplementation(async () => saved);
    vi.mocked(gradingApi.saveClassCriteria).mockImplementation(async (_id, body) => { saved = criteriaFor(sampleClass, { isDefault: false, combined: body.combined }); return saved; });
    renderApp('/settings/grading');
    expect(await screen.findByText('By period')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Edit criteria/ }));
    expect(screen.getByLabelText('Midterm weight (%)')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: /All as one/ }));
    expect(screen.queryByLabelText('Midterm weight (%)')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Period weights in the final grade' })).not.toBeInTheDocument();
    expect(screen.getByText(/components below over the records of the whole term/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Save criteria' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Save/ }));
    await waitFor(() => expect(gradingApi.saveClassCriteria).toHaveBeenCalled());
    expect(vi.mocked(gradingApi.saveClassCriteria).mock.calls[0][1]).toMatchObject({ combined: true, periodWeights: { MIDTERM: 40, FINALS: 60 } });
    // Shown as the class's method once saved, still without period weights.
    expect(await screen.findByText('All as one')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Period weights in the final grade' })).not.toBeInTheDocument());
  }, 20000);

  it('period weights balance themselves: changing one sets the other so they total 100%', async () => {
    renderApp('/settings/grading');
    await userEvent.click(await screen.findByRole('button', { name: /Edit criteria/ }));
    const midterm = screen.getByLabelText('Midterm weight (%)');
    const finals = screen.getByLabelText('Finals weight (%)');
    await retype(finals, '70');
    expect(midterm).toHaveValue('30');
    await retype(midterm, '45.5');
    expect(finals).toHaveValue('54.5');
    expect(screen.getAllByText('Total 100%').length).toBeGreaterThan(0);
    await userEvent.clear(midterm); // an empty box counts as 0, so the other becomes 100
    expect(finals).toHaveValue('100');
    expect(screen.getAllByText('Total 100%').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Save criteria' })).toBeEnabled();
    await userEvent.type(midterm, 'abc'); // not a number: the other one waits, and it cannot be saved
    expect(finals).toHaveValue('100');
    expect(screen.getByRole('button', { name: 'Save criteria' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Class' })).toBeDisabled(); // finish this class first
  });

  it('Midterm and Finals are managed separately: components are added, renamed and removed per period', async () => {
    vi.mocked(gradingApi.saveClassCriteria).mockImplementation(async (classId, body) => {
      const saved = criteriaFor(sampleClass, {
        isDefault: false, updatedAt: '2026-12-03T00:00:00Z', periodWeights: body.periodWeights,
        periods: Object.fromEntries(Object.entries(body.periods).map(([k, v]) => [k, { label: k, components: v.components.map((c) => ({ ...c, source: 'x', records: 0 })) }])),
      });
      vi.mocked(gradingApi.getClassCriteria).mockResolvedValue(saved); // what the server answers from then on
      return saved;
    });
    renderApp('/settings/grading');
    await userEvent.click(await screen.findByRole('button', { name: /Edit criteria/ }));

    // Add "Projects" to Midterm: Finals is not touched.
    await userEvent.type(screen.getByLabelText('Name of the new Midterm component'), 'Projects');
    await userEvent.click(screen.getByRole('button', { name: 'Add component to Midterm' }));
    expect(screen.getByLabelText('Projects weight (Midterm)')).toHaveValue('0');
    expect(screen.queryByLabelText('Projects weight (Finals)')).not.toBeInTheDocument();

    // Remove the quizzes from Midterm only, rename the Midterm exam, and give Projects their weight.
    await userEvent.click(screen.getByRole('button', { name: 'Remove Written Tasks/Quizzes from Midterm' }));
    expect(screen.queryByLabelText('Written Tasks/Quizzes weight (Midterm)')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Written Tasks/Quizzes weight (Finals)')).toHaveValue('30');
    expect(screen.getAllByText('Total 70% (must be 100%)')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Save criteria' })).toBeDisabled();
    await retype(screen.getByLabelText('Midterm component 3 name'), 'Midterm Examination');
    await retype(screen.getByLabelText('Projects weight (Midterm)'), '30');

    // Finals can take the same component (one page, one set of records) from the "Or add" list; what was removed can come back.
    expect(screen.getByRole('button', { name: 'Add Written Tasks/Quizzes to Midterm' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add Projects to Finals' }));
    expect(screen.getByLabelText('Projects weight (Finals)')).toHaveValue('0');

    await userEvent.click(screen.getByRole('button', { name: 'Save criteria' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save the grading criteria of IT 101 · BSIT-1A?' });
    expect(dialog).toHaveTextContent('Your other classes are not affected.');
    expect(dialog).toHaveTextContent('Removed: Written Tasks/Quizzes from Midterm (3 records)');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save and recalculate' }));

    await waitFor(() => expect(gradingApi.saveClassCriteria).toHaveBeenCalled());
    const [classId, sent] = vi.mocked(gradingApi.saveClassCriteria).mock.calls[0];
    expect(classId).toBe('c1');
    expect(sent.periodWeights).toEqual({ MIDTERM: 40, FINALS: 60 });
    const added = sent.periods.MIDTERM.components.at(-1).key;
    expect(added).toMatch(/^CUSTOM_[A-Z]{8}$/);
    expect(sent.periods.MIDTERM.components).toEqual([
      { key: 'ATTENDANCE', label: 'Attendance', weight: 10 }, { key: 'PERFORMANCE', label: 'Performance Tasks/Assignments', weight: 20 },
      { key: 'EXAM', label: 'Midterm Examination', weight: 40 }, { key: added, label: 'Projects', weight: 30 },
    ]);
    expect(sent.periods.FINALS.components.map((c) => [c.key, c.label, c.weight])).toEqual([
      ['ATTENDANCE', 'Attendance', 10], ['WRITTEN', 'Written Tasks/Quizzes', 30], ['PERFORMANCE', 'Performance Tasks/Assignments', 20], ['EXAM', 'Exam (Final Exam)', 40], [added, 'Projects', 0],
    ]);
    expect(await screen.findByText('Grading criteria saved for IT 101 · BSIT-1A. Its grades were recalculated.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save criteria' })).not.toBeInTheDocument(); // back to reading
    expect(screen.getAllByText('Projects')).toHaveLength(2);
  }, 20000);

  it('shows why a save was refused, and puts a class back on the default criteria', async () => {
    vi.mocked(gradingApi.saveClassCriteria).mockRejectedValue(new ApiClientError({ status: 422, code: 'VALIDATION_ERROR', message: 'invalid', details: [{ field: 'periods.MIDTERM.components', message: 'Midterm component weights must add up to 100%' }] }));
    vi.mocked(gradingApi.resetClassCriteria).mockImplementation(async () => {
      vi.mocked(gradingApi.getClassCriteria).mockResolvedValue(criteriaFor(secondClass)); // what the server answers from then on
      return criteriaFor(secondClass);
    });
    renderApp('/settings/grading?classId=c2');
    await userEvent.click(await screen.findByRole('button', { name: /Edit criteria/ }));
    await userEvent.type(screen.getByLabelText('Midterm component 1 name'), ' (class sessions)');
    await userEvent.click(screen.getByRole('button', { name: 'Save criteria' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save and recalculate' }));
    expect(await screen.findByText('Midterm component weights must add up to 100%')).toBeInTheDocument();
    expect(vi.mocked(gradingApi.saveClassCriteria).mock.calls[0][0]).toBe('c2');

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: /Use the default criteria/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Use the default criteria for IT 202 · BSIT-2B?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Use the default criteria' }));
    await waitFor(() => expect(gradingApi.resetClassCriteria).toHaveBeenCalledWith('c2'));
    expect(await screen.findByText(/IT 202 · BSIT-2B now uses the default criteria/)).toBeInTheDocument();
    expect(await screen.findByText(/uses the default criteria \(the official/)).toBeInTheDocument();
  }, 20000);

  it('is not open to the administrator, and asks for a class when there is none', async () => {
    vi.mocked(classesApi.listClasses).mockResolvedValue([]);
    const first = renderApp('/settings/grading');
    expect(await screen.findByText('Create a class first')).toBeInTheDocument();
    expect(gradingApi.getClassCriteria).not.toHaveBeenCalled();
    first.unmount();

    vi.mocked(authApi.restoreSession).mockResolvedValue(admin);
    renderApp('/settings/grading');
    expect(await screen.findByText(/access/i)).toBeInTheDocument();
    expect(gradingApi.getClassCriteria).not.toHaveBeenCalled();
  });
});
