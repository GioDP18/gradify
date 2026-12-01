import mongoose from 'mongoose';

/**
 * Settings of the whole system, changed only by the administrator. One document (key "system").
 */
const systemSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'system', immutable: true },
    // true: each instructor may grade their classes with their own weights (models/InstructorCriteria.js).
    instructorCriteria: { type: Boolean, default: false },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'systemSettings', versionKey: false },
);

systemSettingsSchema.index({ key: 1 }, { unique: true });

export const SystemSettings = mongoose.model('SystemSettings', systemSettingsSchema);
