<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { AlertCircle, FileText, ListFilter, LoaderCircle, Network, Plus, RotateCcw, Search, UserRound, Waypoints, X } from '@lucide/vue'
import { api, isCancelledRequest, remove } from '../api'
import { parseBusinessRoutes, parseBusinessRouteSearchResult } from '../contracts'
import type { BusinessRoute, BusinessRouteSearchResult } from '../types'
import BusinessRouteRecord from './BusinessRouteRecord.vue'
import ViewToggle from './ViewToggle.vue'

const BusinessRouteEditor = defineAsyncComponent(() => import('./BusinessRouteEditor.vue'))
const BusinessRouteGraph = defineAsyncComponent(() => import('./BusinessRouteGraph.vue'))
const BusinessRouteGraphCreator = defineAsyncComponent(() => import('./BusinessRouteGraphCreator.vue'))

const currentRoute = useRoute()
const router = useRouter()
const routes = ref<BusinessRoute[]>([])
const searchResult = ref<BusinessRouteSearchResult | null>(null)
const input = ref('')
const submitted = ref('')
const loadState = ref<'loading' | 'success' | 'error'>('loading')
const searching = ref(false)
const loadError = ref('')
const searchError = ref('')
const statusFilter = ref('all')
const viewMode = ref<'routes' | 'people'>('routes')
const viewOptions = [
  { value: 'routes', label: '按线路', icon: Waypoints },
  { value: 'people', label: '按使用者', icon: UserRound },
]
const editingId = ref<string | null>(null)
const editorDialog = ref<HTMLElement | null>(null)
const editorCloseButton = ref<HTMLButtonElement | null>(null)
const creationMode = ref<'choose' | 'form' | 'graph' | null>(null)
const graphRoute = ref<BusinessRoute | null>(null)
let editorTrigger: HTMLElement | null = null
let routesController: AbortController | null = null
let searchController: AbortController | null = null
let routePageActive = true

const expandedId = ref('')
const sourceRoutes = computed(() => submitted.value
  ? searchResult.value?.results.map((item) => item.route) || []
  : routes.value)
const editingRoute = computed(() => routes.value.find((item) => item.id === editingId.value)
  || (graphRoute.value?.id === editingId.value ? graphRoute.value : null))
const filteredRoutes = computed(() => {
  return sourceRoutes.value.filter((item) => statusFilter.value === 'all' || item.status === statusFilter.value)
})
const groups = computed(() => {
  const map = new Map<string, { id: string; name: string; routes: BusinessRoute[] }>()
  for (const route of filteredRoutes.value) {
    const people = route.people.length ? route.people : [{ id: 'unassigned', name: '未分配使用者', notes: '' }]
    for (const person of people) {
      if (!map.has(person.id)) map.set(person.id, { id: person.id, name: person.name, routes: [] })
      map.get(person.id)!.routes.push(route)
    }
  }
  return [...map.values()]
})

function hitsFor(routeId: string) { return searchResult.value?.results.find((item) => item.route.id === routeId)?.hits || [] }
function updateRoute(saved: BusinessRoute) {
  const index = routes.value.findIndex((item) => item.id === saved.id)
  if (index >= 0) routes.value[index] = saved
  else routes.value.push(saved)
  const searchIndex = searchResult.value?.results.findIndex((item) => item.route.id === saved.id) ?? -1
  if (searchResult.value && searchIndex >= 0) searchResult.value.results[searchIndex].route = saved
  if (graphRoute.value?.id === saved.id) graphRoute.value = saved
  creationMode.value = null
  if (index < 0) void openRoute(saved.id, true)
}

function openEditor(id: string) {
  editorTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  editingId.value = id
  void nextTick(() => editorCloseButton.value?.focus())
}

function closeEditor() {
  editingId.value = null
  const trigger = editorTrigger
  editorTrigger = null
  void nextTick(() => trigger?.focus())
}

function finishEditor(saved: BusinessRoute) {
  updateRoute(saved)
  closeEditor()
}

