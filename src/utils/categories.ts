import type { Category, CategoryOption, CategoryPickerGroup, Operation, Subcategory } from '@/types'

type CategoryUsageStats = {
  categories: Map<string, number>
  subcategories: Map<string, number>
}

const recentOperationsLimit = 50

export function buildCategoryPickerGroups(
  categories: Category[],
  subcategories: Subcategory[],
  operationType: number,
  operations: Operation[] = [],
) {
  const usageStats = getRecentCategoryUsageStats(operations, operationType)
  const subcategoriesByCategory = new Map<string, Subcategory[]>()
  const categoryPositionById = new Map<string, number>()

  for (const category of categories) {
    categoryPositionById.set(category.id, category.position || 0)
  }

  for (const subcategory of subcategories) {
    if (!subcategory.isActive || subcategory.isDeleted) {
      continue
    }

    const group = subcategoriesByCategory.get(subcategory.categoryID)

    if (group) {
      group.push(subcategory)
    } else {
      subcategoriesByCategory.set(subcategory.categoryID, [subcategory])
    }
  }

  return categories
    .filter(category => category.type === operationType && category.isActive && !category.isDeleted)
    .map<CategoryPickerGroup>(category => {
      const name = category.name.trim() || 'Без названия'
      const option: CategoryOption = {
        value: `category:${category.id}`,
        label: name,
        name,
        categoryID: category.id,
        subcategoryID: null,
      }
      const childOptions = (subcategoriesByCategory.get(category.id) ?? [])
        .sort(
          (first, second) =>
            getSubcategoryUsage(usageStats, second.id) - getSubcategoryUsage(usageStats, first.id) ||
            first.position - second.position,
        )
        .map<CategoryOption>(subcategory => ({
          value: `subcategory:${category.id}:${subcategory.id}`,
          label: `${name} / ${subcategory.name.trim() || 'Без названия'}`,
          name: subcategory.name.trim() || 'Без названия',
          categoryID: category.id,
          subcategoryID: subcategory.id,
        }))

      return {
        id: category.id,
        name,
        option,
        subcategories: childOptions,
      }
    })
    .sort(
      (first, second) =>
        getCategoryUsage(usageStats, second.id) - getCategoryUsage(usageStats, first.id) ||
        (categoryPositionById.get(first.id) ?? 0) - (categoryPositionById.get(second.id) ?? 0),
    )
}

export function getCategoryValue(operation: Operation) {
  if (operation.subcategoryID) {
    return `subcategory:${operation.categoryID}:${operation.subcategoryID}`
  }

  return operation.categoryID ? `category:${operation.categoryID}` : ''
}

function getRecentCategoryUsageStats(operations: Operation[], operationType: number): CategoryUsageStats {
  const stats: CategoryUsageStats = {
    categories: new Map(),
    subcategories: new Map(),
  }

  operations
    .map(operation => ({ operation, timestamp: new Date(operation.date).getTime() }))
    .filter(entry => entry.operation.type === operationType && !Number.isNaN(entry.timestamp))
    .slice()
    .sort((first, second) => second.timestamp - first.timestamp)
    .slice(0, recentOperationsLimit)
    .forEach(({ operation }) => {
      if (operation.categoryID) {
        stats.categories.set(operation.categoryID, getCategoryUsage(stats, operation.categoryID) + 1)
      }

      if (operation.subcategoryID) {
        stats.subcategories.set(operation.subcategoryID, getSubcategoryUsage(stats, operation.subcategoryID) + 1)
      }
    })

  return stats
}

function getCategoryUsage(stats: CategoryUsageStats, id: string) {
  return stats.categories.get(id) || 0
}

function getSubcategoryUsage(stats: CategoryUsageStats, id: string) {
  return stats.subcategories.get(id) || 0
}

export function compareByPositionThenName(
  first: { position: number; name: string },
  second: { position: number; name: string },
) {
  return first.position - second.position || first.name.localeCompare(second.name)
}

export function getTopCategoryPosition(categories: Category[], type: number) {
  const positions = categories
    .filter(category => category.type === type)
    .map(category => category.position)

  return positions.length ? Math.min(...positions) - 1 : 0
}

export function getNextSubcategoryPosition(subcategories: Subcategory[], categoryId: string) {
  return (
    subcategories
      .filter(subcategory => subcategory.categoryID === categoryId)
      .reduce((max, subcategory) => Math.max(max, subcategory.position), -1) + 1
  )
}

export function countOperationsByCategory(operations: Operation[]) {
  const counts = new Map<string, number>()

  operations.forEach(operation => {
    if (!operation.isDeleted && operation.categoryID) {
      counts.set(operation.categoryID, (counts.get(operation.categoryID) ?? 0) + 1)
    }
  })

  return counts
}

export function groupSubcategoriesByCategory(subcategories: Subcategory[]) {
  const groups = new Map<string, Subcategory[]>()

  subcategories
    .filter(subcategory => !subcategory.isDeleted)
    .forEach(subcategory => {
      const group = groups.get(subcategory.categoryID) ?? []
      group.push(subcategory)
      groups.set(subcategory.categoryID, group)
    })

  groups.forEach(group => group.sort(compareByPositionThenName))

  return groups
}
