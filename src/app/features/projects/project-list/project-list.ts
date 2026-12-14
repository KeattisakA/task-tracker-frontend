import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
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
  private readonly fb = inject(FormBuilder);

  readonly projects = this.store.projects;
  readonly totalProjects = this.store.totalProjects;
  readonly loading = this.store.loading;
  readonly storeError = this.store.error;

  readonly showForm = signal(false);
  readonly submitting = signal(false);
  readonly fieldErrors = signal<Record<string, string[]>>({});
  readonly formError = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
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
    this.fieldErrors.set({});
    this.formError.set(null);
  }

  onCreateProject(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.fieldErrors.set({});
    this.formError.set(null);

    const raw = this.form.getRawValue();
    this.store
      .createProject({
        name: raw.name,
        description: raw.description || undefined,
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.form.reset({
            name: '',
            description: '',
          });
          this.showForm.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.submitting.set(false);
          if (err.status === 422 && err.error?.errors) {
            this.fieldErrors.set(err.error.errors);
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
