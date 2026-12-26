import { Routes } from '@angular/router';
import { DATASETS } from './datasets';

export const routes: Routes = [
  { path: '', redirectTo: DATASETS[0].id, pathMatch: 'full' },
  // One route each, so switching datasets starts with a fresh dashboard
  ...DATASETS.map((dataset) => ({
    path: dataset.id,
    title: `${dataset.label} | JTK`,
    loadComponent: () => import('./view/dashboard/dashboard').then((m) => m.Dashboard),
    data: { dataset },
  })),
  { path: '**', redirectTo: '' },
];
