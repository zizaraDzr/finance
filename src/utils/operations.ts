import type {
  Operation,
  OperationCategoryGroup,
  OperationPeriodGroup,
  OperationSubcategoryGroup,
  OperationSummary,
  OperationsPeriod,
  Subcategory,
} from '@/types'
import { getOperationPeriodKey } from '@/utils/date'
import { formatOperationPeriodSubtitle, formatOperationPeriodTitle } from '@/utils/formatters'

export type OperationNames = {
  getCategoryName: (id: string | null) => string
  getSubcategory: (id: string | null) => Subcategory | null | undefined
}

export function sortOperationsByDateDesc(operations: Operation[]) {
  return operations
    .map(operation => ({ operation, timestamp: getOperationTimestamp(operation) }))
    .filter(entry => !Number.isNaN(entry.timestamp))
    .sort((first, second) => second.timestamp - first.timestamp)
    .map(entry => entry.operation)
}

export function buildOperationPeriodGroups(operations: Operation[], period: OperationsPeriod, names: OperationNames) {
  const groups = new Map<string, OperationPeriodGroup>()

  operations.forEach(operation => {
    const date = new Date(operation.date)
    const key = getOperationPeriodKey(date, period)
    const group = groups.get(key) || createOperationPeriodGroup(key, date, period)

    applyOperationToSummary(group, operation)
    group.operations.push(operation)
    groups.set(key, group)
  })

  return Array.from(groups.values())
    .map(group => ({
      ...group,
      categories: period === 'day' ? [] : buildCategoryBreakdown(group.operations, names),
    }))
    .sort((first, second) => second.key.localeCompare(first.key))
}

function createEmptySummary(): OperationSummary {
  return {
    income: 0,
    expense: 0,
    balance: 0,
    count: 0,
  }
}

function applyOperationToSummary(summary: OperationSummary, operation: Operation) {
  if (operation.type === 0) {
    summary.income += operation.sum
  } else if (operation.type === 1) {
    summary.expense += operation.sum
  }

  summary.balance = summary.income - summary.expense
  summary.count += 1
}

function createOperationPeriodGroup(key: string, date: Date, period: OperationsPeriod): OperationPeriodGroup {
  return {
    key,
    title: formatOperationPeriodTitle(date, period),
    subtitle: formatOperationPeriodSubtitle(date, period),
    operations: [],
    categories: [],
    ...createEmptySummary(),
  }
}

export function buildCategoryBreakdown(operations: Operation[], names: OperationNames) {
  const categoryMap = new Map<string, OperationCategoryGroup>()

  operations.forEach(operation => {
    const categoryKey = operation.categoryID || 'without-category'
    const subcategoryKey = operation.subcategoryID || `${categoryKey}:without-subcategory`
    let category = categoryMap.get(categoryKey)

    if (!category) {
      category = {
        key: categoryKey,
        name: names.getCategoryName(operation.categoryID),
        subcategories: [],
        ...createEmptySummary(),
      }
      categoryMap.set(categoryKey, category)
    }

    let subcategory = category.subcategories.find(item => item.key === subcategoryKey)

    if (!subcategory) {
      subcategory = createSubcategoryGroup(subcategoryKey, operation, names, category.name)
      category.subcategories.push(subcategory)
    }

    applyOperationToSummary(category, operation)
    applyOperationToSummary(subcategory, operation)
    subcategory.operations.push(operation)
  })

  return Array.from(categoryMap.values())
    .map(category => ({
      ...category,
      subcategories: category.subcategories.sort(
        (first, second) => getGroupAmount(second) - getGroupAmount(first),
      ),
    }))
    .sort((first, second) => getGroupAmount(second) - getGroupAmount(first))
}

function getGroupAmount(group: OperationSummary) {
  return group.income + group.expense
}

function createSubcategoryGroup(
  key: string,
  operation: Operation,
  names: OperationNames,
  categoryName: string,
): OperationSubcategoryGroup {
  return {
    key,
    name: operation.subcategoryID
      ? names.getSubcategory(operation.subcategoryID)?.name || categoryName
      : categoryName,
    operations: [],
    ...createEmptySummary(),
  }
}

function getOperationTimestamp(operation: Operation) {
  return new Date(operation.date).getTime()
}
