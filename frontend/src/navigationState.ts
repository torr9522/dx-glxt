import { ref } from 'vue'

const storedQuery = sessionStorage.getItem('lineatlas:last-search-query')
export const lastSearchQuery = ref(storedQuery ?? '18080')

export function rememberSearchQuery(query: string) {
  lastSearchQuery.value = query
  if (query) sessionStorage.setItem('lineatlas:last-search-query', query)
  else sessionStorage.removeItem('lineatlas:last-search-query')
}

export function searchScrollKey(query: string) {
  return `lineatlas:search-scroll:${query || 'empty'}`
}
