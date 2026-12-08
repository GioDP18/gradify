/**
 * Grading criteria per class: each instructor manages the criteria of each of their classes
 * (period weights, and the components: rename, re-weight, add, remove). The administrator has
 * no part in it.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createApp } from '../src/app.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { ComponentItem } from '../src/models/assessments.js';
import { useTestDatabase } from './helpers/db.js';
import { instructorSession, adminSession, validStudent, validClass } from './helpers/factories.js';

useTestDatabase();
const app = createApp();

let me;
let cls;
let ana;
const PROJECTS = 'CUSTOM_PROJECTS';

const criteriaOf = async (session, classId) => (await session.get(`/api/grading/configuration?classId=${classId}`)).body.data;
const grade = async (period, classId = cls.id) => (await me.get(`/api/grading/${period}/student/${ana.id}?classId=${classId}`)).body.data;

async function item(path, period, scoreValue, classId = cls.id) {
  const created = await me.post(`/api/${path}`, { classId, title: `${path} ${period}`, period, date: '2026-09-10', maxScore: 100 });
  if (created.status !== 201) throw new Error(`item not created: ${created.status} ${JSON.stringify(created.body)}`);
  const saved = await me.put(`/api/${path}/${created.body.data.id}/scores`, { revision: 0, scores: [{ studentId: ana.id, score: scoreValue }] });
  if (saved.status !== 200) throw new Error(`score not saved: ${saved.status} ${JSON.stringify(saved.body)}`);
  return created.body.data;
}

/** Ana: attendance 100%, quizzes 80, activities 90, exam 70 (Midterm) and 90 (Finals): Midterm 80%, Finals 88%, overall 84.8% → 2.0. */
async function records() {
  for (const [period, date, exam] of [['MIDTERM', '2026-08-03', 70], ['FINALS', '2026-10-05', 90]]) {
    await me.post('/api/attendance/sessions', { classId: cls.id, period, sessionDate: date });
    await item('quizzes', period, 80);
    await item('activities', period, 90);
    await item('examinations', period, exam);
  }
}

/** The class's criteria as the page sends them back, after `change(periods, periodWeights)` edited them. */
async function edited(change, classId = cls.id) {
  const current = await criteriaOf(me, classId);
  const body = {
    classId,
    periodWeights: { ...current.periodWeights },
    periods: Object.fromEntries(['MIDTERM', 'FINALS'].map((p) => [p, { components: current.periods[p].components.map(({ key, label, weight }) => ({ key, label, weight })) }])),
  };
  change(body.periods, body.periodWeights);
  return body;
}
const setWeights = (list, weights) => list.forEach((c) => { if (weights[c.key] !== undefined) c.weight = weights[c.key]; });

beforeEach(async () => {
  me = await instructorSession(app);
  cls = (await me.post('/api/classes', validClass())).body.data;
  ana = (await me.post(`/api/students?classId=${cls.id}`, validStudent({ firstName: 'Ana', lastName: 'Bautista' }))).body.data;
});

