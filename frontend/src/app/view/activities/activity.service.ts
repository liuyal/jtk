import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, reduce } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface Activity {
  _id: string;
  title: string;
  date: string;
  event_type: string;
  event_name: string;
  workout_type: string;
  distance: number;
  distance_unit: string;
  labels: string[];
  note: string;
  start_time: number | null;
  end_time: number | null;
  elevation_gain: number | null;
  elevation_gain_unit: string | null;
}

/** What the API accepts for a new activity. It rejects unknown fields. */
export type NewActivity = Omit<
  Activity,
  '_id' | 'start_time' | 'end_time' | 'elevation_gain' | 'elevation_gain_unit'
> &
  Partial<Pick<Activity, 'elevation_gain' | 'elevation_gain_unit'>>;

interface ActivityList {
  count: number;
  activities: Activity[];
}

@Injectable({ providedIn: 'root' })
export class ActivityService {
  /** Largest page the API allows */
  static readonly PAGE_SIZE = 1000;

  private readonly http = inject(HttpClient);
  private readonly url = `${environment.host}/api/${environment.apiVersion}/activities`;

  create(activity: NewActivity): Observable<Activity> {
    return this.http.post<Activity>(this.url, activity);
  }

  /** Only changes the given fields */
  update(id: string, changes: Partial<NewActivity>): Observable<Activity> {
    return this.http.patch<Activity>(`${this.url}/${id}`, changes);
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }

  /** Requests pages until one comes back short */
  getAll(): Observable<Activity[]> {
    const limit = ActivityService.PAGE_SIZE;
    const page = (skip: number) =>
      this.http.get<ActivityList>(this.url, { params: { limit, skip } });

    return page(0).pipe(
      expand(({ count }, index) => (count < limit ? EMPTY : page((index + 1) * limit))),
      reduce((all, { activities }) => all.concat(activities), [] as Activity[]),
    );
  }
}
