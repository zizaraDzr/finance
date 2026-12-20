import { describe, expect, it } from 'vitest'
import {
  buildOperationsIndex,
  getDailyExpenseTotals,
  getDailyIncomeTotals,
  getMonthlyExpenseTotals,
  getMonthlyIncomeTotals,
} from '@/domain/operations/operationIndex'
import { createOperation } from '@/test/fixtures'

function octoberDate(day: number) {
  return new Date(2026, 9, day, 12).toISOString()
}

describe('buildOperationsIndex', () => {
  it('keeps income and expense slices separately in journal order', () => {
    const incomeFirst = createOperation({
      id: 'income-first',
      type: 0,
      sum: 600,
      date: octoberDate(5),
    })
    const expense = createOperation({ id: 'expense', type: 1, sum: 300, date: octoberDate(6) })
    const incomeSecond = createOperation({
      id: 'income-second',
      type: 0,
      sum: 400,
      date: octoberDate(7),
    })
    const novemberIncome = createOperation({
      id: 'income-november',
      type: 0,
      sum: 500,
      date: new Date(2026, 10, 8, 12).toISOString(),
    })
    const index = buildOperationsIndex([
      incomeFirst,
      expense,
      incomeSecond,
      novemberIncome,
      createOperation({ id: 'inactive-income', type: 0, isActive: false }),
      createOperation({ id: 'deleted-income', type: 0, isDeleted: true }),
      createOperation({ id: 'broken-income', type: 0, date: 'not-a-date' }),
    ])

    expect(index.incomeOperationsByMonth.get('2026-10')).toEqual([incomeFirst, incomeSecond])
    expect(index.incomeOperationsByMonth.get('2026-11')).toEqual([novemberIncome])
    expect(index.expenseOperationsByMonth.get('2026-10')).toEqual([expense])
    expect(index.incomeOperationsByYear.get(2026)).toEqual([
      incomeFirst,
      incomeSecond,
      novemberIncome,
    ])
    expect(index.expenseOperationsByYear.get(2026)).toEqual([expense])
  })

  it('builds daily and monthly income totals without mixing in expenses', () => {
    const index = buildOperationsIndex([
      createOperation({ type: 0, sum: 600, date: octoberDate(5) }),
      createOperation({ type: 0, sum: 400, date: octoberDate(5) }),
      createOperation({ type: 0, sum: 500, date: new Date(2026, 10, 8, 12).toISOString() }),
      createOperation({ type: 1, sum: 9000, date: octoberDate(6) }),
    ])

    const dailyIncome = getDailyIncomeTotals(index, '2026-10')
    const monthlyIncome = getMonthlyIncomeTotals(index, 2026)
    expect(dailyIncome).toHaveLength(31)
    expect(dailyIncome[4]).toBe(1000)
    expect(dailyIncome[5]).toBe(0)
    expect(dailyIncome.reduce((sum, amount) => sum + amount, 0)).toBe(1000)
    expect(monthlyIncome).toHaveLength(12)
    expect(monthlyIncome[9]).toBe(1000)
    expect(monthlyIncome[10]).toBe(500)
    expect(getDailyExpenseTotals(index, '2026-10')[5]).toBe(9000)
    expect(getMonthlyExpenseTotals(index, 2026)[9]).toBe(9000)
  })
})
