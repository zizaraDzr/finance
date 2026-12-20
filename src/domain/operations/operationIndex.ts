import type { Operation } from '@/types'
import { createMonthKey, getDaysInMonth } from '@/utils/date'

export type MonthlySummary = {
  month: string
  income: number
  expense: number
  balance: number
  count: number
}

type IndexedOperation = {
  operation: Operation
  timestamp: number
  year: number
  monthIndex: number
  monthKey: string
  day: number
}

type FlowTotalsIndex = {
  daily: Map<string, number[]>
  monthly: Map<number, number[]>
}

export type OperationsIndex = {
  activeOperations: Operation[]
  validExpenseOperations: Operation[]
  validIncomeOperations: Operation[]
  operationsByMonth: Map<string, Operation[]>
  operationsByYear: Map<number, Operation[]>
  expenseOperationsByMonth: Map<string, Operation[]>
  expenseOperationsByYear: Map<number, Operation[]>
  incomeOperationsByMonth: Map<string, Operation[]>
  incomeOperationsByYear: Map<number, Operation[]>
  monthlySummaries: Map<string, MonthlySummary>
  monthlyData: MonthlySummary[]
  dailyExpenseTotals: Map<string, number[]>
  monthlyExpenseTotals: Map<number, number[]>
  dailyIncomeTotals: Map<string, number[]>
  monthlyIncomeTotals: Map<number, number[]>
}

function isActiveOperation(operation: Operation) {
  return !operation.isDeleted && operation.isActive !== false
}

export function createEmptyMonthSummary(month: string): MonthlySummary {
  return { month, income: 0, expense: 0, balance: 0, count: 0 }
}

function createZeroArray(length: number) {
  return Array.from({ length }, () => 0)
}

function addToFlowTotals(operation: Operation, entry: IndexedOperation, totals: FlowTotalsIndex) {
  const days = getDaysInMonth(entry.year, entry.monthIndex + 1)
  let daily = totals.daily.get(entry.monthKey)

  if (!daily) {
    daily = createZeroArray(days)
    totals.daily.set(entry.monthKey, daily)
  }

  let monthly = totals.monthly.get(entry.year)

  if (!monthly) {
    monthly = createZeroArray(12)
    totals.monthly.set(entry.year, monthly)
  }

  daily[entry.day - 1] = (daily[entry.day - 1] ?? 0) + operation.sum
  monthly[entry.monthIndex] = (monthly[entry.monthIndex] ?? 0) + operation.sum
}

function sortGroupsByDateDesc<T>(groups: Map<T, IndexedOperation[]>) {
  const sorted = new Map<T, Operation[]>()

  for (const [key, entries] of groups) {
    entries.sort((first, second) => second.timestamp - first.timestamp)
    sorted.set(
      key,
      entries.map((entry) => entry.operation),
    )
  }

  return sorted
}

function appendToGroup<K, T>(groups: Map<K, T[]>, key: K, item: T) {
  const group = groups.get(key)

  if (group) {
    group.push(item)
  } else {
    groups.set(key, [item])
  }
}

/**
 * Single pass over operations: parses every date once and returns every indexed
 * view the UI needs. All derived data is refreshed together when operations
 * change, so pages never rescan and re-parse the whole journal per selector.
 */
