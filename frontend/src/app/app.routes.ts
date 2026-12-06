import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { guestGuard } from './core/guards/guest.guard';
import {
  passwordResetEmailGuard,
  passwordResetTokenGuard,
} from './core/guards/password-reset.guard';
import { roleGuard } from './core/guards/role.guard';
import { twoFactorGuard } from './core/guards/two-factor.guard';
import { PUBLIC_ROUTES } from './features/public/public.routes';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./features/landing/landing.component').then((module) => module.LandingComponent),
  },
  ...PUBLIC_ROUTES,
  {
    path: 'auth',
    canActivate: [guestGuard],
    children: [
      {
        path: 'login',
        loadComponent: () =>
          import('./features/auth/login/login.component').then((module) => module.LoginComponent),
      },
      {
        path: 'register',
        loadComponent: () =>
          import('./features/auth/register/register.component').then(
            (module) => module.RegisterComponent,
          ),
      },
      {
        path: 'forgot-password',
        loadComponent: () =>
          import('./features/auth/forgot-password/forgot-password.component').then(
            (module) => module.ForgotPasswordComponent,
          ),
      },
      {
        path: 'verify-email',
        loadComponent: () =>
          import('./features/auth/verify-email/verify-email.component').then(
            (module) => module.VerifyEmailComponent,
          ),
      },
      {
        path: 'two-factor',
        canActivate: [twoFactorGuard],
        loadComponent: () =>
          import('./features/auth/two-factor/two-factor.component').then(
            (module) => module.TwoFactorComponent,
          ),
      },
      {
        path: 'verify-otp',
        canActivate: [passwordResetEmailGuard],
        loadComponent: () =>
          import('./features/auth/verify-otp/verify-otp.component').then(
            (module) => module.VerifyOtpComponent,
          ),
      },
      {
        path: 'reset-password',
        canActivate: [passwordResetTokenGuard],
        loadComponent: () =>
          import('./features/auth/reset-password/reset-password.component').then(
            (module) => module.ResetPasswordComponent,
          ),
      },
      { path: '', pathMatch: 'full', redirectTo: 'login' },
    ],
  },
  {
    path: '403',
    loadComponent: () =>
      import('./features/errors/forbidden.component').then((module) => module.ForbiddenComponent),
  },
  {
    path: '404',
    loadComponent: () =>
      import('./features/errors/not-found.component').then((module) => module.NotFoundComponent),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./shared/layout/main-layout.component').then((module) => module.MainLayoutComponent),
    children: [
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then(
            (module) => module.DashboardComponent,
          ),
      },
      {
        path: 'admin/users',
        canActivate: [roleGuard(['admin'])],
        loadComponent: () =>
          import('./features/admin/users/users.component').then((module) => module.UsersComponent),
      },
      {
        path: 'admin/contact-messages',
        canActivate: [roleGuard(['admin'])],
        data: {
          title: 'Contact messages',
          icon: 'mail',
          description: 'Read and triage messages sent from the public Contact Us page.',
        },
        loadComponent: () =>
          import('./features/admin/contact-messages/contact-messages.component').then(
            (module) => module.ContactMessagesComponent,
          ),
      },
      {
        path: 'projects',
        children: [
          {
            path: '',
            pathMatch: 'full',
            loadComponent: () =>
              import('./features/projects/project-list/project-list.component').then(
                (module) => module.ProjectListComponent,
              ),
          },
          {
            path: 'new',
            canActivate: [roleGuard(['admin', 'pm', 'client'])],
            loadComponent: () =>
              import('./features/projects/project-create/project-create.component').then(
                (module) => module.ProjectCreateComponent,
              ),
          },
          {
            path: ':id',
            loadComponent: () =>
              import('./features/projects/project-detail/project-detail.component').then(
                (module) => module.ProjectDetailComponent,
              ),
            children: [
              { path: '', pathMatch: 'full', redirectTo: 'overview' },
              {
                path: 'overview',
                loadComponent: () =>
                  import('./features/projects/project-detail/project-overview/project-overview.component').then(
                    (module) => module.ProjectOverviewComponent,
                  ),
              },
              {
                path: 'activity',
                loadComponent: () =>
                  import('./features/projects/project-detail/project-activity/project-activity.component').then(
                    (module) => module.ProjectActivityComponent,
                  ),
              },
              {
                path: 'requirements',
                children: [
                  {
                    path: '',
                    pathMatch: 'full',
                    loadComponent: () =>
                      import('./features/requirements/requirement-list/requirement-list.component').then(
                        (module) => module.RequirementListComponent,
                      ),
                  },
                  {
                    path: 'new',
                    canActivate: [roleGuard(['admin', 'pm', 'client'])],
                    data: { mode: 'create' },
                    loadComponent: () =>
                      import('./features/requirements/requirement-form/requirement-form.component').then(
                        (module) => module.RequirementFormComponent,
                      ),
                  },
                  {
                    path: ':requirementId/edit',
                    canActivate: [roleGuard(['admin', 'pm', 'client'])],
                    data: { mode: 'edit' },
                    loadComponent: () =>
                      import('./features/requirements/requirement-form/requirement-form.component').then(
                        (module) => module.RequirementFormComponent,
                      ),
                  },
                  {
                    path: ':requirementId',
                    loadComponent: () =>
                      import('./features/requirements/requirement-detail/requirement-detail.component').then(
                        (module) => module.RequirementDetailComponent,
                      ),
                  },
                ],
              },
              {
                path: 'tasks',
                loadComponent: () =>
                  import('./features/tasks/task-board.component').then(
                    (module) => module.TaskBoardComponent,
                  ),
              },
              {
                path: 'issues',
                children: [
                  {
                    path: '',
                    pathMatch: 'full',
                    loadComponent: () =>
                      import('./features/issues/issue-list/issue-list.component').then(
                        (module) => module.IssueListComponent,
                      ),
                  },
                  {
                    path: ':issueId',
                    loadComponent: () =>
                      import('./features/issues/issue-detail/issue-detail.component').then(
                        (module) => module.IssueDetailComponent,
                      ),
                  },
                ],
              },
              {
                path: 'files',
                data: {
                  title: 'Files',
                  icon: 'folder_shared',
                  description: 'Shared project files and deliverables.',
                },
                loadComponent: () =>
                  import('./features/files/files-tab.component').then(
                    (module) => module.FilesTabComponent,
                  ),
              },
              {
                path: 'discussion',
                data: {
                  title: 'Discussion',
                  icon: 'forum',
                  description: 'Project conversations and comment threads.',
                },
                loadComponent: () =>
                  import('./features/communication/project-discussion.component').then(
                    (module) => module.ProjectDiscussionComponent,
                  ),
              },
              {
                path: 'reports',
                data: {
                  title: 'Reports',
                  icon: 'insights',
                  description: 'Delivery reports and client summaries.',
                },
                loadComponent: () =>
                  import('./features/reports/reports.component').then(
                    (module) => module.ReportsComponent,
                  ),
              },
            ],
          },
        ],
      },
      {
        path: 'requirements',
        data: {
          title: 'Requirements',
          icon: 'assignment',
        },
        loadComponent: () =>
          import('./features/requirements/requirement-workspace/requirement-workspace.component').then(
            (module) => module.RequirementWorkspaceComponent,
          ),
      },
      {
        path: 'tasks',
        data: {
          title: 'Tasks',
          icon: 'task_alt',
          description: 'Browse the tasks assigned to you and log your progress.',
        },
        loadComponent: () =>
          import('./features/tasks/global-tasks.component').then(
            (module) => module.GlobalTasksComponent,
          ),
      },
      {
        path: 'issues',
        data: {
          title: 'Issues',
          icon: 'bug_report',
          description: 'Follow every issue across the projects you can access.',
        },
        loadComponent: () =>
          import('./features/issues/global-issues.component').then(
            (module) => module.GlobalIssuesComponent,
          ),
      },
      {
        path: 'files',
        data: {
          title: 'Files',
          icon: 'folder_shared',
          description: 'Shared project documents, attachments and deliverables.',
        },
        loadComponent: () =>
          import('./features/files/global-files.component').then(
            (module) => module.GlobalFilesComponent,
          ),
      },
      {
        path: 'search',
        data: {
          title: 'Search',
          icon: 'search',
          description: 'Search across the projects and records you can access.',
        },
        loadComponent: () =>
          import('./features/search/search-results.component').then(
            (module) => module.SearchResultsComponent,
          ),
      },
      {
        path: 'notifications',
        data: {
          title: 'Notifications',
          icon: 'notifications',
          description: 'Assignments, mentions, reviews, and reminders.',
        },
        loadComponent: () =>
          import('./features/notifications/notifications.component').then(
            (module) => module.NotificationsComponent,
          ),
      },
      {
        path: 'users/:id',
        data: {
          title: 'Developer profile',
          icon: 'person',
          description: 'Work details and links shared by a team member.',
        },
        loadComponent: () =>
          import('./features/profile/developer-profile/developer-profile.component').then(
            (module) => module.DeveloperProfileComponent,
          ),
      },
      {
        path: 'profile/security',
        data: {
          title: 'Security',
          icon: 'security',
          description: 'Manage your optional two-factor authentication settings.',
        },
        loadComponent: () =>
          import('./features/profile/security/security.component').then(
            (module) => module.SecurityComponent,
          ),
      },
      {
        path: 'profile',
        pathMatch: 'full',
        data: {
          title: 'Profile',
          icon: 'settings',
          description: 'Update your picture, work details, social links, and notifications.',
        },
        loadComponent: () =>
          import('./features/profile/profile.component').then((module) => module.ProfileComponent),
      },
      {
        path: 'communication',
        data: {
          title: 'Messages',
          icon: 'forum',
          description: 'Project discussions and comment threads in one place.',
        },
        loadComponent: () =>
          import('./features/communication/global-messages.component').then(
            (module) => module.GlobalMessagesComponent,
          ),
      },
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
    ],
  },
  {
    path: '**',
    loadComponent: () =>
      import('./features/errors/not-found.component').then((module) => module.NotFoundComponent),
  },
];
