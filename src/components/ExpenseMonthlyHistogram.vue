<template>
  <article class="card chart-card monthly-histogram" :class="{ 'chart-card--income': isIncome }">
    <header class="card__head">
      <div>
        <p class="eyebrow">По месяцам</p>
        <h2>{{ flowTitle }}</h2>
        <span>Среднее {{ formatMoney(averageAmount, store.currencySymbol) }}</span>
      </div>
      <strong :class="isIncome ? 'amount--income' : 'amount--expense'">
        {{ formatMoney(maxAmount, store.currencySymbol) }}
      </strong>
    </header>

    <p v-if="totalAmount === 0" class="empty-state">{{ emptyText }}</p>

    <div v-else class="histogram-chart">
      <svg
        :viewBox="`0 0 ${chartWidth} ${chartHeight}`"
        role="group"
        :aria-label="histogramAriaLabel"
      >
        <line
          class="histogram-chart__baseline"
          :x1="chartPlotLeft"
          :x2="chartWidth - chartPlotRight"
          :y1="chartHeight - chartPlotBottom"
          :y2="chartHeight - chartPlotBottom"
        />
        <line
          class="histogram-chart__average"
          :x1="chartPlotLeft"
          :x2="chartWidth - chartPlotRight"
          :y1="averageY"
          :y2="averageY"
        />
        <text
          class="histogram-chart__average-label"
          :x="averageLabel.placement.x"
          :y="averageLabel.placement.y"
          :text-anchor="averageLabel.placement.anchor"
        >
          {{ averageLabel.text }}
        </text>

        <g
          v-for="month in chartMonths"
          :key="month.key"
          class="histogram-chart__month"
          :class="{ 'histogram-chart__month--disabled': !isMonthSelectable(month.key) }"
          role="button"
          :tabindex="isMonthSelectable(month.key) ? 0 : -1"
          :aria-label="getMonthAriaLabel(month)"
          :aria-disabled="isMonthSelectable(month.key) ? undefined : 'true'"
          @click="selectMonth(month.key)"
          @keydown.enter.prevent="selectMonth(month.key)"
          @keydown.space.prevent="selectMonth(month.key)"
        >
          <!-- Прозрачная область на всю колонку: клик/тап по пустому месту и подписи тоже открывает месяц -->
          <rect
            class="histogram-chart__hit-area"
            :x="getMonthSlotX(month.index)"
            :y="chartPlotTop"
            :width="monthSlotWidth"
            :height="chartHeight - chartPlotTop"
          />
          <rect
            class="histogram-chart__bar"
            :class="{ 'histogram-chart__bar--max': month.index === maxAmountIndex }"
            :x="getBarX(month.index)"
            :y="getBarY(month.amount)"
            :width="barWidth"
            :height="getBarHeight(month.amount)"
            rx="7"
          />
          <text
            class="histogram-chart__label"
            :x="getBarCenterX(month.index)"
            :y="chartHeight - 22"
          >
            {{ month.label }}
          </text>
          <text
            class="histogram-chart__sum-label"
            :x="month.sumPlacement.x"
            :y="month.sumPlacement.y"
            :text-anchor="month.sumPlacement.anchor"
          >
            {{ month.sumText }}
          </text>
          <text
            v-if="month.amount > 0"
            class="histogram-chart__sum-compact"
            :x="month.compactPlacement.x"
            :y="month.compactPlacement.y"
            text-anchor="middle"
          >
            {{ month.compactText }}
          </text>
        </g>
      </svg>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useFinanceStore } from '@/stores/finance'
import type { OperationTypeFilter } from '@/types'
import { parseMonthKey } from '@/utils/date'
import type { ChartArea, ChartHintPlacement } from '@/utils/chart'
import { estimateHintWidth, fitHintInArea } from '@/utils/chart'
import { formatMoney, formatMonthTitle } from '@/utils/formatters'

type MonthlyAmount = {
  amount: number
  index: number
  key: string
  label: string
}

type ChartMonth = MonthlyAmount & {
  sumText: string
  sumPlacement: ChartHintPlacement
  compactText: string
  compactPlacement: ChartHintPlacement
}

const props = withDefaults(
  defineProps<{
    selectedYear: number
    type?: OperationTypeFilter
  }>(),
  {
    type: 'expense',
  },
)

const emit = defineEmits<{
  selectMonth: [monthKey: string]
}>()

const store = useFinanceStore()
const chartWidth = 720
const chartHeight = 280
const chartPlotLeft = 28
const chartPlotRight = 28
const chartPlotTop = 34
const chartPlotBottom = 42
// Размеры шрифтов подсказок в пользовательских единицах SVG (0.9rem и 0.6rem от 16px).
const hintFontSize = 14.4
const sumLabelFontSize = 9.6
const compactLabelFontSize = 16.8
const compactLabelGap = 18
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
const barGapRatio = 0.38