export function buildOperationsIndex(operations: readonly Operation[]): OperationsIndex {
  const activeOperations: Operation[] = []
  const validExpenseOperations: Operation[] = []
  const validIncomeOperations: Operation[] = []
  const monthlySummaries = new Map<string, MonthlySummary>()
  const dailyExpenseTotals = new Map<string, number[]>()
  const monthlyExpenseTotals = new Map<number, number[]>()
  const dailyIncomeTotals = new Map<string, number[]>()
  const monthlyIncomeTotals = new Map<number, number[]>()
  const expenseTotalsIndex: FlowTotalsIndex = {
    daily: dailyExpenseTotals,
    monthly: monthlyExpenseTotals,
  }
  const incomeTotalsIndex: FlowTotalsIndex = {
    daily: dailyIncomeTotals,
    monthly: monthlyIncomeTotals,
  }
  const entriesByMonth = new Map<string, IndexedOperation[]>()
  const entriesByYear = new Map<number, IndexedOperation[]>()
  const expenseOperationsByMonth = new Map<string, Operation[]>()
  const expenseOperationsByYear = new Map<number, Operation[]>()
  const incomeOperationsByMonth = new Map<string, Operation[]>()
  const incomeOperationsByYear = new Map<number, Operation[]>()

  for (const operation of operations) {
    if (!isActiveOperation(operation)) {
      continue
    }

    activeOperations.push(operation)
    const date = new Date(operation.date)

    if (Number.isNaN(date.getTime())) {
      continue
    }

    const year = date.getFullYear()
    const monthIndex = date.getMonth()
    const monthKey = createMonthKey(year, monthIndex + 1)
    const entry: IndexedOperation = {
      operation,
      timestamp: date.getTime(),
      year,
      monthIndex,
      monthKey,
      day: date.getDate(),
    }

    appendToGroup(entriesByMonth, monthKey, entry)
    appendToGroup(entriesByYear, year, entry)

    const summary = monthlySummaries.get(monthKey) ?? createEmptyMonthSummary(monthKey)

    if (operation.type === 0) {
      summary.income += operation.sum
      validIncomeOperations.push(operation)
      appendToGroup(incomeOperationsByMonth, monthKey, operation)
      appendToGroup(incomeOperationsByYear, year, operation)
      addToFlowTotals(operation, entry, incomeTotalsIndex)
    } else if (operation.type === 1) {
      summary.expense += operation.sum
      validExpenseOperations.push(operation)
      appendToGroup(expenseOperationsByMonth, monthKey, operation)
      appendToGroup(expenseOperationsByYear, year, operation)
      addToFlowTotals(operation, entry, expenseTotalsIndex)
    }

    summary.balance = summary.income - summary.expense
    summary.count += 1
    monthlySummaries.set(monthKey, summary)
  }

  const operationsByMonth = sortGroupsByDateDesc(entriesByMonth)
  const operationsByYear = sortGroupsByDateDesc(entriesByYear)

  return {
    activeOperations,
    validExpenseOperations,
    validIncomeOperations,
    operationsByMonth,
    operationsByYear,
    expenseOperationsByMonth,
    expenseOperationsByYear,
    incomeOperationsByMonth,
    incomeOperationsByYear,
    monthlySummaries,
    monthlyData: Array.from(monthlySummaries.values()).sort((first, second) =>
      first.month.localeCompare(second.month),
    ),
    dailyExpenseTotals,
    monthlyExpenseTotals,
    dailyIncomeTotals,
    monthlyIncomeTotals,
  }
}

function getMonthlyTotals(totalsByYear: Map<number, number[]>, year: number) {
  return totalsByYear.get(year) ?? createZeroArray(12)
}

function getDailyTotals(totalsByMonth: Map<string, number[]>, monthKey: string) {
  const totals = totalsByMonth.get(monthKey)

  if (totals) {
    return totals
  }

  const [year = 0, month = 1] = monthKey.split('-').map(Number)
  return createZeroArray(getDaysInMonth(year, month))
}

export function getMonthlyExpenseTotals(index: OperationsIndex, year: number) {
  return getMonthlyTotals(index.monthlyExpenseTotals, year)
}

export function getDailyExpenseTotals(index: OperationsIndex, monthKey: string) {
  return getDailyTotals(index.dailyExpenseTotals, monthKey)
}

export function getMonthlyIncomeTotals(index: OperationsIndex, year: number) {
  return getMonthlyTotals(index.monthlyIncomeTotals, year)
}

export function getDailyIncomeTotals(index: OperationsIndex, monthKey: string) {
  return getDailyTotals(index.dailyIncomeTotals, monthKey)
}
