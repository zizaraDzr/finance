import { computed, ref } from 'vue'
import type { Ref } from 'vue'
import { defineStore } from 'pinia'
import {
  buildOperationsIndex,
  createEmptyMonthSummary,
  getDailyExpenseTotals as selectDailyExpenseTotals,
  getDailyIncomeTotals as selectDailyIncomeTotals,
  getMonthlyExpenseTotals as selectMonthlyExpenseTotals,
  getMonthlyIncomeTotals as selectMonthlyIncomeTotals,
} from '@/domain/operations/operationIndex'
import type { Account, Category, Operation, Subcategory, Target } from '@/types'
import {
  readFinanceSnapshot,
  writeFinanceSnapshot,
  type FinanceData,
  type FinanceSnapshot,
} from '@/storage/financeDb'
import { getMonthKey, shiftMonthKey } from '@/utils/date'
import { generateGuid } from '@/utils/formatters'

export type { Account, Category, Operation, Subcategory, Target }
export type { MonthlySummary } from '@/domain/operations/operationIndex'

export type NewOperation = Omit<Operation, 'id' | 'isDeleted'>
export type NewCategory = Omit<Category, 'id' | 'isDeleted'>
export type NewSubcategory = Omit<Subcategory, 'id' | 'isDeleted'>

type SoftDeletable = {
  id: string
  isDeleted: boolean
}