async function loadRoutes() {
  routesController?.abort()
  const controller = new AbortController()
  routesController = controller
  loadState.value = 'loading'
  loadError.value = ''
  try {
    routes.value = await api<BusinessRoute[]>('/api/business-routes', { signal: controller.signal, parse: parseBusinessRoutes })
    if (routesController === controller) loadState.value = 'success'
  } catch (caught) {
    if (isCancelledRequest(caught)) return
    if (routesController === controller) {
      loadError.value = caught instanceof Error ? caught.message : '线路加载失败'
      loadState.value = 'error'
    }
  }
}

async function search(query: string) {
  searchController?.abort()
  const controller = new AbortController()
  searchController = controller
  submitted.value = query.trim()
  input.value = submitted.value
  searchResult.value = null
  searchError.value = ''
  if (!submitted.value) { searching.value = false; return }
  searching.value = true
  try {
    const result = await api<BusinessRouteSearchResult>(`/api/business-routes/search/all?q=${encodeURIComponent(submitted.value)}`, { signal: controller.signal, parse: parseBusinessRouteSearchResult })
    if (searchController === controller) searchResult.value = result
  } catch (caught) {
    if (isCancelledRequest(caught)) return
    if (searchController === controller) searchError.value = caught instanceof Error ? caught.message : '搜索失败'
  } finally {
    if (searchController === controller) searching.value = false
  }
}

