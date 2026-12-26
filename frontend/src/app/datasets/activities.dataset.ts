import { inject } from '@angular/core';
import { DatasetConfig } from '../dashboard/dashboard.model';
import { Activity, ActivityService } from '../services/activity.service';

const KM_PER_MILE = 1.609344;
const METRES_PER_FOOT = 0.3048;

function distanceKm({ distance, distance_unit }: Activity): number {
  return distance_unit === 'mi' ? distance * KM_PER_MILE : distance;
}

function elevationMetres({ elevation_gain, elevation_gain_unit }: Activity): number | null {
  if (elevation_gain === null) return null;
  return elevation_gain_unit === 'ft' ? elevation_gain * METRES_PER_FOOT : elevation_gain;
}

export const ACTIVITIES: DatasetConfig<Activity> = {
  id: 'activities',
  label: 'Activities',
  icon: 'fa-person-running',
  noun: { one: 'activity', many: 'activities' },
  load: () => inject(ActivityService).getAll(),
  date: (activity) => activity.date,
  title: (activity) =>
    activity.event_name || `${activity.workout_type} (${activity.event_type.toLowerCase()})`,
  measures: [
    { id: 'distance', label: 'Distance', unit: 'km', higherIsBetter: true, value: distanceKm },
    {
      id: 'elevation',
      label: 'Elevation gain',
      unit: 'm',
      decimals: 0,
      higherIsBetter: true,
      value: elevationMetres,
    },
  ],
  dimensions: [
    {
      id: 'workout',
      label: 'Workout type',
      value: (activity) => activity.workout_type,
      colors: {
        RUN: '--accent',
        BIKE: '--blue',
        SWIM: '--teal',
        HIKE: '--violet',
        OTHER: '--text-faint',
      },
    },
    {
      id: 'eventType',
      label: 'Event type',
      value: (activity) => activity.event_type,
      colors: { TRAIN: '--info', RACE: '--warn' },
    },
    {
      id: 'event',
      label: 'Event',
      emptyLabel: 'No event',
      value: (activity) => activity.event_name,
    },
    { id: 'label', label: 'Label', multi: true, value: (activity) => activity.labels },
  ],
  defaultGroup: 'workout',
  columns: [
    { id: 'date', label: 'Date', value: (activity) => activity.date },
    { id: 'type', label: 'Type', badge: 'eventType', value: (activity) => activity.event_type },
    {
      id: 'workout',
      label: 'Workout',
      badge: 'workout',
      value: (activity) => activity.workout_type,
    },
    {
      id: 'distance',
      label: 'Distance',
      value: distanceKm,
      format: (activity) => `${activity.distance} ${activity.distance_unit}`,
    },
    { id: 'event', label: 'Event', value: (activity) => activity.event_name },
    {
      id: 'labels',
      label: 'Labels',
      value: (activity) => activity.labels.filter(Boolean).join(', '),
    },
    {
      id: 'elevation',
      label: 'Elevation gain',
      value: elevationMetres,
      format: (activity) => `${activity.elevation_gain} ${activity.elevation_gain_unit}`,
    },
    { id: 'note', label: 'Note', value: (activity) => activity.note },
  ],
};
