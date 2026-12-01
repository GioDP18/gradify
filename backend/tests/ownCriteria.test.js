/**
 * Instructors' own grading weights: off unless the administrator allows them; when in use they
 * grade that instructor's classes only; switching never deletes what was saved.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { ComputedGrade } from '../src/models/ComputedGrade.js';
import { InstructorCriteria } from '../src/models/InstructorCriteria.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { useTestDatabase } from './helpers/db.js';
import { instructorSession, adminSession, validStudent, validClass } from './helpers/factories.js';

useTestDatabase();
const app = createApp();

let me;
let admin;
let cls;
let ana;

const allow = (on, session = admin) => request(app).patch('/api/admin/settings').set(session.headers).send({ instructorCriteria: on });
const config = async (session = me) => (await session.get('/api/grading/configuration')).body.data;
const overall = async (session = me, klass = cls, student = ana) => (await session.get(`/api/grading/overall/student/${student.id}?classId=${klass.id}`)).body.data;

/** Equal weights everywhere they can be equal: Midterm 50 / Finals 50, and every component 25. */
async function equalWeights() {
  const shared = await config();
  return {
    periodWeights: { MIDTERM: 50, FINALS: 50 },
    componentWeights: Object.fromEntries(['MIDTERM', 'FINALS'].map((p) => [p, Object.fromEntries(shared.periods[p].components.map((c) => [c.key, 25]))])),
  };
}

/** Ana: Midterm attendance 100, quiz 80, activity 60, exam 40; Finals 100 everywhere. */
async function build(session, klass, student) {
  const item = async (kind, period, score) => {
    const created = (await session.post(`/api/${kind}`, { classId: klass.id, title: `${kind} ${period}`, period, date: '2026-09-10', maxScore: 100 })).body.data;
    const sheet = await session.get(`/api/${kind}/${created.id}/scores`);
    const res = await session.put(`/api/${kind}/${created.id}/scores`, { revision: sheet.body.data.assessment.revision, scores: [{ studentId: student.id, score }] });
    if (res.status !== 200) throw new Error(`score save failed ${res.status}`);
  };
  await session.post('/api/attendance/sessions', { classId: klass.id, period: 'MIDTERM', sessionDate: '2026-08-01' });
  await session.post('/api/attendance/sessions', { classId: klass.id, period: 'FINALS', sessionDate: '2026-07-01' });
  await item('quizzes', 'MIDTERM', 80);
  await item('activities', 'MIDTERM', 60);
  await item('examinations', 'MIDTERM', 40);
  for (const kind of ['quizzes', 'activities', 'examinations']) await item(kind, 'FINALS', 100);
}

beforeEach(async () => {
  me = await instructorSession(app);
  admin = await adminSession(app);
  cls = (await me.post('/api/classes', validClass())).body.data;
  ana = (await me.post(`/api/students?classId=${cls.id}`, validStudent({ firstName: 'Ana', lastName: 'Bautista' }))).body.data;
});

describe('the administrator\'s setting', () => {
  it('is off by default, and only the administrator reads or changes it', async () => {
    expect((await admin.get('/api/admin/settings')).body.data).toEqual({ instructorCriteria: false });
    expect((await me.get('/api/admin/settings')).status).toBe(403);
    expect((await allow(true, me)).status).toBe(403);
    expect((await allow('yes')).status).toBe(422);

    const on = await allow(true);
    expect(on.status).toBe(200);
    expect(on.body.data).toEqual({ instructorCriteria: true, instructorsUsingOwn: 0 });
    expect((await admin.get('/api/admin/settings')).body.data).toEqual({ instructorCriteria: true });
    expect(await AuditLog.countDocuments({ action: 'SYSTEM_SETTINGS_UPDATE' })).toBe(1);
    await allow(true); // no change, no second record
    expect(await AuditLog.countDocuments({ action: 'SYSTEM_SETTINGS_UPDATE' })).toBe(1);

    expect((await config(admin)).ownCriteria).toEqual({ allowed: true });
    expect((await config()).ownCriteria).toEqual({ allowed: true, inUse: false, saved: null });
  });

  it('while off, an instructor cannot save or use their own weights', async () => {
    expect((await config()).ownCriteria).toEqual({ allowed: false, inUse: false, saved: null });
    const res = await me.put('/api/grading/configuration/mine', { inUse: true, ...(await equalWeights()) });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/administrator has not allowed/);
    expect(await InstructorCriteria.countDocuments()).toBe(0);
    expect((await admin.put('/api/grading/configuration/mine', { inUse: false })).status).toBe(403); // instructors only
  });
});

