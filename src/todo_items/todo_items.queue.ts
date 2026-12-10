import { JobType } from 'bullmq';

export const TODO_ITEMS_QUEUE = 'todo-items';

export const COMPLETE_ALL_JOB = 'complete-all';

export const PENDING_COMPLETE_ALL_STATES: JobType[] = [
  'waiting',
  'active',
  'delayed',
  'prioritized',
];
