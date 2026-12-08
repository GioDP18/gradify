import mongoose from 'mongoose';

/**
 * One class's own grading criteria, managed by its instructor: the weight of each period in the
 * final grade, and the components of each period (name, weight, and which records they read).
 *
 * A class without a document here is graded with the default criteria (the official EVSU ones).
 * The grade conversion and the INC rule are never per class.
 * `revision` goes up with every change, so stored grades know which criteria they were computed with.
 */
const componentSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    weight: { type: Number, required: true },
    source: { type: String, required: true },
  },
  { _id: false },
);

const classCriteriaSchema = new mongoose.Schema(
  {
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true, immutable: true },
    periodWeights: { MIDTERM: { type: Number, required: true }, FINALS: { type: Number, required: true } },
    // true = the final grade is computed from all scores of the term as one (Midterm and Finals
    // records together, with the Finals components); the period weights are then not used.
    combined: { type: Boolean, default: false },
    periods: {
      MIDTERM: { components: [componentSchema] },
      FINALS: { components: [componentSchema] },
    },
    revision: { type: Number, default: 1 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'classCriteria', versionKey: false },
);

classCriteriaSchema.index({ class: 1 }, { unique: true });

export const ClassCriteria = mongoose.model('ClassCriteria', classCriteriaSchema);
