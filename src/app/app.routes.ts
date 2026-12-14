// ============================================================================
// EliteFiles | App Routes — Lazy Loading with Standalone Components
// ============================================================================
import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: '',
    redirectTo: '/upload',
    pathMatch: 'full',
  },
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login/login.component').then(m => m.LoginComponent),
    canActivate: [guestGuard],
  },
  {
    path: 'register',
    loadComponent: () => import('./features/auth/register/register.component').then(m => m.RegisterComponent),
    canActivate: [guestGuard],
  },
  {
    path: 'upload',
    loadComponent: () => import('./features/upload/upload.component').then(m => m.UploadComponent),
    canActivate: [authGuard],
  },
  {
    path: 'share-success/:token',
    loadComponent: () => import('./features/sharing/share-success/share-success.component').then(m => m.ShareSuccessComponent),
    canActivate: [authGuard],
  },
  {
    path: 'dashboard',
    loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent),
    canActivate: [authGuard],
  },
  {
    // Owner dashboard: users, Pro, earnings, usage (app owner only)
    path: 'admin',
    loadComponent: () => import('./features/admin/admin-dashboard.component').then(m => m.AdminDashboardComponent),
    canActivate: [adminGuard],
  },
  {
    path: 'share/:token',
    loadComponent: () => import('./features/public-share/public-share.component').then(m => m.PublicShareComponent),
    // NO auth guard — print shop has no account
  },
  {
    path: 'pricing',
    loadComponent: () => import('./features/subscription/plans/plans.component').then(m => m.PlansComponent),
  },
  {
    path: '**',
    loadComponent: () => import('./shared/components/not-found/not-found.component').then(m => m.NotFoundComponent),
  },
];
