import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Activity, ActivityService } from './activity.service';

describe('ActivityService', () => {
  it('requests further pages until one is not full', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    let result: Activity[] = [];
    TestBed.inject(ActivityService)
      .getAll()
      .subscribe((activities) => (result = activities));

    for (const [skip, size] of [
      [0, 1000],
      [1000, 1000],
      [2000, 3],
    ]) {
      const activities = Array.from({ length: size }, (_, i) => ({ _id: `${skip + i}` }));
      http
        .expectOne((request) => request.params.get('skip') === `${skip}`)
        .flush({ count: size, activities });
    }

    http.verify();
    expect(new Set(result.map(({ _id }) => _id)).size).toBe(2003);
  });
});
