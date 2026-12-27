import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Dashboard } from '../../shared/dashboard/dashboard';
import { ACTIVITIES_CONFIG } from './activities.config';

@Component({
  selector: 'app-activities',
  imports: [Dashboard],
  template: '<app-dashboard [config]="config"></app-dashboard>',
  styles: ':host { display: block; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Activities {
  protected readonly config = ACTIVITIES_CONFIG;
}
