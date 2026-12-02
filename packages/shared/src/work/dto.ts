import type { ProjectStatus, TaskPriority, TaskStatus, TripStatus } from './catalog.js';

export interface ProjectDto {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  startDate: string | null;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskDto {
  id: string;
  projectId: string | null;
  projectName: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeUserId: string | null;
  assigneeName: string | null;
  createdByUserId: string;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TripDto {
  id: string;
  title: string;
  destination: string;
  purpose: string | null;
  startDate: string;
  endDate: string;
  status: TripStatus;
  createdAt: string;
  updatedAt: string;
}
