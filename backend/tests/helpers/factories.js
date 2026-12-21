import request from 'supertest';
import { User, ROLES } from '../../src/models/User.js';
import { hashPassword } from '../../src/utils/password.js';

export const DEFAULT_PASSWORD = 'Correct-Horse-9-Battery';

let counter = 0;

export async function createUser(overrides = {}) {
  counter += 1;
  const { password = DEFAULT_PASSWORD, ...rest } = overrides;
  return User.create({
    name: `Test User ${counter}`,
    email: `user${counter}@evsu.test`,
    role: ROLES.INSTRUCTOR,
    passwordHash: await hashPassword(password),
    ...rest,
  });
}

/** Logs in through the real API; returns the access token and the refresh cookie. */
export async function loginAs(app, user, { password = DEFAULT_PASSWORD, remember = false } = {}) {
  const res = await request(app).post('/api/auth/login').send({ identifier: user.email, password, remember });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { accessToken: res.body.data.accessToken, cookie: res.headers['set-cookie'][0].split(';')[0], res };
}

let studentCounter = 0;
export const validStudent = (overrides = {}) => {
  studentCounter += 1;
  return {
    studentNumber: `2026-${String(10000 + studentCounter)}`,
    firstName: 'Juan',
    middleName: 'Protacio',
    lastName: 'Dela Cruz',
    email: `student${studentCounter}@evsu.edu.ph`,
    course: 'BSIT',
    yearLevel: 1,
    section: 'A',
    ...overrides,
  };
};

/** Logs in a fresh administrator (manages instructor accounts). */
export async function adminSession(app) {
  return instructorSession(app, { role: ROLES.ADMIN });
}

/** Logs in a fresh instructor and returns helpers bound to their token. */
export async function instructorSession(app, overrides = {}) {
  const user = await createUser(overrides);
  const { accessToken } = await loginAs(app, user);
  const headers = { Authorization: `Bearer ${accessToken}` };
  return {
    user,
    headers,
    get: (url) => request(app).get(url).set(headers),
    post: (url, body) => request(app).post(url).set(headers).send(body),
    put: (url, body) => request(app).put(url).set(headers).send(body),
    del: (url) => request(app).delete(url).set(headers),
  };
}

export const validClass = (overrides = {}) => ({
  subjectCode: 'IT 101',
  subjectTitle: 'Introduction to Computing',
  section: 'BSIT-1A',
  schoolYear: '2026-2027',
  semester: 'FIRST',
  termEndDate: '2026-12-18',
  ...overrides,
});

/**
 * Creates an attendance session and takes the attendance: a new session starts with everyone
 * absent, so this marks everyone present except the students given in `marks`
 * ({ [studentId]: 'ABSENT' | 'EXCUSED' }). Returns the session (now at revision 1).
 */
export async function takeAttendance(agent, body, marks = {}) {
  const created = await agent.post('/api/attendance/sessions', body);
  if (created.status !== 201) throw new Error(`session not created: ${created.status} ${JSON.stringify(created.body)}`);
  const session = created.body.data;
  const sheet = (await agent.get(`/api/attendance/sessions/${session.id}/records`)).body.data;
  const saved = await agent.put(`/api/attendance/sessions/${session.id}/records`, {
    revision: session.revision,
    records: sheet.records.map((r) => ({ studentId: r.studentId, status: marks[r.studentId] ?? 'PRESENT' })),
  });
  if (saved.status !== 200) throw new Error(`attendance not saved: ${saved.status} ${JSON.stringify(saved.body)}`);
  return saved.body.data.session;
}
