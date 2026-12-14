import { Project } from '../../shared/models/project';

export const MOCK_PROJECTS: Project[] = [
  {
    id: 'p1',
    name: 'Frontend Refresh',
    description:
      'Modernize the Angular UI with a cohesive design system, responsive layout, and signal-based stores.',
    owner: 'Alice',
    memberCount: 4,
    status: 'active',
  },
  {
    id: 'p2',
    name: 'TaskFlow Core',
    description:
      'Build core task management flows including task cards, detail views, and status transitions.',
    owner: 'Charlie',
    memberCount: 3,
    status: 'active',
  },
  {
    id: 'p3',
    name: 'Workspace Hub',
    description:
      'Centralize project overview, team progress tracking, and workspace navigation.',
    owner: 'Dana',
    memberCount: 5,
    status: 'planning',
  },
];
