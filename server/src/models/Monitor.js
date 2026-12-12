import mongoose from 'mongoose';

export const MONITOR_STATUSES = ['pending', 'up', 'down'];

const monitorSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    url: { type: String, required: true, trim: true },
    intervalSeconds: { type: Number, required: true, min: 30, max: 3600, default: 60 },
    active: { type: Boolean, default: true },
    status: { type: String, enum: MONITOR_STATUSES, default: 'pending' },
    consecutiveFailures: { type: Number, default: 0 },
    lastCheckedAt: { type: Date, default: null },
    lastResponseTimeMs: { type: Number, default: null },
    lastStatusCode: { type: Number, default: null },
    lastError: { type: String, default: null },
    nextCheckAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true },
);

// The scheduler's query: active monitors that are due.
monitorSchema.index({ active: 1, nextCheckAt: 1 });

monitorSchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const Monitor = mongoose.model('Monitor', monitorSchema);