describe('grading criteria per class', () => {
  it('a class starts with the default criteria, and its scored components are listed with the class', async () => {
    const criteria = await criteriaOf(me, cls.id);
    expect(criteria).toMatchObject({ isDefault: true, periodWeights: { MIDTERM: 40, FINALS: 60 }, class: { id: cls.id } });
    expect(criteria.periods.MIDTERM.components.map((c) => [c.key, c.weight, c.records])).toEqual([['ATTENDANCE', 10, 0], ['WRITTEN', 30, 0], ['PERFORMANCE', 20, 0], ['EXAM', 40, 0]]);
    expect(criteria.gradeConversion.passingGrade).toBe(3);

    const [listed] = (await me.get('/api/classes')).body.data;
    expect(listed.components.map((c) => [c.key, c.source, c.periods.join('+')])).toEqual([['WRITTEN', 'writtenQuizzes', 'MIDTERM+FINALS'], ['PERFORMANCE', 'performanceActivities', 'MIDTERM+FINALS'], ['EXAM', 'examinations', 'MIDTERM+FINALS']]);
  });

  it('changing one class recalculates that class only; other classes, other instructors and the administrator are kept out', async () => {
    await records();
    const second = (await me.post('/api/classes', validClass({ section: 'B' }))).body.data;
    expect((await grade('overall')).grade).toMatchObject({ grade: 2, completionStatus: 'COMPLETE' });

    const res = await me.put('/api/grading/configuration', await edited((_periods, weights) => Object.assign(weights, { MIDTERM: 70, FINALS: 30 })));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ isDefault: false, periodWeights: { MIDTERM: 70, FINALS: 30 } });

    // 0.7 × 80 + 0.3 × 88 = 82.4 → 82 → 2.3
    const overall = await grade('overall');
    expect(overall.grade.percentage).toBeCloseTo(82.4, 9);
    expect(overall.grade.grade).toBe(2.3);
    expect(overall.configuration).toMatchObject({ criteria: 'CLASS', periodWeights: { MIDTERM: 70, FINALS: 30 } });

    expect(await criteriaOf(me, second.id)).toMatchObject({ isDefault: true, periodWeights: { MIDTERM: 40, FINALS: 60 } });
    const audit = await AuditLog.findOne({ action: 'CLASS_CRITERIA_UPDATE' }).lean();
    expect(audit.newValue.periodWeights).toEqual({ MIDTERM: 70, FINALS: 30 });

    const other = await instructorSession(app);
    expect((await other.get(`/api/grading/configuration?classId=${cls.id}`)).status).toBe(404);
    expect((await other.put('/api/grading/configuration', await edited(() => {}))).status).toBe(404);
    expect((await other.del(`/api/grading/configuration?classId=${cls.id}`)).status).toBe(404);
    const admin = await adminSession(app);
    expect((await admin.get(`/api/grading/configuration?classId=${cls.id}`)).status).toBe(403);
    expect((await admin.put('/api/grading/configuration', await edited(() => {}))).status).toBe(403);
    expect((await criteriaOf(me, cls.id)).periodWeights).toEqual({ MIDTERM: 70, FINALS: 30 });
  });

  it('an added component gets its own items and counts toward the grade', async () => {
    await records();
    const body = await edited((periods) => {
      for (const p of ['MIDTERM', 'FINALS']) {
        setWeights(periods[p].components, { EXAM: 20 });
        periods[p].components.push({ key: PROJECTS, label: '  Projects  ', weight: 20 });
      }
    });
    const saved = await me.put('/api/grading/configuration', body);
    expect(saved.status).toBe(200);
    expect(saved.body.data.periods.FINALS.components.at(-1)).toMatchObject({ key: PROJECTS, label: 'Projects', weight: 20, source: 'custom', records: 0 });

    const [listed] = (await me.get('/api/classes')).body.data;
    expect(listed.components.at(-1)).toEqual({ key: PROJECTS, label: 'Projects', source: 'custom', periods: ['MIDTERM', 'FINALS'] });

    // No project yet: the period cannot be computed (weights are never moved to the other components).
    expect((await grade('midterm')).grade.completionStatus).toBe('NOT_COMPUTABLE');

    await item(`components/${PROJECTS}`, 'MIDTERM', 100);
    const finalsProject = await item(`components/${PROJECTS}`, 'FINALS', 100);
    expect(await ComponentItem.countDocuments({ class: cls.id, component: PROJECTS })).toBe(2);
    expect((await me.get(`/api/components/${PROJECTS}?classId=${cls.id}&period=FINALS`)).body.data.map((i) => i.id)).toEqual([finalsProject.id]);

    // Midterm: 10 + 24 + 18 + 70×20% + 100×20% = 86; Finals: 10 + 24 + 18 + 18 + 20 = 90.
    const midterm = await grade('midterm');
    expect(midterm.grade.percentage).toBeCloseTo(86, 9);
    expect(midterm.grade.components.map((c) => c.label)).toEqual(['Attendance', 'Written Tasks/Quizzes', 'Performance Tasks/Assignments', 'Exam (Mid-term)', 'Projects']);
    expect((await grade('finals')).grade.percentage).toBeCloseTo(90, 9);
    expect((await criteriaOf(me, cls.id)).periods.MIDTERM.components.at(-1).records).toBe(1); // counted per period

    // Items are reached only through their own component, in a class that has it, by its instructor.
    expect((await me.get(`/api/components/CUSTOM_OTHERS/${finalsProject.id}`)).status).toBe(404);
    expect((await me.get(`/api/components/CUSTOM_OTHERS?classId=${cls.id}`)).status).toBe(404);
    expect((await me.get(`/api/components/not-a-key?classId=${cls.id}`)).status).toBe(404);
    expect((await me.get(`/api/quizzes/${finalsProject.id}`)).status).toBe(404);
    const other = await instructorSession(app);
    expect((await other.get(`/api/components/${PROJECTS}/${finalsProject.id}/scores`)).status).toBe(404);
    expect((await other.get(`/api/components/${PROJECTS}?classId=${cls.id}`)).status).toBe(404);
  });

  it('a removed component stops counting (its records are kept), and the default criteria can be restored', async () => {
    await records();
    expect((await criteriaOf(me, cls.id)).periods.MIDTERM.components.find((c) => c.key === 'WRITTEN').records).toBe(1);
    const body = await edited((periods) => {
      for (const p of ['MIDTERM', 'FINALS']) {
        periods[p].components = periods[p].components.filter((c) => c.key !== 'WRITTEN');
        setWeights(periods[p].components, { PERFORMANCE: 50 });
      }
    });
    expect((await me.put('/api/grading/configuration', body)).status).toBe(200);

    // Midterm: 10 + 90×50% + 70×40% = 83; Finals: 10 + 45 + 36 = 91.
    const midterm = await grade('midterm');
    expect(midterm.grade.percentage).toBeCloseTo(83, 9);
    expect(midterm.grade.components.map((c) => c.key)).toEqual(['ATTENDANCE', 'PERFORMANCE', 'EXAM']);
    expect((await me.get('/api/classes')).body.data[0].components.map((c) => c.key)).toEqual(['PERFORMANCE', 'EXAM']);
    expect((await me.get(`/api/quizzes?classId=${cls.id}`)).body.data).toHaveLength(2); // still on record

    const reset = await me.del(`/api/grading/configuration?classId=${cls.id}`);
    expect(reset.status).toBe(200);
    expect(reset.body.data.isDefault).toBe(true);
    expect((await grade('midterm')).grade.percentage).toBeCloseTo(80, 9);
    expect((await grade('overall')).grade.grade).toBe(2);
    expect(await AuditLog.countDocuments({ action: 'CLASS_CRITERIA_RESET' })).toBe(1);
  });

  it('Midterm and Finals are managed separately: a component can be in one period only', async () => {
    await records();
    // Midterm gets Projects (exam 40 → 20); Finals drops the quizzes (activities 20 → 50).
    const body = await edited((periods) => {
      setWeights(periods.MIDTERM.components, { EXAM: 20 });
      periods.MIDTERM.components.push({ key: PROJECTS, label: 'Projects', weight: 20 });
      periods.FINALS.components = periods.FINALS.components.filter((c) => c.key !== 'WRITTEN');
      setWeights(periods.FINALS.components, { PERFORMANCE: 50 });
    });
    const saved = await me.put('/api/grading/configuration', body);
    expect(saved.status).toBe(200);
    expect(saved.body.data.periods.MIDTERM.components.map((c) => c.key)).toEqual(['ATTENDANCE', 'WRITTEN', 'PERFORMANCE', 'EXAM', PROJECTS]);
    expect(saved.body.data.periods.FINALS.components.map((c) => c.key)).toEqual(['ATTENDANCE', 'PERFORMANCE', 'EXAM']);

    const [listed] = (await me.get('/api/classes')).body.data;
    expect(listed.components.map((c) => [c.key, c.periods.join('+')])).toEqual([['WRITTEN', 'MIDTERM'], ['PERFORMANCE', 'MIDTERM+FINALS'], ['EXAM', 'MIDTERM+FINALS'], [PROJECTS, 'MIDTERM']]);

    await item(`components/${PROJECTS}`, 'MIDTERM', 100);
    // Midterm: 10 + 24 + 18 + 14 + 20 = 86. Finals needs no project: 10 + 90×50% + 90×40% = 91.
    expect((await grade('midterm')).grade.percentage).toBeCloseTo(86, 9);
    const finals = await grade('finals');
    expect(finals.grade.percentage).toBeCloseTo(91, 9);
    expect(finals.grade.components.map((c) => c.key)).toEqual(['ATTENDANCE', 'PERFORMANCE', 'EXAM']);
    expect((await grade('overall')).grade.percentage).toBeCloseTo(0.4 * 86 + 0.6 * 91, 9);
  });

  it('refuses criteria that are not valid, and changes to an archived class', async () => {
    const attempt = async (change) => me.put('/api/grading/configuration', await edited(change));
    const bad = [
      (_p, w) => Object.assign(w, { MIDTERM: 50, FINALS: 60 }), // periods do not total 100
      (p) => setWeights(p.MIDTERM.components, { EXAM: 30 }), // components do not total 100
      (p) => { for (const k of ['MIDTERM', 'FINALS']) p[k].components.push({ key: 'SOMETHING', label: 'Something', weight: 0 }); }, // unknown kind of component
      (p) => { for (const k of ['MIDTERM', 'FINALS']) p[k].components.push({ ...p[k].components[1] }); }, // the same component twice
      (p) => { for (const k of ['MIDTERM', 'FINALS']) p[k].components[1].label = '   '; }, // no name
      (p) => { for (const k of ['MIDTERM', 'FINALS']) p[k].components = []; },
      (p) => { p.MIDTERM.components = [null]; },
      (p) => { for (const k of ['MIDTERM', 'FINALS']) for (let i = 0; i < 9; i += 1) p[k].components.push({ key: `CUSTOM_EXTRA${'ABCDEFGHI'[i]}X`, label: `Extra ${i}`, weight: 0 }); }, // 13 components
    ];
    for (const change of bad) {
      const res = await attempt(change);
      expect(res.status).toBe(422);
      expect(JSON.stringify(res.body)).not.toMatch(/stack|TypeError/);
    }
    expect((await me.put('/api/grading/configuration', { classId: cls.id })).status).toBe(422);
    expect((await criteriaOf(me, cls.id)).isDefault).toBe(true);

    const valid = await edited((_p, w) => Object.assign(w, { MIDTERM: 50, FINALS: 50 }));
    await me.del(`/api/classes/${cls.id}`); // archive
    expect((await me.put('/api/grading/configuration', valid)).status).toBe(409);
    expect((await me.del(`/api/grading/configuration?classId=${cls.id}`)).status).toBe(409);
  });
});

