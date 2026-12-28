import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { ErrorState } from '@shared/ui/states';
import { finalize } from 'rxjs';

@Component({
  imports: [
    ErrorState,
    RouterLink,
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
  ],
  selector: 'app-register',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../login/login.css',
  templateUrl: './register.html',
})
export class Register {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly form = this.fb.group(
    {
      name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
      email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
      password: ['', [Validators.required, Validators.minLength(8)]],
      password_confirmation: ['', Validators.required],
    },
    {
      validators: (group) =>
        group.value.password === group.value.password_confirmation ? null : { mismatch: true },
    },
  );

  readonly confirmationMatcher: ErrorStateMatcher = {
    isErrorState: (control) =>
      !!control?.touched && (control.invalid || this.form.hasError('mismatch')),
  };

  onSubmit(): void {
    if (this.loading()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    const data = this.form.getRawValue();
    this.auth
      .register({ ...data, name: data.name.trim() })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: () => this.router.navigate(['/tasks']),
        error: (err: HttpErrorResponse) => {
          if (err.status === 422 && err.error?.errors) {
            for (const field of Object.keys(this.form.controls)) {
              const message = err.error.errors[field]?.[0];
              if (message) this.form.get(field)?.setErrors({ server: message });
            }
            if (this.form.invalid) return;
          }
          this.errorMessage.set('Could not create your account. Please try again.');
        },
      });
  }
}
