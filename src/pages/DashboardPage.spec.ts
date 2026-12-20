import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import DashboardPage from '@/pages/DashboardPage.vue'
import { useFinanceStore } from '@/stores/finance'
import type { FinanceData } from '@/storage/financeDb'
import { createAccount, createCategory, createOperation } from '@/test/fixtures'
import { formatMoney } from '@/utils/formatters'

afterEach(() => {
  vi.unstubAllGlobals()
})

async function mountPage(data: FinanceData = {}) {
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
      { path: '/categories', name: 'categories', component: { template: '<div />' } },
      { path: '/operations', name: 'operations', component: { template: '<div />' } },
      { path: '/expense-analytics', name: 'expense-analytics', component: { template: '<div />' } },
      {
        path: '/category-analytics',
        name: 'category-analytics',
        component: { template: '<div />' },
      },
    ],
  })
  await router.push('/?month=2026-10')
  await router.isReady()

  const wrapper = mount(DashboardPage, {
    global: {
      plugins: [pinia, router],
    },
  })

  return { wrapper, store, router }
}

async function openHeaderLink(
  wrapper: Awaited<ReturnType<typeof mountPage>>['wrapper'],
  label: string,
) {
  const button = wrapper.findAll('button').find((item) => item.text() === label)

  expect(button).toBeDefined()
  await button?.trigger('click')
  await flushPromises()
}

describe('DashboardPage', () => {
  it('renders recent operations of the selected month', async () => {
    const food = createCategory({ id: 'cat-food', name: 'Продукты', type: 1 })
    const operation = createOperation({
      id: 'op-food',
      categoryID: 'cat-food',
      sum: 300,
      date: '2026-10-02T12:00:00.000Z',
    })
    const { wrapper } = await mountPage({ Category: [food], Operation: [operation] })

    expect(wrapper.text()).toContain('Продукты')
    expect(wrapper.text()).toContain('Октябрь 2026')
  })

  it('puts expenses in the hero and the monthly balance among the month stats', async () => {
    const { wrapper } = await mountPage({
      Operation: [
        createOperation({
          id: 'op-income',
          categoryID: 'cat-salary',
          sum: 1000,
          type: 0,
          date: '2026-10-02T12:00:00.000Z',
        }),
        createOperation({
          id: 'op-expense',
          categoryID: 'cat-food',
          sum: 300,
          type: 1,
          date: '2026-10-03T12:00:00.000Z',
        }),
      ],
    })

    expect(wrapper.find('.hero__main .hero__label').text()).toBe('Расходы')
    expect(wrapper.find('.hero__main .hero__amount').text()).toBe(formatMoney(300, '₽'))

    const stats = wrapper.findAll('.hero__stats .hero-stat')
    expect(stats.map((stat) => stat.find('span').text())).toEqual([
      'Доходы',
      'Баланс месяца',
      'Норма сбережений',
    ])
    expect(stats[1]?.find('strong').text()).toBe(formatMoney(700, '₽'))
  })

  it('opens the categories page with the selected month', async () => {
    const { wrapper, router } = await mountPage()

    await openHeaderLink(wrapper, 'Категории')

    expect(router.currentRoute.value.name).toBe('categories')
    expect(router.currentRoute.value.query.month).toBe('2026-10')
  })

  it('opens the expense analytics page with the selected month', async () => {
    const { wrapper, router } = await mountPage()

    await openHeaderLink(wrapper, 'Аналитика')

    expect(router.currentRoute.value.name).toBe('expense-analytics')
    expect(router.currentRoute.value.query.month).toBe('2026-10')
    expect(router.currentRoute.value.query.expensePeriod).toBe('month')
  })

  it('shows a clear error when the server is unreachable', async () => {
    const { wrapper } = await mountPage()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    const button = wrapper.findAll('button').find((item) => item.text().includes('Обновить'))

    expect(button).toBeDefined()
    await button?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Нет связи с сервером')
  })
})
