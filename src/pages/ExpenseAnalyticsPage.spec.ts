import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import ExpenseAnalyticsPage from '@/pages/ExpenseAnalyticsPage.vue'
import { useFinanceStore } from '@/stores/finance'
import type { FinanceData } from '@/storage/financeDb'
import { getMonthKey } from '@/utils/date'
import { formatMoney } from '@/utils/formatters'
import { createAccount, createCategory, createOperation, createSubcategory } from '@/test/fixtures'

async function mountPage(
  data: FinanceData = {},
  url = '/expense-analytics?month=2026-10&expensePeriod=month',
) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useFinanceStore()
  store.loadData({
    Account: [createAccount()],
    Category: [],
    Operation: [],
    Subcategory: [],
    Target: [],
    ...data,
  })

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'dashboard', component: { template: '<div />' } },
      { path: '/expense-analytics', name: 'expense-analytics', component: { template: '<div />' } },
      {
        path: '/category-analytics',
        name: 'category-analytics',
        component: { template: '<div />' },
      },
    ],
  })
  await router.push(url)
  await router.isReady()

  const wrapper = mount(ExpenseAnalyticsPage, {
    global: {
      plugins: [pinia, router],
    },
  })

  return { wrapper, store, router }
}

describe('ExpenseAnalyticsPage', () => {
  it('shows income analytics on the income tab without mixing in expenses', async () => {
    const salary = createCategory({ id: 'cat-salary', name: 'Зарплата', type: 0, icon: '💼' })
    const gifts = createCategory({ id: 'cat-gifts', name: 'Подарки', type: 0, icon: '🎈' })
    const bonus = createSubcategory({ id: 'sub-bonus', name: 'Премия', categoryID: 'cat-salary' })
    const food = createCategory({ id: 'cat-food', name: 'Продукты', type: 1 })
    const { wrapper, router } = await mountPage(
      {
        Category: [salary, gifts, food],
        Subcategory: [bonus],
        Operation: [
          createOperation({
            id: 'salary',
            categoryID: 'cat-salary',
            sum: 600,
            type: 0,
            date: '2026-10-02T12:00:00.000Z',
          }),
          createOperation({
            id: 'bonus',
            categoryID: 'cat-salary',
            subcategoryID: 'sub-bonus',
            sum: 400,
            type: 0,
            date: '2026-10-03T12:00:00.000Z',
          }),
          createOperation({
            id: 'gift',
            categoryID: 'cat-gifts',
            sum: 500,
            type: 0,
            date: '2026-10-04T12:00:00.000Z',
          }),
          createOperation({
            id: 'food',
            categoryID: 'cat-food',
            sum: 300,
            type: 1,
            date: '2026-10-05T12:00:00.000Z',
          }),
        ],
      },
      '/expense-analytics?month=2026-10&expensePeriod=month&analyticsType=income',
    )

    expect(wrapper.findAll('.analytics-tabs__item--active').map((item) => item.text())).toEqual([
      'Доходы',
    ])
    expect(wrapper.find('.analytics-hero').text()).toContain('Доход за месяц')
    expect(wrapper.find('.analytics-hero__main strong').text()).toBe(formatMoney(1500, '₽'))
    expect(wrapper.find('.analytics-hero__main > span').text()).toContain('3 операции')
    expect(wrapper.find('.analytics-panel h2').text()).toBe('Доходы по категориям')
    expect(wrapper.find('.analytics-panel').text()).not.toContain('Продукты')
    expect(wrapper.find('.chart-card h2').text()).toBe('Доходы по дням')

    const groups = wrapper.findAll('.expense-breakdown__group')
    expect(groups.map((group) => group.find('.breakdown-title strong').text())).toEqual([
      'Зарплата',
      'Подарки',
    ])
    expect(groups[0]?.text()).toContain(formatMoney(1000, '₽'))
    expect(groups[1]?.text()).toContain(formatMoney(500, '₽'))

    await wrapper.find('button[aria-label="Показать Зарплата"]').trigger('click')
    const subcategories = wrapper.find('.expense-subcategories')
    expect(subcategories.text()).toContain('Премия')
    expect(subcategories.text()).toContain(formatMoney(400, '₽'))
    expect(subcategories.text()).not.toContain('Без подкатегории')

    const yearButton = wrapper
      .findAll('.segmented__button')
      .find((button) => button.text() === 'Год')
    await yearButton?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query.expensePeriod).toBe('year')
    expect(router.currentRoute.value.query.analyticsType).toBe('income')
    expect(wrapper.find('.monthly-histogram h2').text()).toBe('Доходы за год')
    expect(wrapper.find('.analytics-hero__main strong').text()).toBe(formatMoney(1500, '₽'))
  })

  it('switches between expenses and income from the analytics tabs and keeps income for categories', async () => {
    const { wrapper, router } = await mountPage({
      Operation: [
        createOperation({
          id: 'income',
          categoryID: 'cat-salary',
          sum: 1000,
          type: 0,
          date: '2026-10-02T12:00:00.000Z',
        }),
        createOperation({
          id: 'expense',
          categoryID: 'cat-food',
          sum: 300,
          type: 1,
          date: '2026-10-03T12:00:00.000Z',
        }),
      ],
    })

    const tab = (label: string) =>
      wrapper.findAll('.analytics-tabs button').find((button) => button.text() === label)

    await tab('Доходы')?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query.analyticsType).toBe('income')
    expect(wrapper.find('.analytics-hero .eyebrow').text()).toBe('Доход за месяц')
    expect(wrapper.find('.analytics-hero__main strong').text()).toBe(formatMoney(1000, '₽'))

    await tab('По категориям')?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('category-analytics')
    expect(router.currentRoute.value.query.analyticsType).toBe('income')
    expect(router.currentRoute.value.query.month).toBe('2026-10')

    await router.push('/expense-analytics?month=2026-10&expensePeriod=month&analyticsType=income')
    await flushPromises()
    await tab('Расходы')?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query.analyticsType).toBeUndefined()
    expect(wrapper.find('.analytics-hero .eyebrow').text()).toBe('Расход за месяц')
    expect(wrapper.find('.analytics-hero__main strong').text()).toBe(formatMoney(300, '₽'))
  })

  it('sorts categories by expense amount and uses the category name instead of a placeholder', async () => {
    const gifts = createCategory({ id: 'cat-gifts', name: 'Подарки', type: 1 })
    const food = createCategory({ id: 'cat-food', name: 'Продукты', type: 1 })
    const dairy = createSubcategory({ id: 'sub-dairy', name: 'Молочные', categoryID: 'cat-food' })
    const { wrapper } = await mountPage({
      Category: [food, gifts],
      Subcategory: [dairy],
      Operation: [
        createOperation({
          id: 'op-gift',
          categoryID: 'cat-gifts',
          sum: 500,
          date: '2026-10-02T12:00:00.000Z',
        }),
        createOperation({
          id: 'op-food',
          categoryID: 'cat-food',
          sum: 200,
          date: '2026-10-03T12:00:00.000Z',
        }),
        createOperation({
          id: 'op-dairy',
          categoryID: 'cat-food',
          subcategoryID: 'sub-dairy',
          sum: 100,
          date: '2026-10-04T12:00:00.000Z',
        }),
      ],
    })

    const groups = wrapper.findAll('.expense-breakdown__group')
    expect(groups[0]?.text()).toContain('Подарки')

    await wrapper.find('button[aria-label="Показать Продукты"]').trigger('click')

    const subcategories = wrapper.find('.expense-subcategories')
    expect(subcategories.text()).toContain('Молочные')
    expect(subcategories.text()).toContain('Продукты')
    expect(subcategories.text()).not.toContain('Без подкатегории')
  })

  it('switches to the analytics of the month clicked in the yearly histogram', async () => {
    const currentMonthKey = getMonthKey(new Date())
    const currentMonthIndex = Number(currentMonthKey.slice(5, 7)) - 1
    const { wrapper, router } = await mountPage(
      {
        Operation: [
          createOperation({
            id: 'op-current-month',
            categoryID: 'cat-food',
            sum: 300,
            date: new Date().toISOString(),
          }),
        ],
      },
      `/expense-analytics?month=${currentMonthKey}&expensePeriod=year`,
    )

    const columns = wrapper.findAll('.histogram-chart__month')
    expect(columns).toHaveLength(12)

    await columns[currentMonthIndex]?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('expense-analytics')
    expect(router.currentRoute.value.query.month).toBe(currentMonthKey)
    expect(router.currentRoute.value.query.expensePeriod).toBe('month')
  })

  it('shows every operation of the subcategory for the selected month', async () => {
    const food = createCategory({ id: 'cat-food', name: 'Продукты' })
    const dairy = createSubcategory({ id: 'sub-dairy', name: 'Молочные', categoryID: 'cat-food' })
    const { wrapper } = await mountPage({
      Category: [food],
      Subcategory: [dairy],
      Operation: [
        createOperation({
          id: 'oct-first',
          categoryID: 'cat-food',
          subcategoryID: 'sub-dairy',
          sum: 1000,
          date: '2026-10-04T12:00:00.000Z',
        }),
        createOperation({
          id: 'oct-second',
          categoryID: 'cat-food',
          subcategoryID: 'sub-dairy',
          sum: 500,
          date: '2026-10-05T12:00:00.000Z',
        }),
        createOperation({
          id: 'sep-other-month',
          categoryID: 'cat-food',
          subcategoryID: 'sub-dairy',
          sum: 700,
          date: '2026-09-05T12:00:00.000Z',
        }),
      ],
    })

    await wrapper.find('button[aria-label="Показать Продукты"]').trigger('click')
    await wrapper.find('button[aria-label="Показать операции: Молочные"]').trigger('click')

    const operations = wrapper.findAll('.expense-subcategories__operations li')
    expect(operations).toHaveLength(2)

    const text = wrapper.find('.expense-subcategories__operations').text()
    expect(text).toContain(formatMoney(1000, '₽'))
    expect(text).toContain(formatMoney(500, '₽'))
    expect(text).not.toContain(formatMoney(700, '₽'))

    await wrapper.find('button[aria-label="Скрыть операции: Молочные"]').trigger('click')
    expect(wrapper.find('.expense-subcategories__operations').exists()).toBe(false)
  })

  it('shows every operation of the subcategory for the selected year', async () => {
    const food = createCategory({ id: 'cat-food', name: 'Продукты' })
    const dairy = createSubcategory({ id: 'sub-dairy', name: 'Молочные', categoryID: 'cat-food' })
    const { wrapper } = await mountPage(
      {
        Category: [food],
        Subcategory: [dairy],
        Operation: [
          createOperation({
            id: 'feb',
            categoryID: 'cat-food',
            subcategoryID: 'sub-dairy',
            sum: 400,
            date: '2026-02-04T12:00:00.000Z',
          }),
          createOperation({
            id: 'sep',
            categoryID: 'cat-food',
            subcategoryID: 'sub-dairy',
            sum: 700,
            date: '2026-09-05T12:00:00.000Z',
          }),
          createOperation({
            id: 'previous-year',
            categoryID: 'cat-food',
            subcategoryID: 'sub-dairy',
            sum: 900,
            date: '2025-11-05T12:00:00.000Z',
          }),
        ],
      },
      '/expense-analytics?month=2026-10&expensePeriod=year',
    )

    await wrapper.find('button[aria-label="Показать Продукты"]').trigger('click')
    await wrapper.find('button[aria-label="Показать операции: Молочные"]').trigger('click')

    const operations = wrapper.findAll('.expense-subcategories__operations li')
    expect(operations).toHaveLength(2)

    const text = wrapper.find('.expense-subcategories__operations').text()
    expect(text).toContain(formatMoney(400, '₽'))
    expect(text).toContain(formatMoney(700, '₽'))
    expect(text).not.toContain(formatMoney(900, '₽'))
  })
})
