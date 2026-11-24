<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { Box, Database, GitFork, LocateFixed, Network, Route as RouteIcon, Search, X } from 'lucide-vue-next'
import { api } from '../api'
import { rememberSearchQuery, searchScrollKey } from '../navigationState'
import type { Endpoint, SearchContext, SearchResult } from '../types'
import ContextCard from './ContextCard.vue'
import GraphView from './GraphView.vue'

const route = useRoute()
const router = useRouter()
const draftQuery = ref('')
const submittedQuery = ref('')
const loading = ref(false)
const error = ref('')
const result = ref<SearchResult | null>(null)
const stats = ref<Record<string, number>>({})
const graphContext = ref<SearchContext | null>(null)
const graphSelected = ref<Endpoint | null>(null)
const graphView = ref<InstanceType<typeof GraphView> | null>(null)
const expandedContexts = ref(new Set<string>())
const suggestions = ['18080', '示例交换点 B', '示例出口 A', '示例用户甲', '自有面板 A']

const endpointMatchIds = computed(() => new Set(result.value?.matches.filter((item) => item.type === 'endpoint').map((item) => item.id) || []))
const directContextIds = computed(() => {
  const ids = new Set(endpointMatchIds.value)
  const personIds = new Set(result.value?.matches.filter((item) => item.type === 'person').map((item) => item.id) || [])
  const assignmentIds = new Set(result.value?.matches.filter((item) => item.type === 'assignment').map((item) => item.id) || [])
  for (const context of result.value?.contexts || []) {
    if (context.assignments.some((item) => item.direct && (personIds.has(item.person.id) || assignmentIds.has(item.id)))) ids.add(context.focus.id)
  }
  return ids
})
const endpointMatchCount = computed(() => endpointMatchIds.value.size)
const draftChanged = computed(() => draftQuery.value.trim() !== submittedQuery.value)
const directContexts = computed(() => result.value?.contexts.filter((item) => directContextIds.value.has(item.focus.id)) || [])
const relatedGroups = computed(() => {
  const related = result.value?.contexts.filter((item) => !directContextIds.value.has(item.focus.id)) || []
  return [
    { key: 'entry', label: '相关入口', items: related.filter((item) => item.focus.host?.role === 'entry') },
    { key: 'ix', label: '相关中转', items: related.filter((item) => item.focus.host?.role === 'ix') },
    { key: 'destination', label: '相关落地与出口', items: related.filter((item) => ['landing', 'exit'].includes(item.focus.host?.role || '')) },
    { key: 'other', label: '其他关联端口', items: related.filter((item) => !['entry', 'ix', 'landing', 'exit'].includes(item.focus.host?.role || '')) },
  ].filter((group) => group.items.length)
})

function endpointLabel(endpoint: Endpoint) { return `${endpoint.host?.name || endpoint.host_name || ''}${endpoint.port != null ? `:${endpoint.port}` : ''}` }
function endpointMeta(endpoint: Endpoint) { return [endpoint.host?.address, endpoint.protocol?.replace('_', '+').toUpperCase(), endpoint.purpose, endpoint.split_mode === 'ai' ? 'AI 分流' : endpoint.split_mode === 'full_proxy' ? '全流量分流' : ''].filter(Boolean).join(' · ') }

