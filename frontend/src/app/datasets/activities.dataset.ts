import { inject } from '@angular/core';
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

function toActivity(values: Record<string, string>): NewActivity {
  const { date, event_type, event_name, workout_type, distance_unit, note } = values;
  const { distance, labels, elevation_gain, elevation_gain_unit } = values;
  return {
    // Same format as the imported activities, within the 100 characters the API allows
    title: [date, event_type, event_name, workout_type].filter(Boolean).join(' - ').slice(0, 100),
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

export const ACTIVITIES: DatasetConfig<Activity> = {
  id: 'activities',
  label: 'Activities',
  icon: 'fa-person-running',
  noun: { one: 'Activity', many: 'Activities' },
  load: () => inject(ActivityService).getAll(),
  create: {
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
    save: (values) => inject(ActivityService).create(toActivity(values)),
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
