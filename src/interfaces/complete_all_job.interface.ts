export interface CompleteAllJobResponse {
  jobId: string;
  todoListId: number;
  status: 'queued';
}

export interface CompleteAllJobPayload {
  todoListId: number;
}

export interface CompleteAllJobResult {
  todoListId: number;
  completedCount: number;
}
