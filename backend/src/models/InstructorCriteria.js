import mongoose from 'mongoose';

/**
 * One instructor's own grading weights, used for that instructor's classes instead of the shared
 * weights while the administrator allows it (models/SystemSettings.js) and `inUse` is on.
 *
 * Only weights are the instructor's own: the components themselves, their names, the grade
 * conversion and the INC rule always come from the shared criteria.
 * `revision` goes up with every change, so stored grades know which weights they were computed with.
 */
const instructorCriteriaSchema = new mongoose.Schema(
  {
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    inUse: { type: Boolean, default: false },
    periodWeights: { MIDTERM: { type: Number, required: true }, FINALS: { type: Number, required: true } },
    // { MIDTERM: { COMPONENT_KEY: weight }, FINALS: { … } }
    componentWeights: { type: mongoose.Schema.Types.Mixed, required: true },
    revision: { type: Number, default: 1 },
  },
  { timestamps: true, collection: 'instructorCriteria', versionKey: false },
);

instructorCriteriaSchema.index({ instructor: 1 }, { unique: true });

export const InstructorCriteria = mongoose.model('InstructorCriteria', instructorCriteriaSchema);
