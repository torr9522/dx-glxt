export const fixedCnyRates = {
  CNY: 1,
  USD: 6.7,
  HKD: 0.8494,
  JPY: 0.0417,
  EUR: 7.2472,
  GBP: 8.6803,
  SGD: 5.1505,
} as const

export type SupportedCurrency = keyof typeof fixedCnyRates

export const supportedCurrencies = Object.keys(fixedCnyRates) as SupportedCurrency[]

export function estimateCny(amount: string, currency: string) {
  if (!amount || !(currency in fixedCnyRates)) return ''
  const numericAmount = Number(amount)
  if (!Number.isFinite(numericAmount) || numericAmount < 0) return ''
  const rate = fixedCnyRates[currency as SupportedCurrency]
  return (Math.round((numericAmount * rate + Number.EPSILON) * 100) / 100).toFixed(2)
}