function restoreExpanded(query: string, contexts: SearchContext[]) {
  const stored = sessionStorage.getItem(`lineatlas:expanded:${query}`)
  const ids = stored ? JSON.parse(stored) as string[] : contexts.filter((item) => directContextIds.value.has(item.focus.id)).map((item) => item.focus.id)
  expandedContexts.value = new Set(ids)
}
function toggleContext(id: string) {
  const next = new Set(expandedContexts.value)
  if (next.has(id)) next.delete(id); else next.add(id)
  expandedContexts.value = next
  sessionStorage.setItem(`lineatlas:expanded:${submittedQuery.value}`, JSON.stringify([...next]))
}
async function fetchSearch(query: string) {
  if (!query) { result.value = null; error.value = ''; return }
  loading.value = true; error.value = ''
  try { const response = await api<SearchResult>(`/api/search?q=${encodeURIComponent(query)}`); result.value = response; restoreExpanded(query, response.contexts) }
  catch (reason) { error.value = reason instanceof Error ? reason.message : '查询失败' }
  finally { loading.value = false }
}
async function submitSearch(value = draftQuery.value) {
  const query = value.trim(); draftQuery.value = query
  if (!query) { result.value = null; submittedQuery.value = ''; rememberSearchQuery(''); if (route.query.q) await router.push({ name: 'search' }); return }
  if (route.query.q === query) await fetchSearch(query); else await router.push({ name: 'search', query: { q: query } })
}
function onDraftInput() { if (!draftQuery.value.trim()) result.value = null }
function saveScroll() { if (submittedQuery.value) sessionStorage.setItem(searchScrollKey(submittedQuery.value), String(window.scrollY)) }
function openGraph(context: SearchContext) { graphContext.value = context; graphSelected.value = context.focus }
function graphNeighbors(direction: 'upstream' | 'downstream') {
  if (!graphContext.value || !graphSelected.value) return []
  const id = graphSelected.value.id
  const ids = graphContext.value.graph.edges.filter((edge) => direction === 'upstream' ? edge.downstream_endpoint_id === id : edge.upstream_endpoint_id === id).map((edge) => direction === 'upstream' ? edge.upstream_endpoint_id : edge.downstream_endpoint_id)
  return graphContext.value.graph.nodes.filter((node) => ids.includes(node.id))
}
function selectGraphNode(item: Endpoint) { graphSelected.value = item; graphView.value?.centerNode(item.id) }
async function refocusGraph() { if (!graphSelected.value) return; graphContext.value = await api<SearchContext>(`/api/contexts/${encodeURIComponent(graphSelected.value.id)}`); graphSelected.value = graphContext.value.focus; await nextTick(); graphView.value?.fitAll() }
async function openAsset() { if (!graphSelected.value?.host?.id) return; graphContext.value = null; await router.push({ name: 'manage', query: { kind: 'hosts', focus: graphSelected.value.host.id } }) }

watch(() => route.query.q, async (raw) => {
  if (route.name !== 'search') return
  const query = typeof raw === 'string' ? raw.trim() : ''
  draftQuery.value = query; submittedQuery.value = query; rememberSearchQuery(query); await fetchSearch(query)
}, { immediate: true })
onMounted(async () => { stats.value = await api<Record<string, number>>('/api/stats'); window.addEventListener('scroll', saveScroll, { passive: true }) })
onActivated(() => requestAnimationFrame(() => window.scrollTo({ top: Number(sessionStorage.getItem(searchScrollKey(submittedQuery.value)) || 0) })))
onBeforeRouteLeave(saveScroll)
onBeforeUnmount(() => window.removeEventListener('scroll', saveScroll))
</script>

