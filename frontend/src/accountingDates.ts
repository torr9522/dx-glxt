import type { BillingCycle } from './accountingPeriods'

export type AccountingDateField = 'purchase_date' | 'expires_on'

const cycleMonthCounts: Partial<Record<BillingCycle, number>> = {
  '月付': 1,
  '季付': 3,
  '半年付': 6,
  '年付': 12,
}

export function billingCycleMonths(value: string): number | null {
  return cycleMonthCounts[value as BillingCycle] ?? null
}

function leapYear(year: number) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

export function daysInMonth(year: number, month: number) {
  if (month === 2) return leapYear(year) ? 29 : 28
  return [4, 6, 9, 11].includes(month) ? 30 : 31
}

export function validBusinessDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  return year >= 1000 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month)
}

export function shiftCalendarMonths(value: string, months: number) {
  if (!validBusinessDate(value) || !Number.isInteger(months)) return ''
  const [year, month, day] = value.split('-').map(Number)
  const targetIndex = year * 12 + month - 1 + months
  const targetYear = Math.floor(targetIndex / 12)
  const targetMonth = targetIndex - targetYear * 12 + 1
  const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth))
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`
}
