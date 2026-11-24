<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { AlertCircle, FileText, ListFilter, LoaderCircle, Network, Plus, RotateCcw, Search, UserRound, Waypoints, X } from 'lucide-vue-next'
import { api, remove } from '../api'
import type { BusinessRoute, BusinessRouteSearchResult } from '../types'
import BusinessRouteEditor from './BusinessRouteEditor.vue'
import BusinessRouteGraph from './BusinessRouteGraph.vue'
import BusinessRouteGraphCreator from './BusinessRouteGraphCreator.vue'
import BusinessRouteRecord from './BusinessRouteRecord.vue'

const currentRoute = useRoute()
const router = useRouter()
const routes = ref<BusinessRoute[]>([])
const searchResult = ref<BusinessRouteSearchResult | null>(null)
const input = ref('')
const submitted = ref('')
const loading = ref(true)
const searching = ref(false)
const error = ref('')
const statusFilter = ref('all')
const sortBy = ref('updated_desc')
const viewMode = ref<'routes' | 'people'>('routes')
const editingId = ref<string | null>(null)
const creationMode = ref<'choose' | 'form' | 'graph' | null>(null)
const graphRoute = ref<BusinessRoute | null>(null)

const expandedId = computed(() => typeof currentRoute.query.route === 'string' ? currentRoute.query.route : '')
const sourceRoutes = computed(() => submitted.value && searchResult.value
  ? searchResult.value.results.map((item) => item.route)
  : routes.value)
const filteredRoutes = computed(() => {
  const values = sourceRoutes.value.filter((item) => statusFilter.value === 'all' || item.status === statusFilter.value)
  return [...values].sort((left, right) => {
    if (sortBy.value === 'name_asc') return left.name.localeCompare(right.name, 'zh-CN')
    if (sortBy.value === 'expiry_asc') return (left.expires_on || '9999-12-31').localeCompare(right.expires_on || '9999-12-31')
    return (right.updated_at || '').localeCompare(left.updated_at || '')
  })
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
  return [...map.values()].sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))
})

function hitsFor(routeId: string) { return searchResult.value?.results.find((item) => item.route.id === routeId)?.hits || [] }
function updateRoute(saved: BusinessRoute) {
  const index = routes.value.findIndex((item) => item.id === saved.id)
  if (index >= 0) routes.value[index] = saved
  else routes.value.unshift(saved)
  const searchIndex = searchResult.value?.results.findIndex((item) => item.route.id === saved.id) ?? -1
  if (searchResult.value && searchIndex >= 0) searchResult.value.results[searchIndex].route = saved
  if (graphRoute.value?.id === saved.id) graphRoute.value = saved
  editingId.value = null
  creationMode.value = null
  void openRoute(saved.id, true)
}

async function loadRoutes() {
  loading.value = true
  error.value = ''
  try { routes.value = await api<BusinessRoute[]>('/api/business-routes') }
  catch (caught) { error.value = caught instanceof Error ? caught.message : '线路加载失败' }
  finally { loading.value = false }
}

async function search(query: string) {
  submitted.value = query.trim()
  input.value = submitted.value
  searchResult.value = null
  if (!submitted.value) return
  searching.value = true
  error.value = ''
  try { searchResult.value = await api<BusinessRouteSearchResult>(`/api/business-routes/search/all?q=${encodeURIComponent(submitted.value)}`) }
  catch (caught) { error.value = caught instanceof Error ? caught.message : '搜索失败' }
  finally { searching.value = false }
}

