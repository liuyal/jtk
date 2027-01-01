import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import * as echarts from 'echarts/core';
import { BarChart, HeatmapChart, LineChart, PieChart, SankeyChart } from 'echarts/charts';
import {
  CalendarComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  BarChart,
  HeatmapChart,
  LineChart,
  PieChart,
  SankeyChart,
  CalendarComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
  CanvasRenderer,
]);

function isLegendSelection(value: unknown): value is Record<string, boolean> {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every((selected) => typeof selected === 'boolean')
  );
}

@Component({
  selector: 'app-chart',
  template: '',
  styles: ':host { display: block; width: 100%; height: 100%; overflow: hidden; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'img', '[attr.aria-label]': 'label()' },
})
export class ChartComponent {
  readonly option = input.required<echarts.EChartsCoreOption>();
  readonly label = input.required<string>();
  readonly legendSelectionChange = output<Record<string, boolean>>();

  private readonly chart = signal<echarts.ECharts | undefined>(undefined);

  constructor() {
    const element: HTMLElement = inject(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const chart = echarts.init(element);
      chart.on('legendselectchanged', (event: unknown) => {
        if (
          typeof event !== 'object' ||
          event === null ||
          !('selected' in event) ||
          !isLegendSelection(event.selected)
        ) {
          console.error('Invalid chart legend selection event', event);
          return;
        }
        this.legendSelectionChange.emit({ ...event.selected });
      });
      const observer = new ResizeObserver(() => chart.resize());
      observer.observe(element);
      destroyRef.onDestroy(() => {
        observer.disconnect();
        chart.dispose();
      });
      this.chart.set(chart);
    });

    // Replacing series (rather than the whole option) keeps legend toggles across updates
    effect(() => this.chart()?.setOption(this.option(), { replaceMerge: ['series'] }));
  }
}
