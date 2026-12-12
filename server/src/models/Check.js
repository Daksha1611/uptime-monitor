import mongoose from 'mongoose';

export const CHECK_RETENTION_DAYS = 7;

const checkSchema = new mongoose.Schema(
  {
    monitor: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true },
    ok: { type: Boolean, required: true },
    statusCode: { type: Number, default: null },
    responseTimeMs: { type: Number, default: null },
    error: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Latest-checks-first lookups per monitor.
checkSchema.index({ monitor: 1, createdAt: -1 });
// MongoDB deletes raw check data automatically after the retention window.
checkSchema.index({ createdAt: 1 }, { expireAfterSeconds: CHECK_RETENTION_DAYS * 24 * 60 * 60 });

checkSchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const Check = mongoose.model('Check', checkSchema);
