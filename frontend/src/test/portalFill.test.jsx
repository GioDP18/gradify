import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fs from 'node:fs';
import path from 'node:path';
import { renderApp, instructor, sampleClass } from './renderApp';
import * as authApi from '../services/authApi';
import * as classesApi from '../services/classesApi';
import * as gradingApi from '../services/gradingApi';

vi.mock('../services/authApi', () => ({ restoreSession: vi.fn(), login: vi.fn(), logout: vi.fn() }));
vi.mock('../services/classesApi', () => ({ listClasses: vi.fn() }));
vi.mock('../services/gradingApi', () => ({
  getClassGrades: vi.fn(),
  getStudentGrade: vi.fn(),
  recalculateClass: vi.fn(),
  exportClassGrades: vi.fn(),
}));

const component = (key, label, weight) => ({ key, label, weight, percentage: 90, weightedContribution: 9, rawScore: 9, maxScore: 10 });
const parts = [component('ATTENDANCE', 'Attendance', 10), component('WRITTEN', 'Written Tasks/Quizzes', 30), component('PERFORMANCE', 'Performance Tasks/Assignments', 20), component('EXAM', 'Exam', 40)];
const configuration = {
  version: 1,
  periodWeights: { MIDTERM: 40, FINALS: 60 },
  periods: { MIDTERM: { label: 'Midterm Grade', components: parts }, FINALS: { label: 'Final Grade', components: parts } },
  passingGrade: 3,
};
const row = (n, name, extra) => ({
  studentId: `s${n}`, studentNumber: `2026-1000${n}`, fullName: name, period: 'MIDTERM', current: true, calcStatus: 'CURRENT', completionStatus: 'COMPLETE',
  percentage: 84.126, roundedPercent: 84, grade: 2.1, remarks: 'Very Good', components: parts, missingItems: [], emptyComponents: [], ...extra,
});
const rows = [
  row(1, 'Bautista, Ana'),
  row(2, 'Cruz, Ben', { completionStatus: 'INCOMPLETE', percentage: null, roundedPercent: null, grade: null, remarks: 'INC' }),
  row(3, 'Dizon, Carla', { current: false, calcStatus: 'PENDING', completionStatus: null, percentage: null, grade: null, remarks: null }),
  row(4, 'Flores, Dan', { percentage: 96, roundedPercent: 96, grade: 1 }),
];
const summary = {
  totalStudents: 4, complete: 2, incomplete: 1, notComputable: 0, dropped: 0, lapsed: 0, pending: 1,
  averagePercentage: 90, highestGrade: 1, lowestGrade: 2.1, passed: 2, distribution: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(authApi.restoreSession).mockResolvedValue(instructor);
  vi.mocked(classesApi.listClasses).mockResolvedValue([sampleClass]);
  vi.mocked(gradingApi.getClassGrades).mockResolvedValue({ period: 'MIDTERM', class: { id: 'c1' }, configuration, summary, rows });
});
afterEach(() => {
  delete document.documentElement.dataset.gradifyHelper;
});

