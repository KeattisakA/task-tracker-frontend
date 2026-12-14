import { Component, OnInit, inject } from '@angular/core';
import { TaskCard } from '../task-card/task-card';
import { TaskStore } from '../task.store';

@Component({
  imports: [TaskCard],
  selector: 'app-task-list',
  styleUrl: './task-list.css',
  templateUrl: './task-list.html',
})
export class TaskList implements OnInit {
  private readonly store = inject(TaskStore);

  readonly tasks = this.store.tasks;
  readonly loading = this.store.loading;
  readonly storeError = this.store.error;

  ngOnInit(): void {
    this.store.loadTasks();
  }
}
