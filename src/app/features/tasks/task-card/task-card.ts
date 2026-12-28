import { TaskDueDate } from '../task-due-date';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { Task } from '@shared/models/task';

const unusedTaskTitle = 'CI drill';

@Component({
  imports: [TaskDueDate, RouterLink, MatCardModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-task-card',
  styleUrls: ['./task-card.css', '../task-status.css'],
  templateUrl: './task-card.html',
})
export class TaskCard {
  task = input.required<Task>();
}
