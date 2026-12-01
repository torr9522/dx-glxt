export const billingCycles = ['月付', '季付', '半年付', '年付', '一次性', '其他'] as const

export type BillingCycle = typeof billingCycles[number]

export function isBillingCycle(value: string): value is BillingCycle {
  return billingCycles.includes(value as BillingCycle)
}
