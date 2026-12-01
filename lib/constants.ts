// Pure constants and types. Safe to import from client components (no Node or DB code).
export const ITEM_KINDS = ['DOCUMENT', 'CERTIFICATE', 'TECH_EVIDENCE'] as const;
export const ITEM_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'READY_FOR_REVIEW', 'APPROVED', 'NOT_APPLICABLE'] as const;
export const IT_SCOPES = ['IT', 'IT_OT', 'OT', 'SUPPORTING', 'NON_IT'] as const;
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const CLIENT_STATUSES = ['ACTIVE', 'ON_HOLD', 'ARCHIVED'] as const;
export const ENGAGEMENT_STATUSES = ['PLANNING', 'ACTIVE', 'AUDIT_SCHEDULED', 'CERTIFIED', 'CLOSED'] as const;
export const DOC_STATUSES = ['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'SUPERSEDED'] as const;
export const TASK_STATUSES = ['TODO', 'DOING', 'BLOCKED', 'DONE'] as const;

export type ItemKind = (typeof ITEM_KINDS)[number];
export type ItemStatus = (typeof ITEM_STATUSES)[number];
export type ItScope = (typeof IT_SCOPES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type DocStatus = (typeof DOC_STATUSES)[number];

