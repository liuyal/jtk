import { inject } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { todayIso } from '../dashboard/dashboard.dates';
import { DatasetConfig } from '../dashboard/dashboard.model';
import { Activity, ActivityService, NewActivity } from '../services/activity.service';

const KM_PER_MILE = 1.609344;
const METRES_PER_FOOT = 0.3048;

function distanceKm({ distance, distance_unit }: Activity): number {
  return distance_unit === 'mi' ? distance * KM_PER_MILE : distance;
}

function elevationMetres({ elevation_gain, elevation_gain_unit }: Activity): number | null {
  if (elevation_gain === null) return null;
  return elevation_gain_unit === 'ft' ? elevation_gain * METRES_PER_FOOT : elevation_gain;
}

/** Same format as the imported activities, within the 100 characters the API allows */
function defaultTitle(
  activity: Pick<Activity, 'date' | 'event_type' | 'event_name' | 'workout_type'>,
): string {
  const { date, event_type, event_name, workout_type } = activity;
  return [date, event_type, event_name, workout_type].filter(Boolean).join(' - ').slice(0, 100);
}

function toActivity(values: Record<string, string>): NewActivity {
  const { date, event_type, event_name, workout_type, distance_unit, note } = values;
  const { distance, labels, elevation_gain, elevation_gain_unit } = values;
  return {
    title: defaultTitle({ date, event_type, event_name, workout_type }),
    date,
    event_type,
    event_name,
    workout_type,
    distance: Number(distance),
    distance_unit,
    labels: labels
      .split(',')
      .map((label) => label.trim())
      .filter(Boolean),
    note,
    // The API only accepts a unit together with a gain
    ...(elevation_gain && { elevation_gain: Number(elevation_gain), elevation_gain_unit }),
  };
}

function toForm(activity: Activity): Record<string, string> {
  const { date, event_type, event_name, workout_type, distance_unit, note } = activity;
  return {
    date,
    event_type,
    event_name,
    workout_type,
    distance: String(activity.distance),
    distance_unit,
    elevation_gain: activity.elevation_gain === null ? '' : String(activity.elevation_gain),
    elevation_gain_unit: activity.elevation_gain_unit ?? '',
    labels: activity.labels.filter(Boolean).join(', '),
    note,
  };
}

function update(activity: Activity, values: Record<string, string>): Observable<Activity> {
  // The API ignores empty values, so it would keep the old gain without saying so
  if (activity.elevation_gain !== null && !values['elevation_gain']) {
    return throwError(() => new Error('Elevation gain cannot be removed. Enter 0 instead.'));
  }
  const { title, ...changes } = toActivity(values);
  // Titles written by hand stay as they are
  const isDefault = activity.title === defaultTitle(activity);
  return inject(ActivityService).update(activity._id, isDefault ? { title, ...changes } : changes);
}

export const ACTIVITIES: DatasetConfig<Activity> = {
  id: 'activities',
  label: 'Activities',
  icon: 'fa-person-running',
  noun: { one: 'Activity', many: 'Activities' },
  load: () => inject(ActivityService).getAll(),
  editing: {
    fields: [
      { id: 'date', label: 'Date', type: 'date', required: true, initial: () => todayIso() },
      { id: 'event_type', label: 'Type', type: 'select', options: ['TRAIN', 'RACE'] },
      {
        id: 'workout_type',
        label: 'Workout',
        type: 'select',
        options: ['RUN', 'BIKE', 'SWIM', 'HIKE', 'OTHER'],
      },
      {
        id: 'event_name',
        label: 'Event',
        type: 'text',
        maxLength: 100,
        placeholder: 'e.g. SUN RUN',
      },
      { id: 'distance', label: 'Distance', type: 'number', required: true, min: 0.01 },
      { id: 'distance_unit', label: 'Distance unit', type: 'select', options: ['km', 'mi'] },
      { id: 'elevation_gain', label: 'Elevation gain', type: 'number', min: 0 },
      { id: 'elevation_gain_unit', label: 'Elevation unit', type: 'select', options: ['m', 'ft'] },
      {
        id: 'labels',
        label: 'Labels',
        type: 'text',
        placeholder: 'Separate with commas',
        wide: true,
      },
      { id: 'note', label: 'Note', type: 'textarea', maxLength: 1000, wide: true },
    ],
    toForm,
    create: (values) => inject(ActivityService).create(toActivity(values)),
    update,
    remove: (activity) => inject(ActivityService).remove(activity._id),
  },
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
