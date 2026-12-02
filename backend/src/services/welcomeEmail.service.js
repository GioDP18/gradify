/**
 * The welcome email a new instructor gets when the administrator creates their account: a
 * greeting, where to sign in, their sign-in details, and the first steps in Gradify.
 *
 * The temporary password is in this email because the instructor has no other way to learn it
 * except from the administrator; the email asks them to change it right after signing in. The
 * password is never logged, stored in plain form, or returned by the API.
 *
 * The account is created whether or not the email goes out: the administrator is told the outcome
 * and still sees the sign-in details once, to hand over personally if needed.
 */
import { env } from '../config/env.js';
import { escapeHtml, isMailConfigured, sendMail } from './mail.service.js';
import { frame } from './passwordReset.service.js';

export const WELCOME_EMAIL = { SENT: 'SENT', NOT_SET_UP: 'NOT_SET_UP', FAILED: 'FAILED' };

/** The app's address for the link: where the request came from, only if that is a known address. */
function clientOrigin(req) {
  const origin = req?.get?.('Origin');
  return origin && env.clientUrls.includes(origin) ? origin : env.clientUrls[0];
}

const FIRST_STEPS = [
  ['Sign in and change your password', 'Open Settings, then My profile, and choose a password only you know.'],
  ['Create your classes', 'On Classes, add each class you teach this term.'],
  ['Add your students', 'On Students, add them one by one or import your class list.'],
  ['Record class work', 'Use Attendance, Written Quizzes, Performance Activities, and Examinations as the term goes on.'],
  ['See the grades', 'Grading computes midterm and final grades for you from what you recorded.'],
];

/** Exported for tests. */
export function buildWelcomeEmail({ name, email, username, password, url }) {
  const text = [
    `Hello ${name},`,
    '',
    'Welcome to Gradify, the grading system of Eastern Visayas State University. An account has been created for you by the administrator.',
    '',
    `Sign in here: ${url}`,
    '',
    'Your sign-in details',
    `Email: ${email}`,
    ...(username ? [`Username: ${username}`] : []),
    `Temporary password: ${password}`,
    username ? 'You can sign in with your email or your username.' : '',
    '',
    'Getting started',
    ...FIRST_STEPS.map(([title, detail], i) => `${i + 1}. ${title}. ${detail}`),
    '',
    'Need help? Open Chat in Gradify and ask the Gradify Assistant how to do something, or about your own classes and students.',
    '',
    'Keep this email private and do not forward it: it contains your temporary password. Change the password as soon as you sign in.',
    'If you were not expecting this account, tell your Gradify administrator.',
    '',
    'Gradify · Eastern Visayas State University',
  ].filter((line, i, all) => !(line === '' && all[i - 1] === '')).join('\n');

  const row = (label, value, mono = false) => `<tr><td style="padding:6px 0;font-size:13px;color:#7a6a63;width:42%;">${label}</td><td style="padding:6px 0;font-size:15px;font-weight:700;word-break:break-all;${mono ? 'font-family:Consolas,Menlo,monospace;' : ''}">${escapeHtml(value)}</td></tr>`;
  const html = frame('Welcome to Gradify', `
<p style="margin:0 0 14px;">Hello ${escapeHtml(name)},</p>
<p style="margin:0 0 6px;">Welcome to Gradify, the grading system of Eastern Visayas State University. An account has been created for you by the administrator.</p>
<p style="margin:22px 0;text-align:center;"><a href="${escapeHtml(url)}" style="display:inline-block;background:#8a1218;color:#ffffff;text-decoration:none;font-weight:700;padding:13px 28px;border-radius:10px;">Sign in to Gradify</a></p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf6ef;border:1px solid #eadfd2;border-radius:12px;padding:10px 16px;margin:0 0 8px;">
<tr><td colspan="2" style="padding:6px 0 4px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#8a1218;font-weight:700;">Your sign-in details</td></tr>
${row('Email', email)}${username ? row('Username', username) : ''}${row('Temporary password', password, true)}
</table>
<p style="margin:0 0 18px;font-size:13px;color:#7a6a63;">${username ? 'You can sign in with your email or your username. ' : ''}If the button does not work, copy this address into your browser:<br><span style="color:#8a1218;word-break:break-all;">${escapeHtml(url)}</span></p>
<p style="margin:0 0 8px;font-weight:700;">Getting started</p>
<ol style="margin:0 0 16px;padding-left:20px;">
${FIRST_STEPS.map(([title, detail]) => `<li style="margin:0 0 8px;"><strong>${escapeHtml(title)}.</strong> ${escapeHtml(detail)}</li>`).join('\n')}
</ol>
<p style="margin:0 0 14px;"><strong>Need help?</strong> Open <strong>Chat</strong> in Gradify and ask the Gradify Assistant how to do something, or about your own classes and students.</p>
<p style="margin:0 0 14px;font-size:13px;color:#7a6a63;">Keep this email private and do not forward it: it contains your temporary password. Change the password as soon as you sign in. If you were not expecting this account, tell your Gradify administrator.</p>`);
  return { subject: 'Welcome to Gradify: your instructor account', text, html };
}

/** Sends it and reports the outcome; never throws (the cause of a failure is logged by sendMail). */
export async function sendWelcomeEmail({ name, email, username, password }, req) {
  if (!isMailConfigured()) return WELCOME_EMAIL.NOT_SET_UP;
  try {
    await sendMail({ to: email, ...buildWelcomeEmail({ name, email, username, password, url: `${clientOrigin(req)}/login` }) });
    return WELCOME_EMAIL.SENT;
  } catch {
    return WELCOME_EMAIL.FAILED;
  }
}
