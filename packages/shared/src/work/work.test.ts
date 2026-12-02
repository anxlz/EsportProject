import { describe, expect, test } from 'bun:test';
import {
  projectCreateSchema,
  taskCreateSchema,
  taskListQuerySchema,
  tripCreateSchema,
} from './schemas.js';

describe('project, task and trip schemas', () => {
  test('applies safe defaults and accepts a personal-task filter', () => {
    expect(projectCreateSchema.parse({ name: 'Spring split' }).status).toBe('planned');
    expect(taskCreateSchema.parse({ title: 'Book scrims' }).priority).toBe('normal');
    expect(taskListQuerySchema.parse({ mine: 'true' })).toEqual({ mine: 'true' });
  });

  test('rejects invalid date ranges and malformed project references', () => {
    expect(
      projectCreateSchema.safeParse({
        name: 'Project',
        startDate: '2026-04-02',
        dueDate: '2026-04-01',
      }).success,
    ).toBe(false);
    expect(
      tripCreateSchema.safeParse({
        title: 'Tournament',
        destination: 'Riyadh',
        startDate: '2026-06-02',
        endDate: '2026-06-01',
      }).success,
    ).toBe(false);
    expect(taskCreateSchema.safeParse({ title: 'Task', projectId: 'not-a-uuid' }).success).toBe(
      false,
    );
  });
});
