import { Type } from '@angular/core';

export interface DashboardLink {
  /** Also the route: /<id> */
  id: string;
  label: string;
  /** Font Awesome icon name, e.g. "fa-person-running" */
  icon: string;
  /** Imports the page once it is opened */
  load: () => Promise<Type<unknown>>;
}

/** Every entry gets a route and a sidebar link. The first one is the landing page. */
export const DASHBOARDS: DashboardLink[] = [
  {
    id: 'activities',
    label: 'Activities',
    icon: 'fa-person-running',
    load: () => import('./activities/activities').then((m) => m.Activities),
  },
  {
    id: 'transactions',
    label: 'Transactions',
    icon: 'fa-credit-card',
    load: () => import('./transactions/transactions').then((m) => m.Transactions),
  },
  {
    id: 'compass',
    label: 'Compass',
    icon: 'fa-compass',
    load: () => import('./compass/compass').then((m) => m.Compass),
  },
  {
    id: 'utility',
    label: 'Utility',
    icon: 'fa-screwdriver-wrench',
    load: () => import('./utility/utility').then((m) => m.Utility),
  },
];
