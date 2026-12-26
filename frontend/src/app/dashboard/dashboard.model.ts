import { Observable } from 'rxjs';

/** A summable number carried by every record, e.g. distance, amount spent or kWh. */
export interface Measure<T> {
  id: string;
  label: string;
  /** Appended to formatted values, e.g. "km". Ignored when `format` is given. */
  unit?: string;
  decimals?: number;
  format?: (value: number) => string;
  /** Return null when the record has no such value. A measure no record has is hidden. */
  value: (record: T) => number | null;
  /** Colours trend badges. Leave unset when neither direction is good or bad. */
  higherIsBetter?: boolean;
}

/** A category records can be filtered, stacked and broken down by. */
export interface Dimension<T> {
  id: string;
  label: string;
  /** Return an empty value (or empty array) when the record has none. */
  value: (record: T) => string | string[];
  /** Shown for records without a value when grouping. */
  emptyLabel?: string;
  /** Records may hold several values, so the dimension can be filtered by but not grouped by. */
  multi?: boolean;
  /** Theme token per value, e.g. { RUN: '--accent' }. Other values get a palette colour. */
  colors?: Record<string, string>;
}

/** A table column. Hidden while no record has a value for it. */
export interface Column<T> {
  id: string;
  label: string;
  /** Used for sorting and, unless `format` is given, for display. */
  value: (record: T) => string | number | null;
  format?: (record: T) => string;
  align?: 'right';
  /** Renders the cell as a badge coloured like this dimension's values. */
  badge?: string;
}

/** An input in the popup that adds a record. */
export interface FormField {
  id: string;
  label: string;
  type: 'date' | 'text' | 'number' | 'select' | 'textarea';
  required?: boolean;
  /** Choices of a select. The first one is preselected. */
  options?: string[];
  /** Prefills an input. */
  initial?: () => string;
  min?: number;
  maxLength?: number;
  placeholder?: string;
  /** Takes the full width instead of half. */
  wide?: boolean;
}

export interface CreateConfig {
  fields: FormField[];
  /** Receives the trimmed text of every field by id, empty when left blank. */
  save: (values: Record<string, string>) => Observable<unknown>;
}

/** Everything the dashboard needs to know about one type of data. */
export interface DatasetConfig<T = any> {
  /** Also the route: /<id> */
  id: string;
  label: string;
  /** Font Awesome icon name, e.g. "fa-person-running" */
  icon: string;
  noun: { one: string; many: string };
  load: () => Observable<T[]>;
  /** Adds a button to create records. Leave out for data that is only imported. */
  create?: CreateConfig;
  /** Calendar date as YYYY-MM-DD */
  date: (record: T) => string;
  /** Names a record in highlights and the upcoming list. */
  title: (record: T) => string;
  /** The first one is selected initially. Record count is always offered in addition. */
  measures: Measure<T>[];
  /** May be empty, which leaves out the filters and the breakdown. */
  dimensions: Dimension<T>[];
  /** Dimension the charts are grouped by initially. Defaults to the first one. */
  defaultGroup?: string;
  columns: Column<T>[];
}

/** A record reduced to what the aggregation functions need. */
export interface Row<T = any> {
  raw: T;
  date: string;
  title: string;
  values: Record<string, number>;
  tags: Record<string, string[]>;
}

export type Granularity = 'week' | 'month' | 'year';

export interface Bucket {
  /** First day of the calendar period */
  start: string;
  /** Last day of the calendar period */
  end: string;
  total: number;
  count: number;
  /** False when part of the period is in the future or outside the covered dates */
  complete: boolean;
}
