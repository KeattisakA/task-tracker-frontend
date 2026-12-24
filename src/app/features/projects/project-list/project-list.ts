import { EmptyState, ErrorState } from '../../../shared/ui/states';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { finalize } from 'rxjs';

import { ProjectCard } from '../project-card/project-card';
import { ProjectStore } from '../project.store';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EmptyState,
    ErrorState,
    ProjectCard,
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
  ],
  selector: 'app-project-list',
  styleUrl: './project-list.css',
  templateUrl: './project-list.html',
})
export class ProjectList implements OnInit {
  private readonly store = inject(ProjectStore);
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
    this.reload();
  }

  reload(): void {
    this.store.loadProjects();
  }

  toggleForm(): void {
    this.showForm.update((open) => !open);
    this.formError.set(null);
  }

  onCreateProject(): void {
    if (this.submitting()) return;
    if (!this.form.controls.name.value.trim())
      this.form.controls.name.setErrors({ required: true });
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.formError.set(null);

    const raw = this.form.getRawValue();
    this.store
      .createProject({
        name: raw.name.trim(),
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
            this.formError.set(err.error?.message ?? 'Failed to create project.');
          }
        },
      });
  }
}
