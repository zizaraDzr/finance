<template>
  <article class="card chart-card" :class="{ 'chart-card--income': isIncome }">
    <header class="card__head">
      <div>
        <p class="eyebrow">Динамика</p>
        <h2>{{ trendTitle }}</h2>
        <span>{{ trendSubtitle }}</span>
      </div>
    </header>

    <div class="trend-legend" aria-label="Легенда графика">
      <span
        ><i class="trend-legend__marker trend-legend__marker--current"></i
        >{{ trendCurrentLabel }}</span
      >
      <span
        ><i class="trend-legend__marker trend-legend__marker--previous"></i
        >{{ trendPreviousLabel }}</span
      >
    </div>

    <div class="trend-chart">
      <svg :viewBox="`0 0 ${chartWidth} ${chartHeight}`" role="img" :aria-label="trendAriaLabel">
        <line
          class="trend-chart__baseline"
          :x1="chartPlotLeft"
          :x2="chartWidth - chartPlotRight"
          :y1="chartHeight - chartPlotBottom"
          :y2="chartHeight - chartPlotBottom"
        />
        <line
          v-if="currentMarkerX !== null"
          class="trend-chart__today"
          :x1="currentMarkerX"
          :x2="currentMarkerX"
          :y1="chartPlotTop"
          :y2="chartHeight - chartPlotBottom"
        />
        <polyline
          class="trend-chart__line trend-chart__line--previous"
          :points="previousTrendPoints"
        />
        <polyline
          class="trend-chart__line trend-chart__line--current"
          :points="currentTrendPoints"
        />

        <g v-for="label in chartLabels" :key="label.key">
          <line
            class="trend-chart__tick"
            :x1="label.x"
            :x2="label.x"
            :y1="chartHeight - chartPlotBottom"
            :y2="chartHeight - chartPlotBottom + 5"
          />
          <text class="trend-chart__label" :x="label.x" :y="chartHeight - 18">
            {{ label.label }}
          </text>
        </g>
        <!-- ТОЧКИ на пересечении с today -->
        <g v-if="currentMarkerX !== null && todayValues">
          <!-- Точка на текущей линии -->
          <circle
            class="trend-chart__dot trend-chart__dot--current"
            :cx="currentMarkerX"
            :cy="getChartY(todayValues.currentValue)"
            r="5"
          />
          <!-- Значение текущей линии -->
          <text
            v-if="currentHint"
            class="trend-chart__value trend-chart__value--current"
            :x="currentHint.x"
            :y="currentHint.y"
            :text-anchor="currentHint.anchor"
          >
            {{ currentHint.text }}
          </text>

          <!-- Точка на предыдущей линии -->
          <circle
            v-if="todayValues.previousValue !== undefined"
            class="trend-chart__dot trend-chart__dot--previous"
            :cx="currentMarkerX"
            :cy="getChartY(todayValues.previousValue)"
            r="5"
          />
          <!-- Значение предыдущей линии -->
          <text
            v-if="previousHint"
            class="trend-chart__value trend-chart__value--previous"
            :x="previousHint.x"
            :y="previousHint.y"
            :text-anchor="previousHint.anchor"
          >
            {{ previousHint.text }}
          </text>
        </g>
      </svg>
    </div>

    <p class="trend-description">{{ trendDescription }}</p>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useFinanceStore } from '@/stores/finance'
import type { ExpensePeriod, OperationTypeFilter } from '@/types'
import type { ChartArea } from '@/utils/chart'
import { placePointHints } from '@/utils/chart'
import { getMonthKey, parseMonthKey, shiftMonthKey } from '@/utils/date'
import { formatMoney, formatMonthTitle, formatPercent } from '@/utils/formatters'

type TrendPoint = {
  label: string
  value: number
}

const props = withDefaults(
  defineProps<{
    period?: ExpensePeriod
    selectedMonthKey: string
    type?: OperationTypeFilter
  }>(),
  {
    period: 'month',
    type: 'expense',
  },
)

const store = useFinanceStore()
const chartWidth = 720
const chartHeight = 260
const chartPlotLeft = 28
const chartPlotRight = 18
const chartPlotTop = 18
const chartPlotBottom = 48
// Размер шрифта подсказок в пользовательских единицах SVG (1.2rem от 16px).
const hintFontSize = 19.2
const plotArea: ChartArea = {
  left: chartPlotLeft,
  right: chartWidth - chartPlotRight,
  top: chartPlotTop,
  bottom: chartHeight - chartPlotBottom,
}
const monthLabels = [
  'Янв',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Июн',
  'Июл',
  'Авг',
  'Сен',
  'Окт',
  'Ноя',
  'Дек',
]

