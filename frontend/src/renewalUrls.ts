export function safeRenewalUrl(value: string): string {
  const candidate = value.trim()
  if (!candidate) return ''
  try {
    const parsed = new URL(candidate)
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) return ''
    return parsed.href
  } catch {
    return ''
  }
}

export function renewalUrlLabel(value: string): string {
  const safe = safeRenewalUrl(value)
  if (!safe) return ''
  return new URL(safe).hostname.replace(/^www\./, '') || '打开续费网站'
}