<template>
  <section class="search-view">
    <header class="view-header"><div><p class="kicker">RELATIONSHIP SEARCH</p><h1>搜索一次，看清整条线路</h1><p>输入端口、IP、服务器、IX、面板、线路或使用者。</p></div><span class="private-pill"><span></span> 私人数据库</span></header>
    <form class="search-panel" @submit.prevent="submitSearch()"><Search :size="21" /><input v-model="draftQuery" type="search" autocomplete="off" placeholder="例如 18080、示例交换点 B、示例出口 A、示例用户甲" aria-label="关系搜索" @input="onDraftInput" /><button class="button primary" type="submit" :disabled="loading">{{ loading ? '查询中…' : '查询关系' }}</button></form>
    <div v-if="draftChanged && draftQuery.trim()" class="query-pending">输入已更改，按 Enter 或点击“查询关系”更新结果。</div>
    <div class="suggestion-row"><span>快速查询</span><button v-for="item in suggestions" :key="item" type="button" @click="submitSearch(item)">{{ item }}</button></div>
    <div class="stats-grid"><article><span class="stat-icon green"><Box :size="17" /></span><div><strong>{{ stats.hosts ?? '—' }}</strong><span>服务器资产</span></div></article><article><span class="stat-icon blue"><Network :size="17" /></span><div><strong>{{ stats.endpoints ?? '—' }}</strong><span>独立端口</span></div></article><article><span class="stat-icon amber"><GitFork :size="17" /></span><div><strong>{{ stats.connections ?? '—' }}</strong><span>转发关系</span></div></article><article><span class="stat-icon mauve"><RouteIcon :size="17" /></span><div><strong>{{ stats.routes ?? '—' }}</strong><span>确认线路</span></div></article></div>
    <div v-if="error" class="notice error-notice">{{ error }}</div>
    <div v-if="!draftQuery.trim()" class="search-idle"><Search :size="24" /><strong>输入关键词开始查询</strong><span>旧结果已清空。</span></div>
    <div v-else-if="result && !draftChanged" class="result-area">
      <div class="result-heading"><div><h2>“{{ result.query }}” 的查询结果</h2><p>命中 {{ result.matches.length }} 条记录，定位 {{ result.contexts.length }} 个独立端口<span v-if="endpointMatchCount">，其中 {{ endpointMatchCount }} 个端口直接匹配</span>。</p></div><span v-if="result.truncated" class="limit-badge">结果超过 {{ result.max_contexts }} 个端口，已明确限制</span></div>
      <div v-if="result.matches.length" class="match-strip"><span v-for="match in result.matches.slice(0, 16)" :key="`${match.type}-${match.id}`"><b>{{ match.type === 'endpoint' ? '端口' : match.type === 'panel' ? '面板' : match.type === 'route' ? '线路' : match.type === 'person' ? '使用者' : match.type === 'assignment' ? '分配备注' : '关系' }}</b>{{ match.label }}<small v-if="match.detail">{{ match.detail }}</small></span></div>
      <div v-if="result.contexts.length" class="result-groups">
        <section v-if="directContexts.length" class="context-group"><header><strong>直接命中</strong><span>{{ directContexts.length }}</span></header><div class="context-list"><ContextCard v-for="context in directContexts" :key="context.focus.id" :context="context" :direct="true" :expanded="expandedContexts.has(context.focus.id)" @toggle="toggleContext(context.focus.id)" @graph="openGraph(context)" /></div></section>
        <section v-for="group in relatedGroups" :key="group.key" class="context-group"><header><strong>{{ group.label }}</strong><span>{{ group.items.length }}</span></header><div class="context-list"><ContextCard v-for="context in group.items" :key="context.focus.id" :context="context" :direct="false" :expanded="expandedContexts.has(context.focus.id)" @toggle="toggleContext(context.focus.id)" @graph="openGraph(context)" /></div></section>
      </div>
      <div v-else class="empty-state"><span><Database :size="24" /></span><strong>没有找到关联端口</strong><p>检查关键词，或在数据管理中录入资产与关系。</p></div>
    </div>

    <div v-if="graphContext" class="drawer-backdrop" @click.self="graphContext = null"><aside class="graph-drawer">
      <header><div><p class="kicker">AUXILIARY GRAPH</p><h2>{{ endpointLabel(graphContext.focus) }}</h2><p>当前端口的关联子图，可选择节点继续追踪。</p></div><button class="icon-button" type="button" aria-label="关闭关系图" title="关闭" @click="graphContext = null"><X :size="19" /></button></header>
      <div class="graph-workspace"><GraphView ref="graphView" :nodes="graphContext.graph.nodes" :edges="graphContext.graph.edges" :focus-id="graphContext.focus.id" @select="graphSelected = $event" /><aside v-if="graphSelected" class="graph-inspector"><span class="node-role">{{ graphSelected.host?.role === 'ix' ? 'IX' : graphSelected.host?.role === 'entry' ? '前置' : graphSelected.host?.role === 'landing' ? '落地' : graphSelected.host?.role === 'exit' ? '出口' : '其他' }}</span><h3>{{ endpointLabel(graphSelected) }}</h3><p v-if="endpointMeta(graphSelected)">{{ endpointMeta(graphSelected) }}</p><dl><div v-if="graphSelected.host?.region"><dt>地区</dt><dd>{{ graphSelected.host.region }}</dd></div><div v-if="graphSelected.panel"><dt>面板</dt><dd>{{ graphSelected.panel.name }}</dd></div></dl><div class="neighbor-block"><strong>直接上游</strong><span v-if="!graphNeighbors('upstream').length">无</span><button v-for="item in graphNeighbors('upstream')" :key="item.id" type="button" @click="selectGraphNode(item)">{{ endpointLabel(item) }}</button></div><div class="neighbor-block"><strong>直接下游</strong><span v-if="!graphNeighbors('downstream').length">无</span><button v-for="item in graphNeighbors('downstream')" :key="item.id" type="button" @click="selectGraphNode(item)">{{ endpointLabel(item) }}</button></div><div class="inspector-actions"><button class="button primary" type="button" @click="refocusGraph"><LocateFixed :size="15" /> 以此为中心</button><button class="button secondary" type="button" @click="openAsset">查看资产</button></div></aside></div>
      <footer><span><i class="legend-dot entry"></i>前置</span><span><i class="legend-dot ix"></i>IX</span><span><i class="legend-dot landing"></i>落地</span><span><i class="legend-dot exit"></i>出口</span></footer>
    </aside></div>
  </section>
</template>