const isIncome = computed(() => props.type === 'income')
const flowLabel = computed(() => (isIncome.value ? 'Доходы' : 'Расходы'))
const trendAriaLabel = computed(() => (isIncome.value ? 'Тенденция доходов' : 'Тенденция расходов'))
const previousMonthKey = computed(() => shiftMonthKey(props.selectedMonthKey, -1))
const selectedYear = computed(() => parseMonthKey(props.selectedMonthKey).year)
const currentYear = computed(() => parseMonthKey(store.currentMonthKey).year)
const selectedMonthTitle = computed(() => formatMonthTitle(props.selectedMonthKey))
const trendData = computed(() =>
  props.period === 'year'
    ? buildYearTrend(selectedYear.value)
    : buildMonthTrend(props.selectedMonthKey, previousMonthKey.value),
)
const trendSubtitle = computed(() =>
  props.period === 'month' ? 'Текущий месяц к предыдущему' : 'Текущий год к предыдущему',
)
const trendTitle = computed(() =>
  props.period === 'month' ? `${flowLabel.value} по дням` : `${flowLabel.value} по месяцам`,
)
const trendCurrentLabel = computed(() =>
  props.period === 'month' ? selectedMonthTitle.value : String(selectedYear.value),
)
const trendPreviousLabel = computed(() =>
  props.period === 'month'
    ? formatMonthTitle(previousMonthKey.value)
    : String(selectedYear.value - 1),
)
// Ось X размечена по дням (месяцам) выбранного периода, поэтому обе линии строятся
// на одной шкале: иначе 31-дневный прошлый месяц сдвигает свою точку «сегодня».
const chartPointCount = computed(() => trendData.value.current.length)
const chartPreviousTrendData = computed(() =>
  trendData.value.previous.slice(0, chartPointCount.value),
)
const trendMaxValue = computed(() =>
  Math.max(
    ...trendData.value.current.map((point) => point.value),
    ...chartPreviousTrendData.value.map((point) => point.value),
    1,
  ),
)
const currentTrendDataLength = computed(() =>
  getCurrentTrendDataLength(trendData.value.current.length),
)
const visibleCurrentTrendData = computed(() =>
  trendData.value.current.slice(0, currentTrendDataLength.value),
)
const currentTrendPoints = computed(() =>
  getTrendPoints(visibleCurrentTrendData.value, chartPointCount.value),
)
const previousTrendPoints = computed(() =>
  getTrendPoints(chartPreviousTrendData.value, chartPointCount.value),
)
const trendComparison = computed(() => {
  const index = currentTrendDataLength.value - 1
  const currentValue = index >= 0 ? trendData.value.current[index]?.value || 0 : 0
  const previousValue = index >= 0 ? trendData.value.previous[index]?.value || 0 : 0

  return {
    currentValue,
    difference: currentValue - previousValue,
    previousValue,
  }
})
const trendDescription = computed(() => {
  const { currentValue, difference, previousValue } = trendComparison.value
  const periodPointLabel = props.period === 'year' ? 'к этому месяцу' : 'к этому дню'
  const action = isIncome.value ? 'Вы получили' : 'Вы потратили'

  if (currentTrendDataLength.value === 0) {
    return 'За выбранный период пока нет данных для сравнения.'
  }

  if (previousValue === 0) {
    if (currentValue === 0) {
      return `${action} ${periodPointLabel} столько же, сколько в прошлом периоде.`
    }

    return `${action} ${periodPointLabel} на ${formatMoney(currentValue, store.currencySymbol)} больше, чем в прошлом периоде.`
  }

  const percentDifference = Math.abs((difference / previousValue) * 100)

  if (difference > 0) {
    return `${action} ${periodPointLabel} на ${formatPercent(percentDifference)} больше, чем в прошлом периоде.`
  }

  if (difference < 0) {
    return `${action} ${periodPointLabel} на ${formatPercent(percentDifference)} меньше, чем в прошлом периоде.`
  }

  return `${action} ${periodPointLabel} столько же, сколько в прошлом периоде.`
})
const chartLabels = computed(() =>
  trendData.value.current
    .filter((_, index) => index % 2 === 0)
    .map((point, index) => ({
      key: `${point.label}:${index}`,
      label: point.label,
      x: getChartX(index * 2, chartPointCount.value),
    })),
)
const todayValues = computed(() => {
  const today = new Date()
  let index: number | null = null

  // Определяем индекс сегодняшнего дня
  if (props.period === 'year') {
    if (today.getFullYear() === selectedYear.value) {
      index = today.getMonth()
    }
  } else {
    if (getMonthKey(today) === props.selectedMonthKey) {
      index = today.getDate() - 1
    }
  }

  // Если сегодняшний день не входит в диапазон
  if (index === null || index >= trendData.value.current.length) {
    return null
  }

  const currentData = trendData.value.current
  const previousData = trendData.value.previous

  return {
    currentValue: currentData[index]?.value || 0,
    previousValue: previousData[index]?.value || 0,
  }
})
const currentMarkerX = computed(() => {
  const today = new Date()

  if (props.period === 'year') {
    return today.getFullYear() === selectedYear.value ? getChartX(today.getMonth(), 12) : null
  }

  if (getMonthKey(today) !== props.selectedMonthKey) {
    return null
  }

  return getChartX(today.getDate() - 1, chartPointCount.value)
})
const pointHints = computed(() => {
  if (currentMarkerX.value === null || !todayValues.value) {
    return null
  }

  const hints = [
    {
      text: formatMoney(todayValues.value.currentValue, store.currencySymbol),
      pointY: getChartY(todayValues.value.currentValue),
    },
  ]
  const previousValue = todayValues.value.previousValue

  if (previousValue !== undefined) {
    hints.push({
      text: formatMoney(previousValue, store.currencySymbol),
      pointY: getChartY(previousValue),
    })
  }

  return placePointHints({
    hints,
    pointX: currentMarkerX.value,
    fontSize: hintFontSize,
    area: plotArea,
  })
})
const currentHint = computed(() => pointHints.value?.[0] ?? null)
const previousHint = computed(() => pointHints.value?.[1] ?? null)