export const useFinanceStore = defineStore('finance', () => {
  const accounts = ref<Account[]>([])
  const categories = ref<Category[]>([])
  const operations = ref<Operation[]>([])
  const subcategories = ref<Subcategory[]>([])
  const targets = ref<Target[]>([])
  const lastUpdatedAt = ref(new Date(0).toISOString())

  function loadData(data: FinanceData) {
    accounts.value = data.Account || []
    categories.value = data.Category || []
    operations.value = data.Operation || []
    subcategories.value = data.Subcategory || []
    targets.value = data.Target || []
  }

  function exportData(): FinanceData {
    const data: FinanceData = {
      Account: accounts.value,
      Category: categories.value,
      Operation: operations.value,
      Subcategory: subcategories.value,
      Target: targets.value,
    }

    return JSON.parse(JSON.stringify(data)) as FinanceData
  }

  function exportSnapshot(): FinanceSnapshot {
    return {
      data: exportData(),
      updatedAt: lastUpdatedAt.value,
    }
  }

  async function saveToIndexedDB(updatedAt = new Date().toISOString()) {
    lastUpdatedAt.value = updatedAt
    await writeFinanceSnapshot(exportSnapshot())
  }

  async function saveSnapshotToIndexedDB(snapshot: FinanceSnapshot) {
    loadData(snapshot.data)
    lastUpdatedAt.value = snapshot.updatedAt
    await writeFinanceSnapshot(snapshot)
  }

  async function loadFromIndexedDB() {
    const indexedSnapshot = await readFinanceSnapshot()

    if (indexedSnapshot) {
      loadData(indexedSnapshot.data)
      lastUpdatedAt.value = indexedSnapshot.updatedAt
      await writeFinanceSnapshot(indexedSnapshot)
      return true
    }

    const stored = localStorage.getItem('financeData')

    if (!stored) {
      return false
    }

    const data = JSON.parse(stored) as FinanceData
    loadData(data)
    await saveToIndexedDB()
    return true
  }

  const operationsIndex = computed(() => buildOperationsIndex(operations.value))
  const categoryById = computed(
    () => new Map(categories.value.map((category) => [category.id, category])),
  )
  const subcategoryById = computed(
    () => new Map(subcategories.value.map((subcategory) => [subcategory.id, subcategory])),
  )

  const activeOperations = computed(() => operationsIndex.value.activeOperations)

  const incomes = computed(() => activeOperations.value.filter((operation) => operation.type === 0))

  const expenses = computed(() =>
    activeOperations.value.filter((operation) => operation.type === 1),
  )

  const validExpenseOperations = computed(() => operationsIndex.value.validExpenseOperations)

  const validIncomeOperations = computed(() => operationsIndex.value.validIncomeOperations)

  const totalIncome = computed(() =>
    incomes.value.reduce((sum, operation) => sum + operation.sum, 0),
  )

  const totalExpense = computed(() =>
    expenses.value.reduce((sum, operation) => sum + operation.sum, 0),
  )

  const balance = computed(() => totalIncome.value - totalExpense.value)

  const monthlyData = computed(() => operationsIndex.value.monthlyData)

  const currentMonthKey = computed(() => getMonthKey(new Date()))

  const previousMonthKey = computed(() => shiftMonthKey(currentMonthKey.value, -1))

  function getMonthlySummary(month: string) {
    return operationsIndex.value.monthlySummaries.get(month) ?? createEmptyMonthSummary(month)
  }

  const currentMonthSummary = computed(() => getMonthlySummary(currentMonthKey.value))

  const previousMonthSummary = computed(() => getMonthlySummary(previousMonthKey.value))

  const currencySymbol = computed(() => accounts.value[0]?.currencySymbol || '₽')

  async function commit(mutation: () => void, rollback: () => void) {
    mutation()

    try {
      await saveToIndexedDB()
    } catch (error) {
      rollback()
      throw error
    }
  }

  function collectionActions<T extends SoftDeletable>(items: Ref<T[]>) {
    async function add(entity: T) {
      await commit(
        () => {
          items.value.push(entity)
        },
        () => {
          items.value = items.value.filter((item) => item.id !== entity.id)
        },
      )

      return entity
    }

    async function update(id: string, data: Partial<T>) {
      const index = items.value.findIndex((item) => item.id === id)
      const current = items.value[index]

      if (!current) {
        return
      }

      await commit(
        () => {
          items.value[index] = { ...current, ...data }
        },
        () => {
          items.value[index] = current
        },
      )
    }

    async function remove(id: string) {
      const item = items.value.find((entry) => entry.id === id)

      if (!item) {
        return
      }

      const previousDeleted = item.isDeleted

      await commit(
        () => {
          item.isDeleted = true
        },
        () => {
          item.isDeleted = previousDeleted
        },
      )
    }

    async function restore(id: string) {
      const item = items.value.find((entry) => entry.id === id)

      if (!item) {
        return
      }

      const previousDeleted = item.isDeleted

      await commit(
        () => {
          item.isDeleted = false
        },
        () => {
          item.isDeleted = previousDeleted
        },
      )
    }

    return { add, update, remove, restore }
  }

  const operationActions = collectionActions(operations)
  const categoryActions = collectionActions(categories)
  const subcategoryActions = collectionActions(subcategories)

  function addOperation(operation: NewOperation) {
    return operationActions.add({ ...operation, id: generateGuid(), isDeleted: false })
  }

  function addCategory(category: NewCategory) {
    return categoryActions.add({ ...category, id: generateGuid(), isDeleted: false })
  }

  function addSubcategory(subcategory: NewSubcategory) {
    return subcategoryActions.add({ ...subcategory, id: generateGuid(), isDeleted: false })
  }

  async function deleteCategory(id: string) {
    const category = categories.value.find((item) => item.id === id)

    if (!category) {
      return
    }

    const previousCategoryDeleted = category.isDeleted
    const categorySubcategories = subcategories.value
      .filter((item) => item.categoryID === id)
      .map((item) => ({ item, isDeleted: item.isDeleted }))

    await commit(
      () => {
        category.isDeleted = true
        categorySubcategories.forEach(({ item }) => {
          item.isDeleted = true
        })
      },
      () => {
        category.isDeleted = previousCategoryDeleted
        categorySubcategories.forEach(({ item, isDeleted }) => {
          item.isDeleted = isDeleted
        })
      },
    )
  }

  function getCategory(id: string | null) {
    if (!id) {
      return null
    }

    return categoryById.value.get(id)
  }

  function getSubcategory(id: string | null) {
    if (!id) {
      return null
    }

    return subcategoryById.value.get(id)
  }

  function getCategoryName(id: string | null) {
    const category = getCategory(id)
    return category?.name || 'Без категории'
  }

  // Operations with valid dates, newest first — for journals and recent lists.
  function getActiveOperationsInMonth(monthKey: string) {
    return operationsIndex.value.operationsByMonth.get(monthKey) ?? []
  }

  function getActiveOperationsInYear(year: number) {
    return operationsIndex.value.operationsByYear.get(year) ?? []
  }

  // Expenses keep journal order: breakdown ties are ordered by first appearance.
  function getExpenseOperationsInMonth(monthKey: string) {
    return operationsIndex.value.expenseOperationsByMonth.get(monthKey) ?? []
  }

  function getExpenseOperationsInYear(year: number) {
    return operationsIndex.value.expenseOperationsByYear.get(year) ?? []
  }

  function getIncomeOperationsInMonth(monthKey: string) {
    return operationsIndex.value.incomeOperationsByMonth.get(monthKey) ?? []
  }

  function getIncomeOperationsInYear(year: number) {
    return operationsIndex.value.incomeOperationsByYear.get(year) ?? []
  }

  function getDailyExpenseTotals(monthKey: string) {
    return selectDailyExpenseTotals(operationsIndex.value, monthKey)
  }

  function getMonthlyExpenseTotals(year: number) {
    return selectMonthlyExpenseTotals(operationsIndex.value, year)
  }

  function getDailyIncomeTotals(monthKey: string) {
    return selectDailyIncomeTotals(operationsIndex.value, monthKey)
  }

  function getMonthlyIncomeTotals(year: number) {
    return selectMonthlyIncomeTotals(operationsIndex.value, year)
  }

  return {
    accounts,
    categories,
    operations,
    subcategories,
    targets,
    lastUpdatedAt,
    activeOperations,
    validExpenseOperations,
    validIncomeOperations,
    incomes,
    expenses,
    totalIncome,
    totalExpense,
    balance,
    monthlyData,
    currentMonthKey,
    previousMonthKey,
    currentMonthSummary,
    previousMonthSummary,
    currencySymbol,
    getMonthlySummary,
    getActiveOperationsInMonth,
    getActiveOperationsInYear,
    getExpenseOperationsInMonth,
    getExpenseOperationsInYear,
    getIncomeOperationsInMonth,
    getIncomeOperationsInYear,
    getDailyExpenseTotals,
    getMonthlyExpenseTotals,
    getDailyIncomeTotals,
    getMonthlyIncomeTotals,
    exportSnapshot,
    loadData,
    saveToIndexedDB,
    saveSnapshotToIndexedDB,
    loadFromIndexedDB,
    addOperation,
    updateOperation: operationActions.update,
    deleteOperation: operationActions.remove,
    restoreOperation: operationActions.restore,
    addCategory,
    updateCategory: categoryActions.update,
    deleteCategory,
    addSubcategory,
    updateSubcategory: subcategoryActions.update,
    deleteSubcategory: subcategoryActions.remove,
    getCategory,
    getSubcategory,
    getCategoryName,
  }
})
