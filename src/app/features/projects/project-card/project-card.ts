import { Component, input, output } from '@angular/core';
import { Project } from '../../../shared/models/project';

@Component({
  imports: [],
  selector: 'app-project-card',
  styleUrl: './project-card.css',
  templateUrl: './project-card.html',
})
export class ProjectCard {
  project = input.required<Project>();
  taskCount = input<number>(0);
  doneCount = input<number>(0);

  selectProject = output<Project>();

  onSelect() {
    this.selectProject.emit(this.project());
  }
}
