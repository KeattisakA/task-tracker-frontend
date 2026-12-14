export interface Project {
  id: string;
  ownerId?: number | null;
  name: string;
  description: string;
  owner: string;
  memberCount: number;
  status: 'active' | 'planning' | 'completed';
}

export interface CreateProjectPayload {
  name: string;
  description?: string;
}

export interface UpdateProjectPayload {
  name: string;
  description?: string;
}
