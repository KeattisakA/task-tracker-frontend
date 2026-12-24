import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { Project } from '../../../shared/models/project';

export interface TaskCounts {
  total: number;
  done: number;
}

@Component({
  imports: [RouterLink, MatCardModule, MatIconModule, MatProgressBarModule],
  selector: 'app-project-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './project-card.css',
  templateUrl: './project-card.html',
})
export class ProjectCard {
  readonly project = input.required<Project>();
  readonly counts = input.required<TaskCounts | null>();
  readonly percent = computed(() => {
    const counts = this.counts();
    return counts?.total ? Math.floor((100 * counts.done) / counts.total) : 0;
  });
}
