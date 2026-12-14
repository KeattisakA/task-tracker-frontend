import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Task } from '../../../shared/models/task';

@Component({
  imports: [RouterLink],
  selector: 'app-task-card',
  styleUrl: './task-card.css',
  templateUrl: './task-card.html',
})
export class TaskCard {
  task = input.required<Task>();
}
