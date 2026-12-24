import { Routes } from '@angular/router';
import { memberGuard, sessionGuard } from './core/auth/guards';

export const routes: Routes = [
  {
    // Componentless parent: sessionGuard runs once for every page below.
    path: '',
    canActivate: [sessionGuard],
    children: [
      {
        path: '',
        title: 'My groups · Study Sync',
        loadComponent: () => import('./pages/home/home.page').then((m) => m.HomePage),
      },
      {
        path: 'groups/:id',
        title: 'Group · Study Sync',
        canActivate: [memberGuard],
        loadComponent: () => import('./pages/group/group.page').then((m) => m.GroupPage),
      },
      {
        path: 'groups/:id/sessions/:sessionId',
        title: 'Session · Study Sync',
        canActivate: [memberGuard],
        loadComponent: () => import('./pages/session/session.page').then((m) => m.SessionPage),
      },
      {
        path: 'join/:inviteCode',
        title: 'Join group · Study Sync',
        loadComponent: () =>
          import('./features/groups/join-group/join-group').then((m) => m.JoinGroup),
      },
      {
        path: 'not-a-member',
        title: 'Not a member · Study Sync',
        loadComponent: () =>
          import('./pages/not-member/not-member.page').then((m) => m.NotMemberPage),
      },
      { path: '**', redirectTo: '' },
    ],
  },
];