describe('computing all scores of the term as one', () => {
  const sheetRow = async (period) => (await me.get(`/api/grading/${period}?classId=${cls.id}`)).body.data;

  it('Finals covers the Midterm and Finals records together and is the final grade; no period weights', async () => {
    await records();
    expect((await grade('overall')).grade).toMatchObject({ percentage: 84.8, completionStatus: 'COMPLETE' }); // Midterm 80 × 40% + Finals 88 × 60%

    const saved = await me.put('/api/grading/configuration', { ...(await edited(() => {})), combined: true });
    expect(saved.status).toBe(200);
    expect(saved.body.data).toMatchObject({ isDefault: false, combined: true, periodWeights: { MIDTERM: 40, FINALS: 60 } }); // the weights are kept for later

    // Midterm on its own is unchanged. Finals: attendance 2 of 2, quizzes 160/200, activities 180/200, exams 160/200.
    expect((await grade('midterm')).grade.percentage).toBeCloseTo(80, 6);
    const finals = await grade('finals');
    expect(finals.grade.percentage).toBeCloseTo(84, 6);
    expect(finals.grade.components.find((c) => c.key === 'EXAM')).toMatchObject({ rawScore: 160, maxScore: 200, itemCount: 2 });
    expect(finals.grade.components.find((c) => c.key === 'ATTENDANCE')).toMatchObject({ present: 2, maxScore: 2 });
    const overall = await grade('overall');
    expect(overall.grade.percentage).toBeCloseTo(84, 6);
    expect(overall.grade).toMatchObject({ grade: 2.1, completionStatus: 'COMPLETE' });
    expect(overall.configuration).toMatchObject({ combined: true, periodWeights: { MIDTERM: 0, FINALS: 100 } });
    expect((await sheetRow('overall')).rows[0].periodResults).toMatchObject({ MIDTERM: { weight: 0 }, FINALS: { weight: 100 } });

    // A Midterm score now changes the Finals and final grades at once: quizzes 200/300.
    await item('quizzes', 'MIDTERM', 40);
    expect((await grade('finals')).grade.percentage).toBeCloseTo(80, 6);
    expect((await grade('overall')).grade.percentage).toBeCloseTo(80, 6);

    // A Midterm item without a score makes the whole term incomplete.
    await me.post('/api/quizzes', { classId: cls.id, title: 'Unscored', period: 'MIDTERM', date: '2026-09-12', maxScore: 10 });
    expect((await grade('overall')).grade).toMatchObject({ completionStatus: 'INCOMPLETE', grade: null });
    expect((await grade('finals')).grade.missingItems.map((m) => m.title)).toEqual(['Unscored']);
  });

  it('can be turned off again, back to the period weights; it needs no period weights to be sent', async () => {
    await records();
    const body = await edited(() => {});
    delete body.periodWeights;
    expect((await me.put('/api/grading/configuration', { ...body, combined: true })).status).toBe(200);
    expect((await grade('overall')).grade.percentage).toBeCloseTo(84, 6);
    // Without "combined", period weights are required as before.
    expect((await me.put('/api/grading/configuration', body)).status).toBe(422);

    const back = await me.put('/api/grading/configuration', { ...(await edited((_, w) => { w.MIDTERM = 50; w.FINALS = 50; })), combined: false });
    expect(back.body.data).toMatchObject({ combined: false, periodWeights: { MIDTERM: 50, FINALS: 50 } });
    expect((await grade('finals')).grade.percentage).toBeCloseTo(88, 6);
    expect((await grade('overall')).grade.percentage).toBeCloseTo(84, 6); // 80 × 50% + 88 × 50%
    expect((await grade('overall')).configuration.combined).toBe(false);
  });

  it('a component only the whole term has counts its Midterm items too', async () => {
    const body = await edited((periods) => {
      periods.FINALS.components.push({ key: PROJECTS, label: 'Projects', weight: 10 });
      setWeights(periods.FINALS.components, { EXAM: 30 });
    });
    expect((await me.put('/api/grading/configuration', { ...body, combined: true })).status).toBe(200);
    const [listed] = (await me.get('/api/classes')).body.data;
    expect(listed.components.find((c) => c.key === PROJECTS).periods).toEqual(['MIDTERM', 'FINALS']);
  });
});
