import { describe, it, expect } from 'vitest';
import { GradingConfiguration } from '../src/models/GradingConfiguration.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { getActiveConfiguration } from '../src/services/grading/grading.config.service.js';
import { useTestDatabase } from './helpers/db.js';

useTestDatabase();

describe('default grading configuration', () => {
  it('seeds version 1 from the official criteria the first time, exactly once (even concurrently)', async () => {
    const [a, b] = await Promise.all([getActiveConfiguration(), getActiveConfiguration()]);
    expect(a._id.toString()).toBe(b._id.toString());
    expect(await GradingConfiguration.countDocuments({})).toBe(1);
    expect(a).toMatchObject({ version: 1, isActive: true, periodWeights: { MIDTERM: 40, FINALS: 60 } });
    expect(a.periods.MIDTERM.components.map((c) => c.weight)).toEqual([10, 30, 20, 40]);
    expect(await AuditLog.countDocuments({ action: 'GRADING_CONFIG_SEED' })).toBe(1);
  });

  it('allows only one active version in the system (database constraint)', async () => {
    const v1 = await getActiveConfiguration();
    const { _id, ...copy } = v1;
    await expect(GradingConfiguration.create({ ...copy, version: 99, isActive: true })).rejects.toMatchObject({ code: 11000 });
  });
});
