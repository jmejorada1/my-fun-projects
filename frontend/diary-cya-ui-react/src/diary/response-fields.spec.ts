import { describe, expect, it } from 'vitest';
import { responseData } from '../test/fixtures';
import { allResponseFields, responseFields } from './response-fields';

describe('responseFields', () => {
  it('shows every set field as text, in order', () => {
    const fields = responseFields({
      bodyText: 'Raised it with my manager',
      data: responseData({
        occurredAt: '2026-11-22T14:15:00Z',
        tags: ['honesty', 'stayed-calm'],
        tagGroups: { 'stayed-calm': 'self-control' },
        status: 'reported',
        reportedTo: 'My manager',
        outcome: 'helped',
        nextTime: 'Raise it in the meeting',
      }),
    });

    expect(fields.map((f) => [f.label, f.values])).toEqual([
      ['What I did', ['Raised it with my manager']],
      [
        'When I did it',
        [
          new Date('2026-11-22T14:15:00Z').toLocaleString(undefined, {
            dateStyle: 'medium',
            timeStyle: 'short',
          }),
        ],
      ],
      ['Tags', ['honesty (Positive)', 'stayed-calm (self-control)']],
      ['Status', ['Reported']],
      ['Reported or escalated to', ['My manager']],
      ['Outcome', ['Helped']],
      ['Next time', ['Raise it in the meeting']],
    ]);
  });

  it('leaves out unset fields, but allResponseFields keeps them all', () => {
    const content = { bodyText: 'Walked away', data: responseData() };

    expect(responseFields(content).map((f) => f.key)).toEqual(['bodyText', 'occurredAt']);
    expect(allResponseFields(content)).toHaveLength(7);
  });
});
