import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Activity } from './activity.service';
import { ACTIVITIES_CONFIG } from './activities.config';

const { toForm, update } = ACTIVITIES_CONFIG.editing!;

const activity: Activity = {
  _id: 'some-id',
  title: '2026-05-03 - TRAIN - RUN',
  date: '2026-05-03',
  event_type: 'TRAIN',
  event_name: '',
  workout_type: 'RUN',
  distance: 5,
  distance_unit: 'km',
  labels: [''],
  note: '',
  start_time: null,
  end_time: null,
  elevation_gain: null,
  elevation_gain_unit: null,
};

describe('editing an activity', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  function changes(edited: Activity, values: Record<string, string>) {
    TestBed.runInInjectionContext(() =>
      update(edited, { ...toForm(edited), ...values }),
    ).subscribe();
    const { request } = http.expectOne((r) => r.method === 'PATCH' && r.url.endsWith('/some-id'));
    return request.body;
  }

  it('updates the generated title and drops the empty label of imported activities', () => {
    expect(changes(activity, { event_type: 'RACE', event_name: 'SUN RUN' })).toEqual({
      title: '2026-05-03 - RACE - SUN RUN - RUN',
      date: '2026-05-03',
      event_type: 'RACE',
      event_name: 'SUN RUN',
      workout_type: 'RUN',
      distance: 5,
      distance_unit: 'km',
      labels: [],
      note: '',
    });
  });

  it('leaves a title written by hand alone', () => {
    expect(changes({ ...activity, title: 'Morning run' }, { distance: '6' })).not.toHaveProperty(
      'title',
    );
  });

  it('refuses to clear the elevation gain, which the API would ignore', () => {
    const climbed: Activity = { ...activity, elevation_gain: 80, elevation_gain_unit: 'm' };
    const failed = vi.fn();
    TestBed.runInInjectionContext(() =>
      update(climbed, { ...toForm(climbed), elevation_gain: '' }),
    ).subscribe({ error: failed });
    expect(failed).toHaveBeenCalled();
    http.expectNone(() => true);
  });
});