function buildMonthTrend(currentMonth: string, previousMonth: string) {
  return {
    current: getDailyFlowTrend(currentMonth),
    previous: getDailyFlowTrend(previousMonth),
  }
}

function buildYearTrend(year: number) {
  return {
    current: getMonthlyFlowTrend(year),
    previous: getMonthlyFlowTrend(year - 1),
  }
}

function getDailyFlowTrend(month: string) {
  const amounts = isIncome.value
    ? store.getDailyIncomeTotals(month)
    : store.getDailyExpenseTotals(month)

  return createCumulativeTrend(amounts, (index) => String(index + 1))
}

function getMonthlyFlowTrend(year: number) {
  const amounts = isIncome.value
    ? store.getMonthlyIncomeTotals(year)
    : store.getMonthlyExpenseTotals(year)

  return createCumulativeTrend(amounts, (index) => monthLabels[index] || String(index + 1))
}

function createCumulativeTrend(amounts: readonly number[], getLabel: (index: number) => string) {
  let total = 0

  return amounts.map((amount, index): TrendPoint => {
    total += amount

    return {
      label: getLabel(index),
      value: total,
    }
  })
}

function getCurrentTrendDataLength(totalLength: number) {
  const today = new Date()

  if (props.period === 'year') {
    if (selectedYear.value > currentYear.value) {
      return 0
    }

    return selectedYear.value === currentYear.value ? today.getMonth() + 1 : totalLength
  }

  if (props.selectedMonthKey > store.currentMonthKey) {
    return 0
  }

  return props.selectedMonthKey === store.currentMonthKey ? today.getDate() : totalLength
}

function getTrendPoints(points: TrendPoint[], totalLength: number) {
  return points
    .map((point, index) => `${getChartX(index, totalLength)},${getChartY(point.value)}`)
    .join(' ')
}

function getChartX(index: number, count: number) {
  const plotWidth = chartWidth - chartPlotLeft - chartPlotRight

  if (count <= 1) {
    return chartPlotLeft
  }

  return chartPlotLeft + (plotWidth * index) / (count - 1)
}

function getChartY(value: number) {
  const plotHeight = chartHeight - chartPlotTop - chartPlotBottom
  return chartPlotTop + plotHeight - (value / trendMaxValue.value) * plotHeight
}
</script>
<style>
/* Точки на пересечении с today */
.trend-chart__dot {
  stroke-width: 2;
  stroke: var(--color-bg, #ffffff);
}

.trend-chart__dot--current {
  fill: var(--chart-series, var(--expense));
}

.trend-chart__dot--previous {
  fill: var(--color-secondary, #94a3b8);
}

/* Значения рядом с точками */
.trend-chart__value {
  font-size: 1.2rem;
  font-weight: 600;
  pointer-events: none;
  white-space: nowrap;
}

.trend-chart__value--current {
  fill: var(--chart-series, var(--expense));
}

.trend-chart__value--previous {
  fill: var(--color-secondary, #94a3b8);
}
</style>
