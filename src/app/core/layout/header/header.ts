import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { TaskStore } from '../../../features/tasks/task.store';

@Component({
  imports: [RouterLink, RouterLinkActive],
  selector: 'app-header',
  styleUrl: './header.css',
  templateUrl: './header.html',
})
export class Header {
  private readonly store = inject(TaskStore);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  doneCount = this.store.doneCount;
  isAuthenticated = this.auth.isAuthenticated;
  user = this.auth.user;

  onLogout() {
    this.auth.logout().subscribe(() => {
      this.router.navigate(['/login']);
    });
  }
}
