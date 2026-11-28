import { ref } from 'vue'
import { api } from './api'
import type { IpIdentity } from './types'

const identities = ref<IpIdentity[]>([])
let pendingLoad: Promise<IpIdentity[]> | null = null
let loaded = false

export function replaceIpIdentities(values: IpIdentity[]) {
  identities.value = values
  loaded = true
}

export async function loadIpIdentities(force = false): Promise<IpIdentity[]> {
  if (!force && loaded) return identities.value
  if (!force && pendingLoad) return pendingLoad
  pendingLoad = api<IpIdentity[]>('/api/ip-identities')
    .then((values) => {
      replaceIpIdentities(values)
      return values
    })
    .finally(() => { pendingLoad = null })
  return pendingLoad
}

export function useIpIdentities() {
  function identityFor(address: string, normalizedIp?: string | null): IpIdentity | null {
    const key = normalizedIp || address.trim()
    if (!key) return null
    return identities.value.find((item) => item.ip_address === key) || null
  }
  return { identities, identityFor, loadIpIdentities }
}