describe('Fill in the portal (Grading page)', () => {
  it('shows how to install the helper when the browser does not have it', { timeout: 30000 }, async () => {
    const user = userEvent.setup();
    renderApp('/grading');
    await screen.findByRole('link', { name: 'Bautista, Ana' }, { timeout: 15000 });
    await user.click(screen.getByRole('button', { name: 'Fill in the portal' }));

    const dialog = await screen.findByRole('dialog', { name: 'Fill in the portal' });
    expect(within(dialog).getByRole('link', { name: /Download the helper/ })).toHaveAttribute('href', '/gradify-portal-helper.zip');
    expect(within(dialog).getByText(/Load unpacked/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Send .* to the helper/ })).not.toBeInTheDocument();
  });

  it('sends each student number with the chosen kind of grade to the helper', async () => {
    document.documentElement.dataset.gradifyHelper = '1.0.0';
    const received = [];
    const helper = (event) => {
      if (event.data?.source !== 'gradify') return;
      received.push(event.data.payload);
      // A real browser stamps the page's own address on the answer; the test browser does not, so it is set here.
      window.dispatchEvent(new MessageEvent('message', { origin: window.location.origin, data: { source: 'gradify-helper', type: 'GRADIFY_PORTAL_GRADES_RESULT', id: event.data.id, ok: true } }));
    };
    window.addEventListener('message', helper);
    try {
      const user = userEvent.setup();
      renderApp('/grading');
      await screen.findByRole('link', { name: 'Bautista, Ana' }, { timeout: 15000 });
      await user.click(screen.getByRole('button', { name: 'Fill in the portal' }));
      const dialog = await screen.findByRole('dialog', { name: 'Fill in the portal' });

      // Ana and Dan have grades, Ben is INC, Carla is waiting to be recalculated.
      expect(within(dialog).getByText(/3/, { selector: 'strong' })).toBeInTheDocument();
      expect(within(dialog).getByText(/1 grade is waiting to be recalculated/)).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Send 3 grades to the helper' }));
      expect(await within(dialog).findByText(/The helper has 3 grades ready \(Midterm\)/)).toBeInTheDocument();
      expect(received[0]).toMatchObject({ period: 'midterm', periodLabel: 'Midterm', valueLabel: 'Grade (1.0 to 5.0)' });
      expect(received[0].students).toEqual([
        { studentNumber: '2026-10001', name: 'Bautista, Ana', value: '2.1' },
        { studentNumber: '2026-10002', name: 'Cruz, Ben', value: 'INC' },
        { studentNumber: '2026-10003', name: 'Dizon, Carla', value: '' },
        { studentNumber: '2026-10004', name: 'Flores, Dan', value: '1.0' },
      ]);

      // Percentages, without INC and DRP.
      await user.click(within(dialog).getByRole('button', { name: 'Done' }));
      await user.click(screen.getByRole('button', { name: 'Fill in the portal' }));
      const again = await screen.findByRole('dialog', { name: 'Fill in the portal' });
      await user.click(within(again).getByRole('button', { name: 'Percentage' }));
      await user.click(within(again).getByRole('checkbox', { name: /Write INC and DRP/ }));
      await user.click(within(again).getByRole('button', { name: 'Send 2 grades to the helper' }));
      await within(again).findByText(/The helper has 2 grades ready/);
      expect(received[1].students.map((s) => s.value)).toEqual(['84.13', '', '', '96.00']);
    } finally {
      window.removeEventListener('message', helper);
    }
  }, 20000);

  it('says so when the helper does not answer', async () => {
    document.documentElement.dataset.gradifyHelper = '1.0.0';
    const user = userEvent.setup();
    renderApp('/grading');
    await screen.findByRole('link', { name: 'Bautista, Ana' }, { timeout: 15000 });
    await user.click(screen.getByRole('button', { name: 'Fill in the portal' }));
    const dialog = await screen.findByRole('dialog', { name: 'Fill in the portal' });
    await user.click(within(dialog).getByRole('button', { name: 'Send 3 grades to the helper' }));
    expect(await within(dialog).findByText(/The helper did not answer/, {}, { timeout: 6000 })).toBeInTheDocument();
  }, 20000);
});

