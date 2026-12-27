import { Routes } from '@angular/router';
import { DASHBOARDS } from './view/dashboards';

export const routes: Routes = [
  { path: '', redirectTo: DASHBOARDS[0].id, pathMatch: 'full' },
  ...DASHBOARDS.map(({ id, label, load }) => ({
    path: id,
    title: `${label} | JTK`,
    loadComponent: load,
  })),
  { path: '**', redirectTo: '' },
];
