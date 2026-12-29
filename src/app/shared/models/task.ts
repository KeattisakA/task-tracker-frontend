export type TaskStatus = 'todo' | 'doing' | 'done';

export interface Task {
  id: string;
  projectId?: number;
  projectOwnerId?: number | null;
  assigneeId?: number | null;
  title: string;
  description: string;
  status: TaskStatus;
  assignee: string;
  dueDate: string;
  project: string;
}

export interface TaskPage {
  data: Task[];
  meta: {
    current_page: number;
    per_page?: number;
    last_page: number;
    total: number;
  };
}

export interface TaskComment {
  id: number;
  task_id: number;
  body: string;
  author: { id: number; name: string } | null;
}

export interface CommentPage {
  data: TaskComment[];
  meta: TaskPage['meta'];
}

export interface TaskAttachment {
  id: number;
  task_id: number;
  original_name: string;
  size: number;
  created_at: string;
  can_delete: boolean;
}

export interface AttachmentPage {
  data: TaskAttachment[];
  meta: TaskPage['meta'];
}

export interface CreateTaskPayload {
  project_id: number;
  title: string;
  description?: string;
  status?: TaskStatus;
  due_date?: string;
  assignee_id?: number | null;
}

export interface UpdateTaskPayload {
  due_date?: string | null;
  project_id?: number;
  title?: string;
  description?: string | null;
  status?: TaskStatus;
}