async function submitSearch() {
  const query = input.value.trim()
  await router.push({ name: 'routes', query: { ...currentRoute.query, q: query || undefined, route: undefined } })
}
async function clearSearch() { input.value = ''; await router.push({ name: 'routes', query: { ...currentRoute.query, q: undefined, route: undefined } }) }
async function setView(value: 'routes' | 'people') {
  viewMode.value = value
  await router.replace({ query: { ...currentRoute.query, view: value === 'people' ? 'people' : undefined } })
}
async function openRoute(id: string, replace = false) {
  const method = replace ? router.replace : router.push
  await method({ query: { ...currentRoute.query, route: expandedId.value === id && !replace ? undefined : id } })
  if (expandedId.value) await nextTick(() => document.querySelector(`[data-route-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
}

async function deleteRoute(route: BusinessRoute) {
  if (!window.confirm(`确认删除业务线路“${route.name}”？\n\n只删除这条业务记录，不删除引用的全局资产。`)) return
  error.value = ''
  try {
    await remove(`/api/business-routes/${route.id}`)
    routes.value = routes.value.filter((item) => item.id !== route.id)
    if (searchResult.value) searchResult.value.results = searchResult.value.results.filter((item) => item.route.id !== route.id)
    if (expandedId.value === route.id) await router.replace({ query: { ...currentRoute.query, route: undefined } })
  } catch (caught) { error.value = caught instanceof Error ? caught.message : '删除失败' }
}

function saveScroll() { sessionStorage.setItem('dx-glxt:routes-scroll', String(window.scrollY)) }
function restoreScroll() { requestAnimationFrame(() => window.scrollTo(0, Number(sessionStorage.getItem('dx-glxt:routes-scroll') || 0))) }

watch(() => currentRoute.query.q, (value) => { void search(typeof value === 'string' ? value : '') }, { immediate: true })
watch(() => currentRoute.query.view, (value) => { viewMode.value = value === 'people' ? 'people' : 'routes' }, { immediate: true })
onMounted(async () => { await loadRoutes(); restoreScroll(); window.addEventListener('scroll', saveScroll, { passive: true }) })
onUnmounted(() => window.removeEventListener('scroll', saveScroll))
onActivated(restoreScroll)
onDeactivated(saveScroll)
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
      <div class="segmented route-view-toggle" aria-label="线路视图"><button type="button" :class="{ active: viewMode === 'routes' }" @click="setView('routes')"><Waypoints :size="14" />按线路</button><button type="button" :class="{ active: viewMode === 'people' }" @click="setView('people')"><UserRound :size="14" />按使用者</button></div>
      <div class="route-filter-controls"><label><ListFilter :size="14" /><select v-model="statusFilter"><option value="all">全部状态</option><option value="active">使用中</option><option value="standby">备用</option><option value="inactive">停用</option></select></label><label><select v-model="sortBy"><option value="updated_desc">最近更新</option><option value="name_asc">名称排序</option><option value="expiry_asc">到期时间</option></select></label></div>
      <span class="route-count">{{ filteredRoutes.length }} 条线路</span>
    </div>

    <p v-if="submitted" class="active-query"><span>当前搜索：<strong>{{ submitted }}</strong></span><span v-if="searchResult">{{ searchResult.total }} 条业务线路</span><button type="button" @click="clearSearch">返回全部线路</button></p>
    <p v-if="error" class="form-error route-page-error"><AlertCircle :size="15" />{{ error }} <button type="button" @click="loadRoutes"><RotateCcw :size="13" />重试</button></p>

    <div v-if="loading" class="state-panel loading-state"><LoaderCircle :size="25" /><strong>正在读取线路库</strong><p>加载完成前不会显示空数据状态。</p></div>
    <div v-else-if="!filteredRoutes.length" class="state-panel panel"><Waypoints :size="27" /><strong>{{ submitted ? '没有找到匹配线路' : '还没有业务线路' }}</strong><p>{{ submitted ? '换一个端口、名称、使用者或备注试试。' : '新建第一条线路，知道多少就先记录多少。' }}</p><button v-if="!submitted" class="button primary" type="button" @click="creationMode = 'choose'"><Plus :size="15" />新建线路</button></div>

    <template v-else-if="viewMode === 'routes'">
      <div class="route-table-head"><span>线路名称</span><span>链路概要</span><span>分流出口</span><span>使用者</span><span>到期时间</span><span>状态</span></div>
      <div class="business-route-list">
        <BusinessRouteRecord v-for="item in filteredRoutes" :key="item.id" :route="item" :hits="hitsFor(item.id)" :expanded="expandedId === item.id" :editing="editingId === item.id" @toggle="openRoute(item.id)" @edit="editingId = item.id" @cancel-edit="editingId = null" @saved="updateRoute" @delete="deleteRoute(item)" @graph="graphRoute = item" />
      </div>
    </template>

    <div v-else class="person-route-groups">
      <section v-for="group in groups" :key="group.id" class="person-route-group">
        <header><span><UserRound :size="16" /></span><div><h2>{{ group.name }}</h2><p>{{ group.routes.length }} 条业务线路</p></div></header>
        <div class="business-route-list compact-list"><BusinessRouteRecord v-for="item in group.routes" :key="`${group.id}-${item.id}`" :route="item" :hits="hitsFor(item.id)" :expanded="expandedId === item.id" :editing="editingId === item.id" @toggle="openRoute(item.id)" @edit="editingId = item.id" @cancel-edit="editingId = null" @saved="updateRoute" @delete="deleteRoute(item)" @graph="graphRoute = item" /></div>
      </section>
    </div>

    <div v-if="creationMode === 'choose' || creationMode === 'form'" class="modal-backdrop route-editor-backdrop" role="presentation" @click.self="creationMode = null"><section :class="creationMode === 'choose' ? 'route-mode-modal' : 'route-editor-modal'" role="dialog" aria-modal="true" :aria-label="creationMode === 'choose' ? '选择新建线路方式' : '表单创建线路'"><header><div><h2>{{ creationMode === 'choose' ? '选择创建方式' : '表单创建线路' }}</h2><p>{{ creationMode === 'choose' ? '两种方式最终保存为同一份业务线路数据。' : '只填写当前知道的信息，保存前先预览。' }}</p></div><button class="icon-button" type="button" aria-label="关闭" @click="creationMode = null"><X :size="18" /></button></header><div v-if="creationMode === 'choose'" class="route-mode-options"><button type="button" @click="creationMode = 'form'"><span><FileText :size="24" /></span><strong>表单创建</strong><small>按字段填写，适合已经清楚整条线路的情况。</small></button><button type="button" @click="creationMode = 'graph'"><span><Network :size="24" /></span><strong>关系图创建</strong><small>逐个添加节点并明确建立相邻连接。</small></button></div><template v-else><button class="route-mode-back" type="button" @click="creationMode = 'choose'">返回方式选择</button><BusinessRouteEditor preview-required @saved="updateRoute" @cancel="creationMode = 'choose'" /></template></section></div>
    <BusinessRouteGraphCreator v-if="creationMode === 'graph'" @saved="updateRoute" @cancel="creationMode = null" @back="creationMode = 'choose'" />
    <BusinessRouteGraph v-if="graphRoute" :route="graphRoute" @close="graphRoute = null" @edit="editingId = graphRoute?.id || null; graphRoute = null" @saved="updateRoute" />
  </section>
</template>
