import { describe, expect, it } from 'vitest';
import { DiaryDataError } from '../../diary/diary-schema';
import { diaryResponse } from '../../test/fixtures';
import {
  editResponseForm,
  editedResponseData,
  newResponseForm,
  toResponseData,
  validateResponseForm,
} from './response-form';

const NOW = new Date(2026, 10, 22, 9, 15);

describe('response form', () => {
  it('starts empty, at now', () => {
    const form = newResponseForm(NOW);

    expect(form.occurredAt).toBe('2026-11-22T09:15');
    expect(form.tags).toEqual({ tags: [], tagGroups: {} });
    expect(validateResponseForm(form)).toEqual({ bodyText: 'Describe what you did or said.' });
  });

  it('requires a when, and keeps "next time" to 1,000 characters', () => {
    const form = {
      ...newResponseForm(NOW),
      bodyText: 'x',
      occurredAt: '',
      nextTime: 'y'.repeat(1001),
    };

    expect(validateResponseForm(form)).toEqual({
      occurredAt: 'Enter when you did it.',
      nextTime: 'Keep it to 1000 characters.',
    });
  });

  it('serializes every field', () => {
    const data = toResponseData({
      bodyText: 'Raised it',
      occurredAt: '2026-11-22T09:15',
      tags: { tags: ['honesty', 'stayed-calm'], tagGroups: { 'stayed-calm': 'self-control' } },
      status: 'reported',
      reportedTo: ' My manager ',
      outcome: 'helped',
      nextTime: ' Raise it sooner ',
    });

    expect(data).toMatchObject({
      kind: 'response',
      tags: ['honesty', 'stayed-calm'],
      tagGroups: { 'stayed-calm': 'self-control' },
      status: 'reported',
      reportedTo: 'My manager',
      outcome: 'helped',
      nextTime: 'Raise it sooner',
    });
    expect(Date.parse(data.occurredAt)).toBe(NOW.getTime());
  });

  it('drops who it went to once the status no longer asks for it', () => {
    const form = {
      ...newResponseForm(NOW),
      bodyText: 'x',
      status: 'resolved' as const,
      reportedTo: 'HR',
    };

    expect(toResponseData(form)).not.toHaveProperty('reportedTo');
  });

  it('lets the schema refuse what the form cannot catch', () => {
    const form = { ...newResponseForm(NOW), bodyText: 'x', outcome: 'great' as never };

    expect(() => toResponseData(form)).toThrow(DiaryDataError);
  });

  it('round-trips a saved response, keeping an untouched when byte for byte', () => {
    const saved = diaryResponse(
      {},
      {
        occurredAt: '2026-11-21T14:00:27Z',
        tags: ['anger'],
        status: 'escalated',
        reportedTo: 'Skip-level',
      },
    );

    const form = editResponseForm(saved);

    expect(form).toMatchObject({ status: 'escalated', reportedTo: 'Skip-level', outcome: null });
    expect(editedResponseData(form, saved)).toEqual(saved.data);
  });

  it('adds an outcome to a saved response', () => {
    const saved = diaryResponse({}, { tags: ['anger'] });
    const form = { ...editResponseForm(saved), outcome: 'made-worse' as const, nextTime: 'Wait' };

    expect(editedResponseData(form, saved)).toEqual({
      ...saved.data,
      outcome: 'made-worse',
      nextTime: 'Wait',
    });
  });

  it('uses the new when once it is changed', () => {
    const saved = diaryResponse({}, { occurredAt: '2026-11-21T14:00:27Z' });
    const form = { ...editResponseForm(saved), occurredAt: '2026-11-23T08:00' };

    expect(Date.parse(editedResponseData(form, saved).occurredAt)).toBe(
      new Date(2026, 10, 23, 8, 0).getTime(),
    );
  });
});