describe('the helper on a portal page', () => {
  // The helper is a plain browser script, so it is loaded here the way the browser loads it.
  // eslint-disable-next-line no-eval
  (0, eval)(fs.readFileSync(path.resolve(__dirname, '../../extension/core.js'), 'utf8'));
  const Fill = globalThis.GradifyFill;
  const students = [
    { studentNumber: '2026-10001', name: 'Bautista, Ana', value: '2.1' },
    { studentNumber: '2026-10002', name: 'Cruz, Ben', value: 'INC' },
    { studentNumber: '2026-10003', name: 'Dizon, Carla', value: '' },
    { studentNumber: '2026-10004', name: 'Flores, Dan', value: '1.0' },
  ];
  const page = (html) => {
    document.body.innerHTML = html;
    return (number) => [...document.querySelectorAll('tr')].find((tr) => tr.textContent.includes(number));
  };
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('types each grade into the box in that student’s row and leaves other rows alone', () => {
    const rowOf = page(`
      <input type="search" value="" aria-label="Search students" />
      <table>
        <thead><tr><th>#</th><th>Student</th><th>ID number</th><th>Final grade</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>DAN FLORES</td><td>2026 - 10004</td><td><input type="text" /></td></tr>
          <tr><td>2</td><td>ANA BAUTISTA</td><td>2026-10001</td><td><input type="text" /></td></tr>
          <tr><td>3</td><td>SOMEONE ELSE</td><td>2026-99999</td><td><input type="text" /></td></tr>
          <tr><td>4</td><td>CARLA DIZON</td><td>202610003</td><td><input type="text" /></td></tr>
          <tr><td>5</td><td>BEN CRUZ</td><td>2026-10002</td><td><input type="text" value="3.0" /></td></tr>
        </tbody>
      </table>`);
    const heard = [];
    document.addEventListener('input', (e) => heard.push(e.target.value));

    const result = Fill.fill(document, students, { period: 'overall' });
    const box = (number) => rowOf(number).querySelector('input');
    expect(box('2026 - 10004').value).toBe('1.0');
    expect(box('2026-10001').value).toBe('2.1');
    expect(box('2026-99999').value).toBe('');
    expect(box('202610003').value).toBe('');
    expect(box('2026-10002').value).toBe('3.0'); // already had a different grade: not replaced
    expect(document.querySelector('input[type="search"]').value).toBe('');
    expect(heard).toEqual(['1.0', '2.1']); // the page was told, as if someone typed
    expect(result.others).toBe(1);
    expect(Object.fromEntries(result.results.map((r) => [r.student.name, r.status]))).toEqual({
      'Flores, Dan': 'filled', 'Bautista, Ana': 'filled', 'Dizon, Carla': 'nograde', 'Cruz, Ben': 'kept',
    });

    // Asked to replace, it overwrites the different grade; a second look changes nothing.
    Fill.fill(document, students, { period: 'overall', replace: true });
    expect(box('2026-10002').value).toBe('INC');
    expect(Fill.fill(document, students, {}).results.map((r) => r.status).sort()).toEqual(['nograde', 'same', 'same', 'same']);

    Fill.unmarkAll(document);
    expect(document.querySelector('[data-gradify-fill]')).toBeNull();
  });

  it('picks the column for the period, and asks when it cannot tell', () => {
    const rowOf = page(`
      <table>
        <tr><th>Student No.</th><th>Midterm</th><th>Final Grade</th><th>Remarks</th></tr>
        <tr><td>2026-10001</td><td><input name="m1" /></td><td><input name="f1" /></td><td><input name="r1" /></td></tr>
        <tr><td>2026-10004</td><td><input name="m2" /></td><td><input name="f2" /></td><td><input name="r2" /></td></tr>
      </table>`);
    Fill.fill(document, students, { period: 'midterm' });
    expect([...rowOf('2026-10001').querySelectorAll('input')].map((i) => i.value)).toEqual(['2.1', '', '']);
    Fill.fill(document, students, { period: 'overall' });
    expect([...rowOf('2026-10004').querySelectorAll('input')].map((i) => i.value)).toEqual(['1.0', '1.0', '']);

    page(`
      <table>
        <tr><td>2026-10001</td><td><input /></td><td><input id="second" /></td></tr>
        <tr><td>2026-10004</td><td><input /></td><td><input /></td></tr>
      </table>`);
    const unsure = Fill.fill(document, students, {});
    expect(unsure.needsChoice).toBe(true);
    expect(unsure.results).toEqual([]);
    // The instructor clicks a box; that column is used for everyone.
    const slot = Fill.slotForBox(document.getElementById('second'), students);
    Fill.fill(document, students, { slot });
    expect([...document.querySelectorAll('input')].map((i) => i.value)).toEqual(['', '2.1', '', '1.0']);
  });

  it('finds the control for the next page, and none on the last page', () => {
    const bar = (html) => {
      page(`<table><tr><th>ID</th><th>Grade</th></tr><tr id="row"><td>2026-10001</td><td><input /></td></tr></table>${html}`);
      return Fill.findNext(document, document.getElementById('row'));
    };
    expect(bar('<div><button>‹</button><button class="active">1</button><button>2</button><button id="n">›</button></div>').el.id).toBe('n');
    expect(bar('<div><button>‹</button><button>1</button><button class="active">2</button><button id="n" disabled>›</button></div>')).toBeNull();
    // Page numbers only, and a list item switched off on the last page.
    expect(bar('<ul><li class="active"><a href="#">1</a></li><li><a href="#" id="n">2</a></li></ul>').el.id).toBe('n');
    expect(bar('<ul><li><a href="#">1</a></li><li class="next disabled"><a href="#">Next</a></li></ul>')).toBeNull();
    // A link that loads another page is reported, so the helper does not leave unsaved grades behind.
    expect(bar('<a href="/grades?page=2" rel="next">Next</a>')).toMatchObject({ leavesPage: true });
    expect(bar('<a href="#" class="paginate_button next">Next</a>')).toMatchObject({ leavesPage: false });
    // A button that would send the form is never pressed.
    page('<form><table><tr id="row"><td>2026-10001</td><td><input /></td></tr></table><button>Next</button></form>');
    expect(Fill.findNext(document, document.getElementById('row'))).toBeNull();
    expect(bar('<p>No pages here</p>')).toBeNull();
  });

  it('chooses from a list, and skips a number box that cannot hold INC', () => {
    const rowOf = page(`
      <table>
        <tr><th>ID</th><th>Grade</th></tr>
        <tr><td>2026-10001</td><td><select><option value="">Select</option><option value="21">2.1</option><option value="10">1.0</option></select></td></tr>
        <tr><td>2026-10004</td><td><select><option value="">Select</option><option>1</option><option>INC</option></select></td></tr>
      </table>
      <div class="card"><span>2026-10002</span><input type="number" /></div>`);
    const result = Fill.fill(document, students, {});
    expect(rowOf('2026-10001').querySelector('select').value).toBe('21');
    expect(rowOf('2026-10004').querySelector('select').value).toBe('1');
    expect(result.needsChoice).toBe(false);
  });
});
