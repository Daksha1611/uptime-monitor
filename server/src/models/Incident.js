import mongoose from 'mongoose';

const incidentSchema = new mongoose.Schema(
  {
    monitor: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true, index: true },
    startedAt: { type: Date, required: true },
    resolvedAt: { type: Date, default: null },
    cause: { type: String, default: null },
  },
  { timestamps: true },
);

incidentSchema.virtual('durationMs').get(function durationMs() {
  return this.resolvedAt ? this.resolvedAt - this.startedAt : null;
});

incidentSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const Incident = mongoose.model('Incident', incidentSchema);
