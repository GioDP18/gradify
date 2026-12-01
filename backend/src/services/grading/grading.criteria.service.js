/**
 * Which grading criteria a class is graded with.
 *
 * Normally every class uses the shared criteria (grading.config.service.js). When the
 * administrator turns on "instructors may use their own criteria", an instructor can save their
 * own WEIGHTS and switch them on; their classes are then graded with those weights. Everything
 * else (the components, their names, the grade conversion, the INC rule) stays shared.
 *
 * Nothing is deleted by switching: an instructor's saved weights stay when they go back to the
 * shared criteria, and when the administrator turns the setting off and on again.
 */
import { SystemSettings } from '../../models/SystemSettings.js';
import { InstructorCriteria } from '../../models/InstructorCriteria.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAudit } from '../audit.service.js';
import { getActiveConfiguration } from './grading.config.service.js';
import { validateConfiguration } from './grading.validation.js';

const PERIODS = ['MIDTERM', 'FINALS'];
export const CRITERIA = Object.freeze({ SHARED: 'SHARED', OWN: 'OWN' });
/** Stored with each computed grade: which weights it was computed with ("shared", or "own:<revision>"). */
export const SHARED_STAMP = 'shared';

/* ───────────────────────── The administrator's setting ───────────────────────── */

export async function getSystemSettings() {
  const doc = await SystemSettings.findOne({ key: 'system' }).lean();
  return { instructorCriteria: doc?.instructorCriteria ?? false };
}

/** Turns "instructors may use their own grading criteria" on or off. */
export async function updateSystemSettings(adminId, changes, req) {
  const previous = await getSystemSettings();
  if (changes.instructorCriteria === undefined || changes.instructorCriteria === previous.instructorCriteria) {
    return { ...previous, instructorsUsingOwn: await InstructorCriteria.countDocuments({ inUse: true }) };
  }
  await SystemSettings.updateOne(
    { key: 'system' },
    { $set: { instructorCriteria: changes.instructorCriteria, updatedBy: adminId }, $setOnInsert: { key: 'system' } },
    { upsert: true },
  );
  const current = { instructorCriteria: changes.instructorCriteria };
  await recordAudit({ userId: adminId, action: 'SYSTEM_SETTINGS_UPDATE', collection: 'systemSettings', previousValue: previous, newValue: current, req });
  // Grades of the instructors concerned are recalculated the next time they are read (their stamp no longer matches).
  return { ...current, instructorsUsingOwn: await InstructorCriteria.countDocuments({ inUse: true }) };
}

/* ───────────────────────── An instructor's own weights ───────────────────────── */

/** The shared configuration with an instructor's weights in place of the shared ones, or null when they do not fit it. */
function withOwnWeights(shared, own) {
  const periods = {};
  for (const p of PERIODS) {
    const weights = own.componentWeights?.[p] ?? {};
    const components = shared.periods[p].components;
    // The shared components may have changed since these weights were saved.
    if (Object.keys(weights).length !== components.length || components.some((c) => typeof weights[c.key] !== 'number')) return null;
    periods[p] = { label: shared.periods[p].label, components: components.map((c) => ({ key: c.key, label: c.label, source: c.source, weight: weights[c.key] })) };
  }
  const merged = { ...shared, periodWeights: { MIDTERM: own.periodWeights?.MIDTERM, FINALS: own.periodWeights?.FINALS }, periods };
  return validateConfiguration(merged).length ? null : merged;
}

/**
 * The configuration an instructor's classes are graded with: the shared one, or the shared one
 * with the instructor's own weights. `criteria` says which; `criteriaStamp` identifies the weights.
 */
export async function getEffectiveConfiguration(instructorId) {
  const shared = await getActiveConfiguration();
  if (instructorId && (await getSystemSettings()).instructorCriteria) {
    const own = await InstructorCriteria.findOne({ instructor: instructorId, inUse: true }).lean();
    const merged = own && withOwnWeights(shared, own);
    if (merged) return { ...merged, criteria: CRITERIA.OWN, criteriaStamp: `own:${own.revision}` };
  }
  return { ...shared, criteria: CRITERIA.SHARED, criteriaStamp: SHARED_STAMP };
}

