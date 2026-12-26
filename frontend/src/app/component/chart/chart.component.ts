import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import * as echarts from 'echarts/core';
import { BarChart, HeatmapChart, LineChart, PieChart } from 'echarts/charts';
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
  CalendarComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
  CanvasRenderer,
]);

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

  private readonly chart = signal<echarts.ECharts | undefined>(undefined);

  constructor() {
    const element: HTMLElement = inject(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const chart = echarts.init(element);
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
