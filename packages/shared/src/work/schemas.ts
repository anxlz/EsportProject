import { z } from 'zod';
import { PROJECT_STATUSES, TASK_PRIORITIES, TASK_STATUSES, TRIP_STATUSES } from './catalog.js';

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).nullable().optional();
const uuid = z.uuid();
const date = z.iso.date();

const projectFields = z.object({
  name: text(160).min(1),
  description: optionalText(4000),
  status: z.enum(PROJECT_STATUSES).default('planned'),
  startDate: date.nullable().optional(),
  dueDate: date.nullable().optional(),
});
export const projectCreateSchema = projectFields.refine(
  (value) => !value.startDate || !value.dueDate || value.startDate <= value.dueDate,
  { path: ['dueDate'], message: 'due_before_start' },
);
export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;

export const projectUpdateSchema = projectFields
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'at_least_one_field');
export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;

export const taskCreateSchema = z.object({
  projectId: uuid.nullable().optional(),
  title: text(200).min(1),
  description: optionalText(4000),
  status: z.enum(TASK_STATUSES).default('todo'),
  priority: z.enum(TASK_PRIORITIES).default('normal'),
  assigneeUserId: uuid.nullable().optional(),
  dueDate: date.nullable().optional(),
});
export type TaskCreateInput = z.infer<typeof taskCreateSchema>;

export const taskUpdateSchema = taskCreateSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'at_least_one_field');
export type TaskUpdateInput = z.infer<typeof taskUpdateSchema>;

export const taskListQuerySchema = z.object({
  mine: z.enum(['true', 'false']).optional(),
  projectId: uuid.optional(),
  status: z.enum(TASK_STATUSES).optional(),
});
export type TaskListQuery = z.infer<typeof taskListQuerySchema>;

const tripFields = z.object({
  title: text(160).min(1),
  destination: text(200).min(1),
  purpose: optionalText(2000),
  startDate: date,
  endDate: date,
  status: z.enum(TRIP_STATUSES).default('planned'),
});
export const tripCreateSchema = tripFields.refine((value) => value.endDate >= value.startDate, {
  path: ['endDate'],
  message: 'end_before_start',
});
export type TripCreateInput = z.infer<typeof tripCreateSchema>;

export const tripUpdateSchema = tripFields
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'at_least_one_field');
export type TripUpdateInput = z.infer<typeof tripUpdateSchema>;
