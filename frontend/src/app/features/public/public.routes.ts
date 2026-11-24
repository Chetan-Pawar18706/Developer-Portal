import type { Routes } from '@angular/router';

const loadShell = () =>
  import('./public-shell/public-shell.component').then((module) => module.PublicShellComponent);

/**
 * Public routes are intentionally unguarded so visitors can read About and send a
 * contact message without signing in. Signed-in users can open the same pages.
 */
export const PUBLIC_ROUTES: Routes = [
  {
    path: 'about',
    title: 'About Us | DevPortal',
    loadComponent: loadShell,
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./about/about.component').then((module) => module.AboutComponent),
      },
    ],
  },
  {
    path: 'contact',
    title: 'Contact Us | DevPortal',
    loadComponent: loadShell,
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./contact/contact.component').then((module) => module.ContactComponent),
      },
    ],
  },
];
