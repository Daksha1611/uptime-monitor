import { useState } from 'react';
import { INTERVAL_OPTIONS, validateMonitor } from '../utils/validation.js';

export default function MonitorForm({ initial, submitLabel = 'Add monitor', onSubmit, onCancel }) {
  const [values, setValues] = useState({
    name: initial?.name ?? '',
    url: initial?.url ?? '',
    intervalSeconds: initial?.intervalSeconds ?? 60,
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (e) => {
    setValues((v) => ({ ...v, [field]: e.target.value }));
    setErrors((errs) => ({ ...errs, [field]: undefined }));
  };

  async function handleSubmit(e) {
    e.preventDefault();
    const clientErrors = validateMonitor(values);
    setErrors(clientErrors);
    setFormError('');
    if (Object.keys(clientErrors).length) return;

    setSubmitting(true);
    try {
      await onSubmit({
        name: values.name.trim(),
        url: values.url.trim(),
        intervalSeconds: Number(values.intervalSeconds),
      });
    } catch (err) {
      const fieldErrors = err.fieldErrors?.() ?? {};
      setErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length) setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="monitor-form" onSubmit={handleSubmit} noValidate>
      <div className="field">
        <label htmlFor="monitor-name">Name</label>
        <input
          id="monitor-name"
          value={values.name}
          onChange={update('name')}
          placeholder="Marketing site"
          aria-invalid={Boolean(errors.name)}
        />
        {errors.name && <p className="field-error">{errors.name}</p>}
      </div>
      <div className="field field-grow">
        <label htmlFor="monitor-url">URL</label>
        <input
          id="monitor-url"
          value={values.url}
          onChange={update('url')}
          placeholder="https://example.com/health"
          aria-invalid={Boolean(errors.url)}
        />
        {errors.url && <p className="field-error">{errors.url}</p>}
      </div>
      <div className="field">
        <label htmlFor="monitor-interval">Check every</label>
        <select id="monitor-interval" value={values.intervalSeconds} onChange={update('intervalSeconds')}>
          {INTERVAL_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s < 60 ? `${s} seconds` : `${s / 60} minute${s === 60 ? '' : 's'}`}
            </option>
          ))}
        </select>
      </div>
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}
    </form>
  );
}