describe('an instructor\'s own weights', () => {
  it('grade that instructor\'s classes only, and going back to the shared criteria keeps what was saved', async () => {
    await build(me, cls, ana);
    const other = await instructorSession(app);
    const otherClass = (await other.post('/api/classes', validClass())).body.data;
    const otherAna = (await other.post(`/api/students?classId=${otherClass.id}`, validStudent())).body.data;
    await build(other, otherClass, otherAna);

    // Shared (official) weights: Midterm = 10 + 24 + 12 + 16 = 62; Overall = 0.4·62 + 0.6·100 = 84.8
    const before = await overall();
    expect(before.configuration.criteria).toBe('SHARED');
    expect(before.grade.percentage).toBeCloseTo(84.8, 9);

    await allow(true);
    const saved = await me.put('/api/grading/configuration/mine', { inUse: true, ...(await equalWeights()) });
    expect(saved.status).toBe(200);
    expect(saved.body.data.classesToRecalculate).toBe(1);
    expect(saved.body.data.ownCriteria).toMatchObject({ allowed: true, inUse: true, saved: { periodWeights: { MIDTERM: 50, FINALS: 50 } } });
    expect(saved.body.data.ownCriteria.saved.periods.MIDTERM.components.every((c) => c.weight === 25 && c.label)).toBe(true);

    // Own weights: Midterm = (100 + 80 + 60 + 40) ÷ 4 = 70; Overall = 0.5·70 + 0.5·100 = 85
    const mine = await overall();
    expect(mine.configuration.criteria).toBe('OWN');
    expect(mine.configuration.periodWeights).toEqual({ MIDTERM: 50, FINALS: 50 });
    expect(mine.grade.percentage).toBeCloseTo(85, 9);
    expect(mine.grade.periods.MIDTERM.percentage).toBeCloseTo(70, 9);
    expect((await ComputedGrade.findOne({ student: ana.id, period: 'OVERALL' }).lean()).criteriaStamp).toMatch(/^own:\d+$/);
    // the sheet and the export say so too
    expect((await me.get(`/api/grading/midterm?classId=${cls.id}`)).body.data.configuration.criteria).toBe('OWN');
    expect((await me.get(`/api/grading/midterm/export?classId=${cls.id}&format=csv`)).text).toMatch(/instructor’s own criteria/);

    // the other instructor is untouched
    const theirs = await overall(other, otherClass, otherAna);
    expect(theirs.configuration.criteria).toBe('SHARED');
    expect(theirs.grade.percentage).toBeCloseTo(84.8, 9);
    expect((await config(other)).ownCriteria).toEqual({ allowed: true, inUse: false, saved: null });

    // back to the shared criteria: grades follow, the saved weights stay
    const back = await me.put('/api/grading/configuration/mine', { inUse: false });
    expect(back.body.data.ownCriteria).toMatchObject({ inUse: false, saved: { periodWeights: { MIDTERM: 50, FINALS: 50 } } });
    expect((await overall()).grade.percentage).toBeCloseTo(84.8, 9);
    // and on again without sending the weights
    expect((await me.put('/api/grading/configuration/mine', { inUse: true })).body.data.ownCriteria.inUse).toBe(true);
    expect((await overall()).grade.percentage).toBeCloseTo(85, 9);
    expect(await AuditLog.countDocuments({ action: 'INSTRUCTOR_CRITERIA_UPDATE' })).toBe(3);
  });

  it('stop applying when the administrator turns the setting off, and apply again when it is turned back on', async () => {
    await build(me, cls, ana);
    await allow(true);
    await me.put('/api/grading/configuration/mine', { inUse: true, ...(await equalWeights()) });
    expect((await overall()).grade.percentage).toBeCloseTo(85, 9);

    expect((await allow(false)).body.data).toEqual({ instructorCriteria: false, instructorsUsingOwn: 1 });
    const off = await overall();
    expect(off.configuration.criteria).toBe('SHARED');
    expect(off.grade.percentage).toBeCloseTo(84.8, 9);
    expect((await config()).ownCriteria).toMatchObject({ allowed: false, inUse: false, saved: { periodWeights: { MIDTERM: 50, FINALS: 50 } } });
    expect(await InstructorCriteria.countDocuments()).toBe(1); // nothing was deleted

    await allow(true);
    expect((await overall()).grade.percentage).toBeCloseTo(85, 9);
    expect((await config()).ownCriteria.inUse).toBe(true);
  });

  it('must be complete and add up to 100%', async () => {
    await allow(true);
    const good = await equalWeights();
    const put = (body) => me.put('/api/grading/configuration/mine', body);

    expect((await put({ ...good })).status).toBe(422); // inUse is required
    expect((await put({ inUse: true })).status).toBe(400); // nothing saved yet
    expect((await put({ inUse: true, ...good, periodWeights: { MIDTERM: 50, FINALS: 60 } })).status).toBe(422);
    const [firstKey] = Object.keys(good.componentWeights.MIDTERM);
    expect((await put({ inUse: true, ...good, componentWeights: { ...good.componentWeights, MIDTERM: { ...good.componentWeights.MIDTERM, [firstKey]: 30 } } })).status).toBe(422);
    const { [firstKey]: _dropped, ...missing } = good.componentWeights.MIDTERM;
    expect((await put({ inUse: true, ...good, componentWeights: { ...good.componentWeights, MIDTERM: missing } })).status).toBe(422);
    expect((await put({ inUse: true, ...good, componentWeights: { ...good.componentWeights, MIDTERM: { ...good.componentWeights.MIDTERM, EXTRA_ONE: 0 } } })).status).toBe(422);
    expect((await put({ inUse: true, periodWeights: good.periodWeights })).status).toBe(422);
    expect(await InstructorCriteria.countDocuments()).toBe(0);

    // saving without switching on keeps the shared criteria in use
    const draft = await put({ inUse: false, ...good });
    expect(draft.status).toBe(200);
    expect(draft.body.data.ownCriteria).toMatchObject({ inUse: false, saved: { periodWeights: { MIDTERM: 50, FINALS: 50 } } });
  });
});
