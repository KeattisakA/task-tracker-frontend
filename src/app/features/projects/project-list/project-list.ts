import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { Project } from '../../../shared/models/project';
import { TaskStore } from '../../tasks/task.store';
import { ProjectCard } from '../project-card/project-card';
import { ProjectStore } from '../project.store';

@Component({
  imports: [ProjectCard, ReactiveFormsModule],
  selector: 'app-project-list',
  styleUrl: './project-list.css',
  templateUrl: './project-list.html',
})
export class ProjectList implements OnInit {
  private readonly store = inject(ProjectStore);
  private readonly taskStore = inject(TaskStore);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly projects = this.store.projects;
  readonly totalProjects = this.store.totalProjects;
  readonly loading = this.store.loading;
  readonly storeError = this.store.error;

  readonly showForm = signal(false);
  readonly submitting = signal(false);
  readonly formError = signal<string | null>(null);

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(255)]],
    description: [''],
  });

  ngOnInit(): void {
    this.store.loadProjects();
    this.taskStore.loadTasks();
  }

  readonly projectSummaries = computed(() => {
    const tasks = this.taskStore.tasks();
    return this.projects().map((project) => {
      const projectTasks = tasks.filter((t) => t.project === project.name);
      const doneCount = projectTasks.filter((t) => t.status === 'done').length;
      return {
        project,
        taskCount: projectTasks.length,
        doneCount,
      };
    });
  });

  toggleForm(): void {
    this.showForm.update((open) => !open);
    this.formError.set(null);
  }

  onCreateProject(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.formError.set(null);

    const raw = this.form.getRawValue();
    this.store
      .createProject({
        name: raw.name,
        description: raw.description || undefined,
      })
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: () => {
          this.form.reset({
            name: '',
            description: '',
          });
          this.showForm.set(false);
        },
        error: (err: HttpErrorResponse) => {
          if (err.status === 422 && err.error?.errors) {
            const errors = err.error.errors as Record<string, string[]>;
            for (const [field, messages] of Object.entries(errors)) {
              this.form.get(field)?.setErrors({ server: messages[0] });
            }
          } else {
            this.formError.set(
              err.error?.message ?? 'Failed to create project.',
            );
          }
        },
      });
  }

  onSelectProject(project: Project) {
    this.router.navigate(['/projects', project.id]);
  }
}