async function submitSearch() {
  const query = input.value.trim()
  await router.push({ name: 'routes', query: { ...currentRoute.query, q: query || undefined, route: undefined } })
}
async function clearSearch() { input.value = ''; await router.push({ name: 'routes', query: { ...currentRoute.query, q: undefined, route: undefined } }) }
async function setView(value: string) {
  const normalized = value === 'people' ? 'people' : 'routes'
  viewMode.value = normalized
  await router.replace({ query: { ...currentRoute.query, view: normalized === 'people' ? 'people' : undefined } })
}
async function openRoute(id: string, replace = false) {
  expandedId.value = replace ? id : expandedId.value === id ? '' : id
  if (expandedId.value) await nextTick(() => document.querySelector(`[data-route-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
}

async function deleteRoute(route: BusinessRoute) {
  if (!window.confirm(`确认删除业务线路“${route.name}”？\n\n只删除这条业务记录，不删除引用的全局资产。`)) return
  loadError.value = ''
  try {
    await remove(`/api/business-routes/${route.id}`)
    routes.value = routes.value.filter((item) => item.id !== route.id)
    if (searchResult.value) searchResult.value.results = searchResult.value.results.filter((item) => item.route.id !== route.id)
    if (expandedId.value === route.id) expandedId.value = ''
  } catch (caught) { loadError.value = caught instanceof Error ? caught.message : '删除失败' }
}

function saveScroll() {
  if (routePageActive) sessionStorage.setItem('dx-glxt:routes-scroll', String(window.scrollY))
}
function restoreScroll() {
  const target = Number(sessionStorage.getItem('dx-glxt:routes-scroll') || 0)
  let framesRemaining = 10
  const restore = () => {
    if (!routePageActive) return
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    if (target <= maxScroll || framesRemaining-- <= 0) {
      window.scrollTo(0, Math.min(target, maxScroll))
      return
    }
    requestAnimationFrame(restore)
  }
  requestAnimationFrame(restore)
}

watch(
  () => [currentRoute.name, currentRoute.query.q] as const,
  ([name, value]) => {
    if (name === 'routes') void search(typeof value === 'string' ? value : '')
  },
  { immediate: true },
)
watch(
  () => [currentRoute.name, currentRoute.query.view] as const,
  ([name, value]) => {
    if (name === 'routes') viewMode.value = value === 'people' ? 'people' : 'routes'
  },
  { immediate: true },
)
watch(() => currentRoute.fullPath, () => { expandedId.value = '' })
onMounted(async () => {
  if ('route' in currentRoute.query) await router.replace({ query: { ...currentRoute.query, route: undefined } })
  await loadRoutes()
  restoreScroll()
  window.addEventListener('scroll', saveScroll, { passive: true })
})
onUnmounted(() => {
  routesController?.abort()
  searchController?.abort()
  window.removeEventListener('scroll', saveScroll)
})
onBeforeRouteLeave(() => {
  saveScroll()
  routePageActive = false
})
onActivated(() => { routePageActive = true; expandedId.value = ''; restoreScroll() })
onDeactivated(() => { expandedId.value = ''; routePageActive = false })
</script>

<template>
  <section class="route-overview-page">
    <header class="view-header route-overview-header">
      <div><p class="kicker">DX-GLXT / BUSINESS ROUTES</p><h1>线路总览</h1><p>一行代表一条独立业务线路，路径相同也不会合并使用者和业务信息。</p></div>
      <button class="button primary" type="button" @click="creationMode = 'choose'"><Plus :size="16" />新建线路</button>
    </header>

    <form class="route-searchbar" role="search" @submit.prevent="submitSearch">
      <Search :size="18" /><input v-model="input" type="search" aria-label="搜索业务线路" placeholder="搜索线路、使用者、端口、IP、域名、别名或备注" /><button v-if="input" type="button" title="清空搜索" aria-label="清空搜索" @click="clearSearch"><X :size="16" /></button><button class="button primary" type="submit" :disabled="searching">{{ searching ? '搜索中…' : '搜索' }}</button>
    </form>

    <div class="route-controls">
      <ViewToggle :model-value="viewMode" label="线路视图" :options="viewOptions" @update:model-value="setView" />
      <div class="route-filter-controls"><label><ListFilter :size="14" /><select v-model="statusFilter"><option value="all">全部状态</option><option value="active">使用中</option><option value="standby">备用</option><option value="inactive">停用</option></select></label></div>
      <span class="route-count">{{ loadState === 'loading' ? '读取中' : loadState === 'error' && !routes.length ? '加载失败' : searching ? '搜索中' : `${filteredRoutes.length} 条线路` }}</span>
    </div>

    <p v-if="submitted" class="active-query"><span>当前搜索：<strong>{{ submitted }}</strong></span><span v-if="searchResult">{{ searchResult.total }} 条业务线路</span><button type="button" @click="clearSearch">返回全部线路</button></p>
    <p v-if="searchError" class="form-error route-page-error"><AlertCircle :size="15" />{{ searchError }} <button type="button" @click="search(submitted)"><RotateCcw :size="13" />重试搜索</button></p>
    <p v-else-if="loadError && routes.length" class="form-error route-page-error"><AlertCircle :size="15" />{{ loadError }} <button type="button" @click="loadRoutes"><RotateCcw :size="13" />重试读取</button></p>

    <div v-if="loadState === 'loading'" class="state-panel loading-state"><LoaderCircle :size="25" /><strong>正在读取线路库</strong><p>加载完成前不会显示空数据状态。</p></div>
    <div v-else-if="loadState === 'error' && !routes.length" class="state-panel error-state" role="alert"><AlertCircle :size="27" /><strong>线路列表读取失败</strong><p>{{ loadError }}</p><button class="button primary" type="button" @click="loadRoutes"><RotateCcw :size="15" />重新读取</button></div>
    <div v-else-if="searching" class="state-panel loading-state"><LoaderCircle :size="25" /><strong>正在搜索线路</strong><p>搜索完成后会显示准确结果。</p></div>
    <div v-else-if="searchError" class="state-panel error-state" role="alert"><AlertCircle :size="27" /><strong>线路搜索失败</strong><p>当前搜索词已保留，可以直接重试。</p></div>
    <div v-else-if="!filteredRoutes.length" class="state-panel panel"><Waypoints :size="27" /><strong>{{ submitted ? '没有找到匹配线路' : '还没有业务线路' }}</strong><p>{{ submitted ? '换一个端口、名称、使用者或备注试试。' : '新建第一条线路，知道多少就先记录多少。' }}</p><button v-if="!submitted" class="button primary" type="button" @click="creationMode = 'choose'"><Plus :size="15" />新建线路</button></div>

    <template v-else-if="viewMode === 'routes'">
      <div class="route-table-head"><span>线路名称</span><span>链路概要</span><span>分流出口</span><span>使用者</span><span>到期时间</span><span>状态</span></div>
      <div class="business-route-list">
        <BusinessRouteRecord v-for="item in filteredRoutes" :key="item.id" :route="item" :hits="hitsFor(item.id)" :expanded="expandedId === item.id" @toggle="openRoute(item.id)" @edit="openEditor(item.id)" @delete="deleteRoute(item)" @graph="graphRoute = item" />
      </div>
    </template>

    <div v-else class="person-route-groups">
      <section v-for="group in groups" :key="group.id" class="person-route-group">
        <header><span><UserRound :size="16" /></span><div><h2>{{ group.name }}</h2><p>{{ group.routes.length }} 条业务线路</p></div></header>
        <div class="business-route-list compact-list"><BusinessRouteRecord v-for="item in group.routes" :key="`${group.id}-${item.id}`" :route="item" :hits="hitsFor(item.id)" :expanded="expandedId === item.id" @toggle="openRoute(item.id)" @edit="openEditor(item.id)" @delete="deleteRoute(item)" @graph="graphRoute = item" /></div>
      </section>
    </div>

    <div v-if="creationMode === 'choose' || creationMode === 'form'" class="modal-backdrop route-editor-backdrop" role="presentation" @click.self="creationMode = null"><section :class="creationMode === 'choose' ? 'route-mode-modal' : 'route-editor-modal'" role="dialog" aria-modal="true" :aria-label="creationMode === 'choose' ? '选择新建线路方式' : '表单创建线路'"><header><div><h2>{{ creationMode === 'choose' ? '选择创建方式' : '表单创建线路' }}</h2><p>{{ creationMode === 'choose' ? '两种方式最终保存为同一份业务线路数据。' : '只填写当前知道的信息，保存前先预览。' }}</p></div><button class="icon-button" type="button" aria-label="关闭" @click="creationMode = null"><X :size="18" /></button></header><div v-if="creationMode === 'choose'" class="route-mode-options"><button type="button" @click="creationMode = 'form'"><span><FileText :size="24" /></span><strong>表单创建</strong><small>按字段填写，适合已经清楚整条线路的情况。</small></button><button type="button" @click="creationMode = 'graph'"><span><Network :size="24" /></span><strong>关系图创建</strong><small>逐个添加节点并明确建立相邻连接。</small></button></div><template v-else><button class="route-mode-back" type="button" @click="creationMode = 'choose'">返回方式选择</button><BusinessRouteEditor preview-required @saved="updateRoute" @cancel="creationMode = 'choose'" /></template></section></div>
    <BusinessRouteGraphCreator v-if="creationMode === 'graph'" @saved="updateRoute" @cancel="creationMode = null" @back="creationMode = 'choose'" />
    <BusinessRouteGraph v-if="graphRoute" :route="graphRoute" @close="graphRoute = null" @edit="openEditor(graphRoute.id)" @saved="updateRoute" />
    <Teleport to="body">
      <div v-if="editingRoute" class="modal-backdrop route-editor-backdrop whole-route-editor-backdrop" role="presentation" @click.self="closeEditor" @keydown.esc.stop="closeEditor">
        <section ref="editorDialog" class="route-editor-modal whole-route-editor-modal" role="dialog" aria-modal="true" :aria-label="`编辑完整线路：${editingRoute.name}`">
          <header><div><h2>编辑完整线路</h2><p>{{ editingRoute.name }} · 修改后仍返回当前线路上下文</p></div><button ref="editorCloseButton" class="icon-button" type="button" aria-label="关闭完整线路编辑器" @click="closeEditor"><X :size="18" /></button></header>
          <div class="route-editor-body"><BusinessRouteEditor :route="editingRoute" @saved="finishEditor" @cancel="closeEditor" /></div>
        </section>
      </div>
    </Teleport>
  </section>
</template>
