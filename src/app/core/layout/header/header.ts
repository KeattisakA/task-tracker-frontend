import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { Router, RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { TaskProgress } from '../../../features/tasks/task-progress';
import { AuthService } from '../../auth/auth.service';

@Component({
  imports: [RouterLink, MatToolbarModule, MatButtonModule, MatIconModule, MatMenuModule],
  selector: 'app-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './header.css',
  templateUrl: './header.html',
})
export class Header {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly showMenu = input(false);
  readonly menuOpen = input(false);
  readonly menuToggle = output<void>();
  readonly progress = inject(TaskProgress);
  readonly isAuthenticated = this.auth.isAuthenticated;
  readonly doneCount = toSignal(
    toObservable(this.isAuthenticated).pipe(
      switchMap((signedIn) => signedIn ? this.progress.doneCount$ : of(undefined)),
    ),
  );
  readonly user = this.auth.user;

  onLogout() {
    this.auth.logout().subscribe(() => {
      this.router.navigate(['/login']);
    });
  }
}
