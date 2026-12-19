import { TaskStatus, WorkflowType } from '@prisma/client';

export interface DefaultWorkflowTaskSpec {
  taskType: string;
  type: WorkflowType;
  notes: string;
}

export const DEFAULT_POST_PRODUCTION_TASKS: readonly DefaultWorkflowTaskSpec[] = [
  {
    taskType: 'RAW_INGEST_AND_DUMP',
    type: WorkflowType.RAW_INGEST,
    notes: 'Dump all camera cards, checksum verify & generate proxies',
  },
  {
    taskType: 'COLOR_CORRECTION',
    type: WorkflowType.COLOR_GRADING,
    notes: 'Master color grading and exposure balancing across all shots',
  },
  {
    taskType: 'HIGHLIGHT_TEASER',
    type: WorkflowType.TEASER_REEL,
    notes: '60-second teaser reel for social media & client preview',
  },
  {
    taskType: 'ALBUM_DESIGN',
    type: WorkflowType.ALBUM_DESIGN,
    notes: 'Photo selection curation & storybook album layout design',
  },
  {
    taskType: 'CINEMATIC_FILM',
    type: WorkflowType.CINEMATIC_FILM,
    notes: 'Full cinematic event film with audio mixing',
  },
];

export function buildDefaultWorkflowTasks(params: {
  tenantId: string;
  jobId: string;
  eventBookingId: string;
}) {
  return DEFAULT_POST_PRODUCTION_TASKS.map((t) => ({
    tenantId: params.tenantId,
    jobId: params.jobId,
    eventBookingId: params.eventBookingId,
    type: t.type,
    taskType: t.taskType,
    status: TaskStatus.PENDING,
    notes: t.notes,
  }));
}
