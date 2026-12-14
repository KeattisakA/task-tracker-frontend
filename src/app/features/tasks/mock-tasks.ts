import { Task } from '../../shared/models/task';

export const MOCK_TASKS: Task[] = [
  {
    id: '001',
    title: 'Design system & CSS tokens',
    description:
      'Define global color palette, spacing scale, typography, and card shadows in styles.css.',
    status: 'done',
    assignee: 'Alice',
    dueDate: '2026-12-10',
    project: 'Frontend Refresh',
  },
  {
    id: '002',
    title: 'Implement Header & Login navigation',
    description:
      'Move login action to the top header bar and highlight the active route cleanly.',
    status: 'doing',
    assignee: 'Bob',
    dueDate: '2026-12-12',
    project: 'Frontend Refresh',
  },
  {
    id: '003',
    title: 'Build Task Card component',
    description:
      'Create a reusable task card showing status badge, assignee, and due date.',
    status: 'doing',
    assignee: 'Charlie',
    dueDate: '2026-12-14',
    project: 'TaskFlow Core',
  },
  {
    id: '004',
    title: 'Connect Task Detail route',
    description:
      'Display full task information when navigating to /tasks/:id from the task list.',
    status: 'todo',
    assignee: 'Alice',
    dueDate: '2026-12-16',
    project: 'TaskFlow Core',
  },
  {
    id: '005',
    title: 'Add project overview cards',
    description:
      'Populate the Projects page with workspace progress, member count, and active tasks.',
    status: 'todo',
    assignee: 'Dana',
    dueDate: '2026-12-18',
    project: 'Workspace Hub',
  },
  {
    id: '006',
    title: 'Responsive mobile sidebar polish',
    description:
      'Verify horizontal scrolling nav and padding on screens narrower than 768px.',
    status: 'done',
    assignee: 'Bob',
    dueDate: '2026-12-11',
    project: 'Frontend Refresh',
  },
];
