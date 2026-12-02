/**
 * The default grading configuration: the official EVSU criteria, created the first time it is
 * needed. It gives every class its grade conversion, rounding and INC rules, and the weights and
 * components a class starts with. Each class's own weights and components are in
 * grading.criteria.service.js; nobody edits this default from the app.
 */
import { GradingConfiguration } from '../../models/GradingConfiguration.js';
import { recordAudit } from '../audit.service.js';
import { officialConfigurationTemplate } from './grading.defaults.js';
import { validateConfiguration } from './grading.validation.js';

export function toPublicConfiguration(doc) {
  const o = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: o._id.toString(),
    version: o.version,
    isActive: o.isActive,
    effectiveDate: o.effectiveDate,
    name: o.name,
    source: o.source ?? null,
    notes: o.notes ?? null,
    periodWeights: o.periodWeights,
    periods: o.periods,
    computationRules: o.computationRules,
    roundingRules: o.roundingRules,
    gradeConversion: o.gradeConversion,
    incompleteRule: o.incompleteRule,
    createdAt: o.createdAt,
  };
}

/** Returns the active configuration, creating version 1 (official criteria) if none exists. */
export async function getActiveConfiguration({ session } = {}) {
  const active = await GradingConfiguration.findOne({ isActive: true }).session(session ?? null).lean();
  if (active) return active;

  const template = officialConfigurationTemplate();
  const problems = validateConfiguration(template);
  if (problems.length) throw new Error(`Official grading template is invalid: ${JSON.stringify(problems)}`);
  try {
    const [created] = await GradingConfiguration.create(
      [{ ...template, version: 1, isActive: true }],
      { session },
    );
    await recordAudit(
      { action: 'GRADING_CONFIG_SEED', collection: 'gradingConfigurations', recordId: created._id, newValue: { version: 1, name: template.name } },
      { session },
    );
    return created.toObject();
  } catch (error) {
    // Another request seeded it at the same moment.
    if (error?.code === 11000) return GradingConfiguration.findOne({ isActive: true }).session(session ?? null).lean();
    throw error;
  }
}
