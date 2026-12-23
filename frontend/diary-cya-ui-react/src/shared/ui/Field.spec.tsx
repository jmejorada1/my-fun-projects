import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Field } from './Field';

function renderField(props: { hint?: string; error?: string | null }) {
  render(
    <Field label="Email" {...props}>
      {(control) => <input {...control} />}
    </Field>,
  );
  return screen.getByLabelText('Email');
}

describe('Field', () => {
  it('labels its control, which is valid and undescribed with no hint or error', () => {
    const input = renderField({});

    expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(input).not.toHaveAttribute('aria-describedby');
  });

  it('shows its error and links it to the control', () => {
    const input = renderField({ error: 'Enter a valid email address.' });

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Enter a valid email address.');
  });

  it('links both the hint and the error, hint first', () => {
    const input = renderField({
      hint: 'We never share it.',
      error: 'Enter a valid email address.',
    });

    expect(input).toHaveAccessibleDescription('We never share it. Enter a valid email address.');
  });

  it('treats a null error as no error', () => {
    const input = renderField({ hint: 'We never share it.', error: null });

    expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(input).toHaveAccessibleDescription('We never share it.');
  });
});
