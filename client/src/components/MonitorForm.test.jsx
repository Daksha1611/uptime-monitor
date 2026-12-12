import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api.js';
import { validateMonitor } from '../utils/validation.js';
import MonitorForm from './MonitorForm.jsx';

describe('validateMonitor', () => {
  it('requires a name and a valid http(s) URL', () => {
    expect(validateMonitor({ name: '', url: '' })).toEqual({
      name: 'Name is required',
      url: 'URL is required',
    });
    expect(validateMonitor({ name: 'x', url: 'example.com' }).url).toMatch(/full URL/);
    expect(validateMonitor({ name: 'x', url: 'ftp://example.com' }).url).toMatch(/http/);
    expect(validateMonitor({ name: 'x', url: 'https://example.com' })).toEqual({});
  });
});

describe('MonitorForm', () => {
  it('shows validation errors and does not submit invalid input', async () => {
    const onSubmit = vi.fn();
    render(<MonitorForm onSubmit={onSubmit} />);

    await userEvent.click(screen.getByRole('button', { name: 'Add monitor' }));

    expect(screen.getByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText('URL is required')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits trimmed values with a numeric interval', async () => {
    const onSubmit = vi.fn().mockResolvedValue();
    render(<MonitorForm onSubmit={onSubmit} />);

    await userEvent.type(screen.getByLabelText('Name'), '  Docs site ');
    await userEvent.type(screen.getByLabelText('URL'), 'https://docs.example.com');
    await userEvent.selectOptions(screen.getByLabelText('Check every'), '300');
    await userEvent.click(screen.getByRole('button', { name: 'Add monitor' }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Docs site',
      url: 'https://docs.example.com',
      intervalSeconds: 300,
    });
  });

  it('shows server-side field errors next to the right input', async () => {
    const serverError = new ApiError(400, 'Validation failed', [
      { field: 'url', message: 'Private and internal addresses cannot be monitored' },
    ]);
    render(<MonitorForm onSubmit={vi.fn().mockRejectedValue(serverError)} />);

    await userEvent.type(screen.getByLabelText('Name'), 'Router');
    await userEvent.type(screen.getByLabelText('URL'), 'http://192.168.1.1');
    await userEvent.click(screen.getByRole('button', { name: 'Add monitor' }));

    expect(await screen.findByText(/Private and internal addresses/)).toBeInTheDocument();
  });
});