/**
 * What the Grading criteria page shows an instructor about their own criteria:
 * { allowed, inUse, saved: { periodWeights, periods, updatedAt } | null }.
 * `inUse` is true only when they are really applied (allowed, switched on, and still fitting).
 */
export async function getOwnCriteria(instructorId) {
  const [{ instructorCriteria: allowed }, shared, own] = await Promise.all([
    getSystemSettings(),
    getActiveConfiguration(),
    InstructorCriteria.findOne({ instructor: instructorId }).lean(),
  ]);
  const merged = own ? withOwnWeights(shared, own) : null;
  return {
    allowed,
    inUse: Boolean(allowed && own?.inUse && merged),
    saved: merged ? { periodWeights: merged.periodWeights, periods: merged.periods, updatedAt: own.updatedAt } : null,
  };
}

/**
 * Saves an instructor's own weights and/or switches them on or off.
 * `changes`: { inUse: boolean, periodWeights?, componentWeights? } (weights are optional when only switching).
 */
export async function saveOwnCriteria(instructorId, changes, req) {
  if (!(await getSystemSettings()).instructorCriteria) {
    throw ApiError.forbidden('The administrator has not allowed instructors to use their own grading criteria.');
  }
  const shared = await getActiveConfiguration();
  const existing = await InstructorCriteria.findOne({ instructor: instructorId }).lean();
  const givesWeights = changes.periodWeights !== undefined || changes.componentWeights !== undefined;

  let next = existing;
  if (givesWeights) {
    next = { periodWeights: changes.periodWeights, componentWeights: changes.componentWeights };
    const candidate = {
      ...shared,
      periodWeights: next.periodWeights,
      periods: Object.fromEntries(PERIODS.map((p) => [p, {
        label: shared.periods[p].label,
        components: shared.periods[p].components.map((c) => ({ key: c.key, label: c.label, source: c.source, weight: next.componentWeights?.[p]?.[c.key] })),
      }])),
    };
    const problems = validateConfiguration(candidate);
    const extra = PERIODS.some((p) => Object.keys(next.componentWeights?.[p] ?? {}).some((k) => !shared.periods[p].components.some((c) => c.key === k)));
    if (problems.length || extra) throw ApiError.validation(problems, 'The weights are not valid. Each group must add up to 100%.');
    // Keep only what was validated, in a fixed shape.
    next = {
      periodWeights: { MIDTERM: next.periodWeights.MIDTERM, FINALS: next.periodWeights.FINALS },
      componentWeights: Object.fromEntries(PERIODS.map((p) => [p, Object.fromEntries(shared.periods[p].components.map((c) => [c.key, next.componentWeights[p][c.key]]))])),
    };
  } else if (!existing || !withOwnWeights(shared, existing)) {
    // Switching on with nothing usable saved.
    if (changes.inUse) throw ApiError.badRequest('Set your own weights first.');
    if (!existing) return getOwnCriteria(instructorId);
  }

  await InstructorCriteria.updateOne(
    { instructor: instructorId },
    {
      $set: { inUse: Boolean(changes.inUse), periodWeights: next.periodWeights, componentWeights: next.componentWeights },
      $inc: { revision: 1 },
      $setOnInsert: { instructor: instructorId },
    },
    { upsert: true },
  );
  await recordAudit({
    userId: instructorId,
    action: 'INSTRUCTOR_CRITERIA_UPDATE',
    collection: 'instructorCriteria',
    previousValue: existing ? { inUse: existing.inUse, periodWeights: existing.periodWeights, componentWeights: existing.componentWeights } : null,
    newValue: { inUse: Boolean(changes.inUse), periodWeights: next.periodWeights, componentWeights: next.componentWeights },
    req,
  });
  return getOwnCriteria(instructorId);
}
