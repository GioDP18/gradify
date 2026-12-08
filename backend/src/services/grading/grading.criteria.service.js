/**
 * Which grading criteria a class is graded with.
 *
 * Every class has its own criteria, managed by its instructor (models/ClassCriteria.js): the
 * weight of each period, and the components of each period. Components are not fixed: the
 * instructor can rename, re-weight, remove and add them, separately for Midterm and Finals. A class whose criteria were never
 * changed is graded with the default criteria (the official EVSU ones, grading.config.service.js).
 *
 * The grade conversion, the rounding rules and the INC rule are the same for every class.
 */
import { ClassCriteria } from '../../models/ClassCriteria.js';
import { CUSTOM_COMPONENT_KEY } from '../../models/assessments.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAudit } from '../audit.service.js';
import { getActiveConfiguration } from './grading.config.service.js';
import { COMPONENT_SOURCES } from './grading.defaults.js';
import { validateConfiguration } from './grading.validation.js';

const PERIODS = ['MIDTERM', 'FINALS'];
const PERIOD_NAMES = { MIDTERM: 'Midterm', FINALS: 'Finals' };
export const CRITERIA = Object.freeze({ DEFAULT: 'DEFAULT', CLASS: 'CLASS' });
/** Stored with each computed grade: which criteria it was computed with ("shared" = the default, or "class:<revision>"). */
export const DEFAULT_STAMP = 'shared';
export const MAX_COMPONENTS = 12;
/** With "compute as one", the final grade is the whole-term (Finals) result: Midterm is not weighed in. */
const COMBINED_WEIGHTS = Object.freeze({ MIDTERM: 0, FINALS: 100 });

/** The records each built-in component reads. Any other component is one the instructor added. */
const BUILT_IN_SOURCES = Object.freeze({
  ATTENDANCE: COMPONENT_SOURCES.ATTENDANCE,
  WRITTEN: COMPONENT_SOURCES.WRITTEN,
  PERFORMANCE: COMPONENT_SOURCES.PERFORMANCE,
  EXAM: COMPONENT_SOURCES.EXAM,
});

const sourceFor = (key) => BUILT_IN_SOURCES[key] ?? (CUSTOM_COMPONENT_KEY.test(String(key)) ? COMPONENT_SOURCES.CUSTOM : null);

/** The default configuration with a class's own weights and components in place, or null when they are not usable. */
function withClassCriteria(base, own) {
  const periods = {};
  for (const p of PERIODS) {
    const components = own.periods?.[p]?.components;
    if (!Array.isArray(components) || !components.length) return null;
    periods[p] = { label: base.periods[p].label, components: components.map(({ key, label, weight, source }) => ({ key, label, weight, source })) };
  }
  const merged = { ...base, periodWeights: { MIDTERM: own.periodWeights?.MIDTERM, FINALS: own.periodWeights?.FINALS }, periods };
  if (validateConfiguration(merged).length) return null;
  if (own.combined !== true) return { ...merged, combined: false };
  // Computed as one: the final grade is the whole-term result alone. The weights the instructor
  // had before are kept, for when this is turned off again.
  return { ...merged, combined: true, savedPeriodWeights: merged.periodWeights, periodWeights: COMBINED_WEIGHTS };
}

function effective(base, own) {
  const merged = own ? withClassCriteria(base, own) : null;
  return merged
    ? { ...merged, criteria: CRITERIA.CLASS, criteriaStamp: `class:${own.revision}:${new Date(own.updatedAt).getTime()}`, criteriaUpdatedAt: own.updatedAt }
    : { ...base, combined: false, criteria: CRITERIA.DEFAULT, criteriaStamp: DEFAULT_STAMP, criteriaUpdatedAt: null };
}

/**
 * The configuration one class is graded with. `criteria` says whether it is the class's own or
 * the default; `criteriaStamp` identifies exactly which criteria were used.
 */
export async function getEffectiveConfiguration(cls) {
  const [base, own] = await Promise.all([getActiveConfiguration(), ClassCriteria.findOne({ class: cls._id }).lean()]);
  return effective(base, own);
}

/** The same for many classes at once: Map(classId → configuration). */
export async function getEffectiveConfigurations(classIds) {
  const [base, docs] = await Promise.all([getActiveConfiguration(), ClassCriteria.find({ class: { $in: classIds } }).lean()]);
  const byClass = new Map(docs.map((d) => [d.class.toString(), d]));
  return new Map(classIds.map((id) => [String(id), effective(base, byClass.get(String(id)))]));
}

/**
 * The components of a class that have their own page of scored items (everything except
 * attendance), in order: [{ key, label, source, periods }]. Midterm and Finals each have their
 * own components, so `periods` says where a component counts. The app's "Assessments" menu
 * follows this.
 */
