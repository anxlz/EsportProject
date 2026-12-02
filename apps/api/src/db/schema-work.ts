/**
 * Part 3 schema: projects, tasks and organization travel plans.
 * Tenant-owned relationships use composite organization/id foreign keys.
 */
import { sql } from 'drizzle-orm';
import { check, date, foreignKey, index, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { appSchema, organizationMembers, organizations, users } from './schema.js';

const tstz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => tstz('created_at').notNull().defaultNow();
const updatedAt = () => tstz('updated_at').notNull().defaultNow();

export const projects = appSchema.table(
  'projects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    status: text('status').notNull().default('planned'),
    startDate: date('start_date', { mode: 'string' }),
    dueDate: date('due_date', { mode: 'string' }),
    createdByUserId: uuid('created_by_user_id').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('projects_org_id_unique').on(t.organizationId, t.id),
    index('projects_org_status_idx').on(t.organizationId, t.status),
    check('projects_status', sql`${t.status} in ('planned', 'active', 'completed', 'archived')`),
    check(
      'projects_date_order',
      sql`${t.startDate} is null or ${t.dueDate} is null or ${t.startDate} <= ${t.dueDate}`,
    ),
  ],
);

export const tasks = appSchema.table(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id'),
    title: text('title').notNull(),
    description: text('description'),
    status: text('status').notNull().default('todo'),
    priority: text('priority').notNull().default('normal'),
    assigneeUserId: uuid('assignee_user_id'),
    createdByUserId: uuid('created_by_user_id')
      .notNull()
      .references(() => users.id),
    dueDate: date('due_date', { mode: 'string' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('tasks_org_id_unique').on(t.organizationId, t.id),
    index('tasks_org_status_idx').on(t.organizationId, t.status),
    index('tasks_assignee_idx').on(t.organizationId, t.assigneeUserId, t.dueDate),
    foreignKey({
      name: 'tasks_project_fk',
      columns: [t.organizationId, t.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'tasks_assignee_fk',
      columns: [t.organizationId, t.assigneeUserId],
      foreignColumns: [organizationMembers.organizationId, organizationMembers.userId],
    }).onDelete('restrict'),
    check('tasks_status', sql`${t.status} in ('todo', 'in_progress', 'done', 'cancelled')`),
    check('tasks_priority', sql`${t.priority} in ('low', 'normal', 'high', 'urgent')`),
  ],
);

export const trips = appSchema.table(
  'trips',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    destination: text('destination').notNull(),
    purpose: text('purpose'),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }).notNull(),
    status: text('status').notNull().default('planned'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('trips_org_id_unique').on(t.organizationId, t.id),
    index('trips_org_dates_idx').on(t.organizationId, t.startDate, t.endDate),
    check('trips_status', sql`${t.status} in ('planned', 'booked', 'completed', 'cancelled')`),
    check('trips_date_order', sql`${t.startDate} <= ${t.endDate}`),
  ],
);