const isIncome = computed(() => props.type === 'income')
const flowTitle = computed(() => (isIncome.value ? 'Доходы за год' : 'Расходы за год'))
const histogramAriaLabel = computed(() =>
  isIncome.value ? 'Доходы по месяцам' : 'Расходы по месяцам',
)
const emptyText = computed(() =>
  isIncome.value ? 'За этот год доходов пока нет.' : 'За этот год расходов пока нет.',
)
const currentYear = computed(() => parseMonthKey(store.currentMonthKey).year)
const currentMonthNumber = computed(() => parseMonthKey(store.currentMonthKey).month)
const monthlyAmounts = computed<MonthlyAmount[]>(() => {
  const amounts = isIncome.value
    ? store.getMonthlyIncomeTotals(props.selectedYear)
    : store.getMonthlyExpenseTotals(props.selectedYear)

  return amounts.map((amount, index) => ({
    amount,
    index,
    key: `${props.selectedYear}-${String(index + 1).padStart(2, '0')}`,
    label: monthLabels[index] || String(index + 1),
  }))
})
const totalAmount = computed(() =>
  monthlyAmounts.value.reduce((sum, month) => sum + month.amount, 0),
)
const maxAmount = computed(() => Math.max(...monthlyAmounts.value.map((month) => month.amount), 0))
const maxAmountIndex = computed(() =>
  monthlyAmounts.value.findIndex((month) => month.amount === maxAmount.value),
)
const averageMonthCount = computed(() => {
  if (props.selectedYear > currentYear.value) {
    return 0
  }

  return props.selectedYear === currentYear.value ? currentMonthNumber.value : 12
})
const averageAmount = computed(() =>
  averageMonthCount.value > 0 ? totalAmount.value / averageMonthCount.value : 0,
)
const chartMaxValue = computed(() => Math.max(maxAmount.value, averageAmount.value, 1))
const plotWidth = computed(() => chartWidth - chartPlotLeft - chartPlotRight)
const plotHeight = computed(() => chartHeight - chartPlotTop - chartPlotBottom)
const monthSlotWidth = computed(() => plotWidth.value / monthlyAmounts.value.length)
const barWidth = computed(() => monthSlotWidth.value * (1 - barGapRatio))
const averageY = computed(() => getBarY(averageAmount.value))
const plotArea = computed<ChartArea>(() => ({
  left: chartPlotLeft,
  right: chartWidth - chartPlotRight,
  top: chartPlotTop,
  bottom: chartHeight - chartPlotBottom,
}))
// Суммы месяцев живут в полосе под осью, а не внутри области столбцов.
const labelArea = computed<ChartArea>(() => ({
  left: chartPlotLeft,
  right: chartWidth - chartPlotRight,
  top: chartHeight - chartPlotBottom,
  bottom: chartHeight,
}))
const chartMonths = computed<ChartMonth[]>(() =>
  monthlyAmounts.value.map((month) => {
    const sumText = formatMoney(month.amount, store.currencySymbol)
    const compactText = formatCompactMoney(month.amount)
    const compactHalfWidth = estimateHintWidth(compactText, compactLabelFontSize) / 2

    return {
      ...month,
      sumText,
      sumPlacement: fitHintInArea({
        text: sumText,
        x: getBarCenterX(month.index),
        y: chartHeight - 6,
        anchor: 'middle',
        fontSize: sumLabelFontSize,
        area: labelArea.value,
      }),
      compactText,
      compactPlacement: {
        anchor: 'middle',
        x: clamp(
          getBarCenterX(month.index),
          chartPlotLeft + compactHalfWidth,
          chartWidth - chartPlotRight - compactHalfWidth,
        ),
        y: Math.max(
          compactLabelFontSize,
          getBarY(month.amount) - 8 - (month.index % 2) * compactLabelGap,
        ),
      },
    }
  }),
)
const averageLabel = computed(() => {
  const text = `Среднее ${formatMoney(averageAmount.value, store.currencySymbol)}`

  return {
    text,
    placement: fitHintInArea({
      text,
      x: chartWidth - chartPlotRight,
      y: averageY.value - 8,
      anchor: 'end',
      fontSize: hintFontSize,
      area: plotArea.value,
    }),
  }
})

function getBarX(index: number) {
  return chartPlotLeft + monthSlotWidth.value * index + (monthSlotWidth.value - barWidth.value) / 2
}

function getBarCenterX(index: number) {
  return getBarX(index) + barWidth.value / 2
}

function getMonthSlotX(index: number) {
  return chartPlotLeft + monthSlotWidth.value * index
}

function isMonthSelectable(monthKey: string) {
  return monthKey <= store.currentMonthKey
}

function getMonthAriaLabel(month: MonthlyAmount) {
  const flowName = isIncome.value ? 'доходы' : 'расходы'
  return `${formatMonthTitle(month.key)}, ${flowName}: ${formatMoney(month.amount, store.currencySymbol)}`
}

function selectMonth(monthKey: string) {
  if (!isMonthSelectable(monthKey)) {
    return
  }

  emit('selectMonth', monthKey)
}

function getBarY(amount: number) {
  return chartPlotTop + plotHeight.value - (amount / chartMaxValue.value) * plotHeight.value
}

function getBarHeight(amount: number) {
  return Math.max(chartHeight - chartPlotBottom - getBarY(amount), amount > 0 ? 4 : 0)
}

// The phone chart has room for four or five characters per column, so it shows
// rounded thousands and millions instead of the full currency string.
function formatCompactMoney(value: number) {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000
    return `${millions >= 10 ? Math.round(millions) : millions.toFixed(1).replace('.', ',')}м`
  }

  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}к`
  }

  return String(Math.round(value))
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}
</script>