export function scoredComponents(config) {
  const found = new Map();
  for (const p of PERIODS) {
    for (const c of config.periods[p].components) {
      if (c.source === COMPONENT_SOURCES.ATTENDANCE) continue;
      if (found.has(c.key)) found.get(c.key).periods.push(p);
      else found.set(c.key, { key: c.key, label: c.label, source: c.source, periods: [p] });
    }
  }
  // Computed as one: a component of the whole-term (Finals) result counts its Midterm items too.
  if (config.combined) for (const c of config.periods.FINALS.components) if (found.has(c.key)) found.get(c.key).periods = [...PERIODS];
  return [...found.values()];
}

/** Whether a component is part of the class's criteria in at least one period. */
export const hasComponent = (config, key) => PERIODS.some((p) => config.periods[p].components.some((c) => c.key === key));

/** What the Grading criteria page shows for a class. */
export function toPublicCriteria(config) {
  return {
    isDefault: config.criteria === CRITERIA.DEFAULT,
    updatedAt: config.criteriaUpdatedAt ?? null,
    // true = all scores of the term are computed as one; the period weights are then not used.
    combined: config.combined === true,
    periodWeights: config.savedPeriodWeights ?? config.periodWeights,
    periods: Object.fromEntries(PERIODS.map((p) => [p, {
      label: config.periods[p].label,
      components: config.periods[p].components.map(({ key, label, weight, source }) => ({ key, label, weight, source })),
    }])),
    gradeConversion: config.gradeConversion,
    incompleteRule: config.incompleteRule,
    maxComponents: MAX_COMPONENTS,
  };
}

/** Checks what the instructor sent and returns it in a fixed shape; throws a validation error otherwise. */
function normalize(base, changes) {
  const problems = [];
  const periods = {};
  for (const p of PERIODS) {
    const list = changes.periods?.[p]?.components;
    if (!Array.isArray(list)) {
      problems.push({ field: `periods.${p}.components`, message: `${PERIOD_NAMES[p]} must have at least one component` });
      periods[p] = { label: base.periods[p].label, components: [] };
      continue;
    }
    if (list.length > MAX_COMPONENTS) problems.push({ field: `periods.${p}.components`, message: `A class can have at most ${MAX_COMPONENTS} components` });
    periods[p] = {
      label: base.periods[p].label,
      components: list.slice(0, MAX_COMPONENTS).map((c, i) => {
        const source = sourceFor(c?.key);
        if (!source) problems.push({ field: `periods.${p}.components[${i}].key`, message: 'A component is not valid' });
        return { key: c?.key, label: typeof c?.label === 'string' ? c.label.trim() : c?.label, weight: c?.weight, source: source ?? COMPONENT_SOURCES.CUSTOM };
      }),
    };
  }
  const combined = changes.combined === true;
  let periodWeights = changes.periodWeights;
  // Computed as one, the period weights are not used: unusable ones are replaced, not refused.
  if (combined && validateConfiguration({ ...base, periodWeights, periods: base.periods }).length) periodWeights = base.periodWeights;
  const candidate = { ...base, periodWeights, periods };
  problems.push(...validateConfiguration(candidate));
  if (problems.length) throw ApiError.validation(problems, 'The grading criteria are not valid. Each group of weights must add up to 100%.');
  return {
    combined,
    periodWeights: { MIDTERM: periodWeights.MIDTERM, FINALS: periodWeights.FINALS },
    periods: Object.fromEntries(PERIODS.map((p) => [p, { components: periods[p].components }])),
  };
}

const auditValue = (own) => (own ? { combined: own.combined === true, periodWeights: own.periodWeights, periods: Object.fromEntries(PERIODS.map((p) => [p, own.periods[p].components.map(({ key, label, weight }) => ({ key, label, weight }))])) } : null);

/** Saves a class's criteria. Its grades are recalculated the next time they are read (their stamp no longer matches). */
export async function saveClassCriteria(cls, userId, changes, req) {
  const base = await getActiveConfiguration();
  const next = normalize(base, changes);
  const previous = await ClassCriteria.findOne({ class: cls._id }).lean();
  await ClassCriteria.updateOne(
    { class: cls._id },
    { $set: { ...next, updatedBy: userId }, $inc: { revision: 1 }, $setOnInsert: { class: cls._id } },
    { upsert: true },
  );
  await recordAudit({ userId, action: 'CLASS_CRITERIA_UPDATE', collection: 'classCriteria', classId: cls._id, previousValue: auditValue(previous), newValue: auditValue(next), req });
  return getEffectiveConfiguration(cls);
}

/** Goes back to the default criteria. Records of added components are kept, but no longer count. */
export async function resetClassCriteria(cls, userId, req) {
  const previous = await ClassCriteria.findOneAndDelete({ class: cls._id }).lean();
  if (previous) await recordAudit({ userId, action: 'CLASS_CRITERIA_RESET', collection: 'classCriteria', classId: cls._id, previousValue: auditValue(previous), req });
  return getEffectiveConfiguration(cls);
}
