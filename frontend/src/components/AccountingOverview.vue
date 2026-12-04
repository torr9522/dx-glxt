<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, ref, watch } from 'vue'
import { AlertCircle, BellRing, Building2, CalendarClock, Plus, ReceiptText, Search, Server, Settings2, Trash2, X } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { api, post, put, remove } from '../api'
import type { AccountingMerchant, AccountingOverviewData, AccountingResource } from '../types'
import AccountingResourceEditor from './AccountingResourceEditor.vue'
import AccountingResourceRecord from './AccountingResourceRecord.vue'
import AccountingResourceRenewal from './AccountingResourceRenewal.vue'
import ViewToggle from './ViewToggle.vue'

type ResourceScope = 'overview' | 'expired'
type ResourceEditEntry = 'detail' | 'row'
type ResourceEditContext = {
  resourceId: string
  wasExpanded: boolean
  rowTop: number | null
  entry: ResourceEditEntry
}
const props = defineProps<{ scope: ResourceScope }>()
const router = useRouter()
const resources = ref<AccountingResource[]>([])
const merchants = ref<AccountingMerchant[]>([])
const overview = ref<AccountingOverviewData>({ total: 0, due_within_7_days: 0, expired: 0, alerts: [], timezone: 'Asia/Shanghai' })
const details = ref<Record<string, AccountingResource>>({})
const revealedPasswords = ref<Record<string, string>>({})
const viewMode = ref<'resources' | 'merchants'>('resources')
const expandedId = ref('')
const openGroups = ref(new Set<string>())
const input = ref('')
const submitted = ref('')
const loading = ref(true)
const error = ref('')
const editorOpen = ref(false)
const editing = ref<AccountingResource | null>(null)
const editContext = ref<ResourceEditContext | null>(null)
const renewalOpen = ref(false)
const renewing = ref<AccountingResource | null>(null)
const merchantManagerOpen = ref(false)
const merchantName = ref('')
const merchantEditId = ref('')
const merchantError = ref('')
const pageTitle = computed(() => props.scope === 'expired' ? '过期资源' : '记账总览')
const emptyTitle = computed(() => {
  if (submitted.value) return '没有找到匹配资源'
  return props.scope === 'expired' ? '没有超过七天宽限期的过期资源' : '还没有服务器资源'
})

const viewOptions = [
  { value: 'resources', label: '按服务器', icon: Server },
  { value: 'merchants', label: '按商家', icon: Building2 },
]

const groups = computed(() => {
  const grouped = new Map<string, { id: string; name: string; resources: AccountingResource[] }>()
  for (const resource of resources.value) {
    const id = resource.merchant_id || 'unassigned'
    if (!grouped.has(id)) grouped.set(id, { id, name: resource.merchant_name || '未指定商家', resources: [] })
    grouped.get(id)!.resources.push(resource)
  }
  return [...grouped.values()]
})

async function load(query = submitted.value, scope = props.scope, background = false) {
  if (!background) loading.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({ view: scope })
    if (query) params.set('q', query)
    const [resourceData, merchantData, overviewData] = await Promise.all([
      api<AccountingResource[]>(`/api/accounting/resources?${params.toString()}`),
      api<AccountingMerchant[]>('/api/accounting/merchants'),
      api<AccountingOverviewData>('/api/accounting/overview'),
    ])
    resources.value = resourceData
    merchants.value = merchantData
    overview.value = overviewData
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '记账数据读取失败'
  } finally {
    if (!background) loading.value = false
  }
}

async function search() {
  submitted.value = input.value.trim()
  expandedId.value = ''
  await load(submitted.value)
}

async function toggleResource(resource: AccountingResource) {
  expandedId.value = expandedId.value === resource.id ? '' : resource.id
  if (expandedId.value && !details.value[resource.id]) {
    try { details.value[resource.id] = await api<AccountingResource>(`/api/accounting/resources/${resource.id}`) }
    catch (reason) { error.value = reason instanceof Error ? reason.message : '资源详情读取失败' }
  }
}

function findResourceRow(resourceId: string) {
  return [...document.querySelectorAll<HTMLElement>('[data-resource-id]')]
    .find((element) => element.dataset.resourceId === resourceId) || null
}

function captureEditContext(resourceId: string, entry: ResourceEditEntry) {
  const row = findResourceRow(resourceId)
  editContext.value = {
    resourceId,
    wasExpanded: expandedId.value === resourceId,
    rowTop: row?.getBoundingClientRect().top ?? null,
    entry,
  }
}

function focusAfterEdit(context: ResourceEditContext, row: HTMLElement | null) {
  const trigger = row?.querySelector<HTMLElement>(`[data-resource-edit="${context.entry}"]`)
  if (trigger) {
    trigger.focus({ preventScroll: true })
    return
  }
  const summaries = [...document.querySelectorAll<HTMLElement>('.accounting-resource-summary')]
  const visible = summaries
    .map((element) => ({ element, rect: element.getBoundingClientRect() }))
    .filter(({ rect }) => rect.bottom > 0 && rect.top < window.innerHeight)
    .sort((left, right) => Math.abs(left.rect.top - (context.rowTop ?? left.rect.top)) - Math.abs(right.rect.top - (context.rowTop ?? right.rect.top)))
  const fallback = visible[0]?.element || document.querySelector<HTMLElement>('.accounting-search input')
  fallback?.focus({ preventScroll: true })
}

async function afterBrowserLayout() {
  await nextTick()
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}

async function restoreEditContext(context: ResourceEditContext) {
  const stillInResult = resources.value.some((resource) => resource.id === context.resourceId)
  if (stillInResult) {
    if (context.wasExpanded) expandedId.value = context.resourceId
    else if (expandedId.value === context.resourceId) expandedId.value = ''
  } else if (expandedId.value === context.resourceId) {
    expandedId.value = ''
  }

  await afterBrowserLayout()
  const row = findResourceRow(context.resourceId)
  if (row && context.rowTop !== null) {
    const offset = row.getBoundingClientRect().top - context.rowTop
    if (Math.abs(offset) >= 1) window.scrollBy({ top: offset, left: 0, behavior: 'auto' })
    await afterBrowserLayout()
  }
  focusAfterEdit(context, row)
}

async function openEditor(resource?: AccountingResource, entry: ResourceEditEntry = 'detail') {
  if (resource) {
    captureEditContext(resource.id, entry)
    try { editing.value = details.value[resource.id] || await api<AccountingResource>(`/api/accounting/resources/${resource.id}`) }
    catch (reason) {
      error.value = reason instanceof Error ? reason.message : '资源详情读取失败'
      const context = editContext.value
      editContext.value = null
      if (context) await restoreEditContext(context)
      return
    }
  } else {
    editing.value = null
    editContext.value = null
  }
  editorOpen.value = true
}

async function closeEditor() {
  const context = editContext.value
  editorOpen.value = false
  editing.value = null
  editContext.value = null
  if (context) await restoreEditContext(context)
}

async function saved(savedResource: AccountingResource) {
  const context = editContext.value
  editorOpen.value = false
  editing.value = null
  editContext.value = null

  if (!context) {
    details.value = {}
    await load()
    return
  }

  details.value[savedResource.id] = savedResource
  const resourceIndex = resources.value.findIndex((resource) => resource.id === savedResource.id)
  if (resourceIndex >= 0) resources.value.splice(resourceIndex, 1, savedResource)
  await load(submitted.value, props.scope, true)
  if (context.wasExpanded && resources.value.some((resource) => resource.id === context.resourceId)) {
    try {
      details.value[context.resourceId] = await api<AccountingResource>(`/api/accounting/resources/${context.resourceId}`)
    } catch (reason) {
      error.value = reason instanceof Error ? reason.message : '资源详情读取失败'
    }
  }
  await restoreEditContext(context)
}

async function openRenewal(resource: AccountingResource) {
  try {
    renewing.value = details.value[resource.id] || await api<AccountingResource>(`/api/accounting/resources/${resource.id}`)
    renewalOpen.value = true
  } catch (reason) { error.value = reason instanceof Error ? reason.message : '资源详情读取失败' }
}

async function renewed() {
  renewalOpen.value = false
  renewing.value = null
  expandedId.value = ''
  details.value = {}
  await load()
}

async function deleteResource(resource: AccountingResource) {
  if (!window.confirm(`确认删除资源“${resource.name}”？`)) return
  try {
    await remove(`/api/accounting/resources/${resource.id}`)
    delete details.value[resource.id]
    delete revealedPasswords.value[resource.id]
    if (expandedId.value === resource.id) expandedId.value = ''
    await load()
  } catch (reason) { error.value = reason instanceof Error ? reason.message : '资源删除失败' }
}

async function revealPassword(resource: AccountingResource) {
  if (resource.id in revealedPasswords.value) return
  try {
    const result = await post<{ password: string }>(`/api/accounting/resources/${resource.id}/password/reveal`)
    revealedPasswords.value[resource.id] = result.password
  } catch (reason) { error.value = reason instanceof Error ? reason.message : '密码查看失败' }
}

function toggleGroup(id: string) {
  const next = new Set(openGroups.value)
  if (next.has(id)) next.delete(id); else next.add(id)
  openGroups.value = next
}

function resetExpandedState() {
  expandedId.value = ''
  openGroups.value = new Set()
}

async function focusAlert(resource: AccountingResource) {
  const targetScope = resource.resource_view
  if (targetScope !== props.scope) {
    await router.push({ name: targetScope === 'expired' ? 'accounting-expired' : 'accounting' })
    await nextTick()
  }
  input.value = ''
  submitted.value = ''
  viewMode.value = 'resources'
  await load('', targetScope)
  const target = resources.value.find((item) => item.id === resource.id)
  if (!target) return
  expandedId.value = ''
  await toggleResource(target)
  await nextTick()
  document.querySelector(`[data-resource-id="${resource.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

function beginMerchantEdit(merchant?: AccountingMerchant) {
  merchantEditId.value = merchant?.id || ''
  merchantName.value = merchant?.name || ''
  merchantError.value = ''
}

async function saveMerchant() {
  merchantError.value = ''
  if (!merchantName.value.trim()) { merchantError.value = '请填写商家名称'; return }
  try {
    if (merchantEditId.value) await put(`/api/accounting/merchants/${merchantEditId.value}`, { name: merchantName.value })
    else await post('/api/accounting/merchants', { name: merchantName.value })
    beginMerchantEdit()
    await load()
  } catch (reason) { merchantError.value = reason instanceof Error ? reason.message : '商家保存失败' }
}

async function deleteMerchant(merchant: AccountingMerchant) {
  if (!window.confirm(`确认删除商家“${merchant.name}”？`)) return
  try { await remove(`/api/accounting/merchants/${merchant.id}`); await load() }
  catch (reason) { merchantError.value = reason instanceof Error ? reason.message : '商家删除失败' }
}

onActivated(() => { resetExpandedState(); void load() })
onDeactivated(resetExpandedState)
watch(() => props.scope, () => {
  input.value = ''
  submitted.value = ''
  resetExpandedState()
  editContext.value = null
  void load('')
})
</script>

<template>
  <section class="accounting-page">
    <header class="view-header accounting-header"><div><p class="kicker">DX-GLXT / ACCOUNTING</p><h1>{{ pageTitle }}</h1><p>{{ props.scope === 'expired' ? '仅显示超过七天宽限期的资源。' : '一条记录代表一个独立服务器资源，线路数据与记账数据完全分开。' }}</p></div><div><button class="button secondary" type="button" @click="merchantManagerOpen = true; beginMerchantEdit()"><Settings2 :size="15" />商家管理</button><button class="button primary" type="button" @click="openEditor()"><Plus :size="16" />新增资源</button></div></header>

    <div class="accounting-stats">
      <article><span><Server :size="19" /></span><div><strong>{{ overview.total }}</strong><small>资源总数</small></div></article>
      <article class="due"><span><CalendarClock :size="19" /></span><div><strong>{{ overview.due_within_7_days }}</strong><small>7 天内到期</small></div></article>
      <article class="expired"><span><AlertCircle :size="19" /></span><div><strong>{{ overview.expired }}</strong><small>已过期</small></div></article>
    </div>

    <nav class="accounting-scope-nav" aria-label="资源状态视图"><RouterLink :to="{ name: 'accounting' }">资源总览</RouterLink><RouterLink :to="{ name: 'accounting-expired' }">过期资源</RouterLink></nav>

    <section v-if="overview.alerts.length" class="accounting-alerts">
      <header><BellRing :size="17" /><div><strong>到期提醒</strong><span>按 Asia/Shanghai 日期计算，包含今天和未来 7 天边界</span></div></header>
      <button v-for="item in overview.alerts" :key="item.id" type="button" @click="focusAlert(item)"><span>{{ item.name }}</span><b :class="`expiry-${item.expiration_status}`">{{ item.expiration_status === 'expired' ? '已过期' : item.expiration_status === 'today' ? '今天到期' : `${item.days_until_expiry} 天后到期` }}</b></button>
    </section>

    <form class="route-searchbar accounting-search" role="search" @submit.prevent="search"><Search :size="18" /><input v-model="input" type="search" aria-label="搜索服务器资源" placeholder="搜索资源、商家、获取方式、IP、联系方式、域名、账号、续费网站或备注" /><button v-if="input" type="button" title="清空搜索" aria-label="清空搜索" @click="input = ''; search()"><X :size="16" /></button><button class="button primary" type="submit">搜索</button></form>
    <div class="route-controls accounting-controls"><ViewToggle :model-value="viewMode" label="记账视图" :options="viewOptions" @update:model-value="viewMode = $event === 'merchants' ? 'merchants' : 'resources'" /><span class="route-count">{{ resources.length }} 条资源</span></div>
    <p v-if="submitted" class="active-query"><span>当前搜索：<strong>{{ submitted }}</strong></span><button type="button" @click="input = ''; search()">返回全部资源</button></p>
    <p v-if="error" class="form-error">{{ error }}</p>

    <div v-if="loading" class="state-panel loading-state"><ReceiptText :size="25" /><strong>正在读取记账数据库</strong></div>
    <div v-else-if="!resources.length" class="state-panel panel"><Server :size="27" /><strong>{{ emptyTitle }}</strong><p>{{ submitted ? '换一个资源名称、商家、IP 或备注试试。' : props.scope === 'expired' ? '资源会在到期后的七个完整自然日内继续保留在资源总览。' : '新增第一条真实资源；系统不会创建示例数据。' }}</p><button v-if="!submitted && props.scope === 'overview'" class="button primary" type="button" @click="openEditor()"><Plus :size="15" />新增资源</button></div>
    <template v-else-if="viewMode === 'resources'">
      <div class="accounting-table-head"><span>商家</span><span>资源名称</span><span>付款周期</span><span>金额</span><span>到期状态</span><span>操作</span></div>
      <div class="accounting-resource-list"><AccountingResourceRecord v-for="item in resources" :key="item.id" :resource="item" :expanded="expandedId === item.id" :detail="details[item.id]" :revealed-password="revealedPasswords[item.id]" @toggle="toggleResource(item)" @edit="openEditor(item, $event)" @renew="openRenewal(item)" @delete="deleteResource(item)" @reveal="revealPassword(item)" /></div>
    </template>
    <div v-else class="accounting-merchant-groups">
      <section v-for="group in groups" :key="group.id"><button type="button" :aria-expanded="openGroups.has(group.id)" @click="toggleGroup(group.id)"><Building2 :size="17" /><span><strong>{{ group.name }}</strong><small>{{ group.resources.length }} 条资源</small></span><b>{{ openGroups.has(group.id) ? '收起' : '展开' }}</b></button><div v-if="openGroups.has(group.id)" class="accounting-resource-list"><AccountingResourceRecord v-for="item in group.resources" :key="item.id" :resource="item" :expanded="expandedId === item.id" :detail="details[item.id]" :revealed-password="revealedPasswords[item.id]" @toggle="toggleResource(item)" @edit="openEditor(item, $event)" @renew="openRenewal(item)" @delete="deleteResource(item)" @reveal="revealPassword(item)" /></div></section>
    </div>

    <Teleport to="body"><div v-if="editorOpen" class="modal-backdrop accounting-modal-backdrop" role="presentation" @click.self="closeEditor"><section class="accounting-editor-modal" role="dialog" aria-modal="true" :aria-label="editing ? `编辑资源：${editing.name}` : '新增服务器资源'"><header><div><h2>{{ editing ? '编辑服务器资源' : '新增服务器资源' }}</h2><p>只填写当前知道的信息，密码会加密保存。</p></div><button class="icon-button" type="button" aria-label="关闭资源编辑器" @click="closeEditor"><X :size="18" /></button></header><div class="accounting-editor-body"><AccountingResourceEditor :key="editing?.id || 'new'" :resource="editing" :merchants="merchants" @saved="saved" @cancel="closeEditor" /></div></section></div></Teleport>

    <Teleport to="body"><div v-if="renewalOpen && renewing" class="modal-backdrop accounting-modal-backdrop" role="presentation" @click.self="renewalOpen = false"><section class="accounting-editor-modal accounting-renewal-modal" role="dialog" aria-modal="true" :aria-label="`续期资源：${renewing.name}`"><header><div><h2>续期服务器资源</h2><p>确认后只更新付款周期、购买日期和到期日期。</p></div><button class="icon-button" type="button" aria-label="关闭续期弹窗" @click="renewalOpen = false"><X :size="18" /></button></header><div class="accounting-editor-body"><AccountingResourceRenewal :key="renewing.id" :resource="renewing" @saved="renewed" @cancel="renewalOpen = false" /></div></section></div></Teleport>

    <Teleport to="body"><div v-if="merchantManagerOpen" class="modal-backdrop accounting-modal-backdrop" role="presentation" @click.self="merchantManagerOpen = false"><section class="merchant-manager-modal" role="dialog" aria-modal="true" aria-label="商家管理"><header><div><h2>商家管理</h2><p>删除商家不会删除资源；仍被引用时必须先解除关联。</p></div><button class="icon-button" type="button" aria-label="关闭商家管理" @click="merchantManagerOpen = false"><X :size="18" /></button></header><form @submit.prevent="saveMerchant"><label><span>{{ merchantEditId ? '修改商家名称' : '新增商家' }}</span><input v-model="merchantName" maxlength="160" placeholder="例如：ExampleCloud" /></label><button class="button primary" type="submit">{{ merchantEditId ? '保存名称' : '新增商家' }}</button><button v-if="merchantEditId" class="button secondary" type="button" @click="beginMerchantEdit()">取消编辑</button></form><p v-if="merchantError" class="form-error">{{ merchantError }}</p><div class="merchant-manager-list"><div v-for="merchant in merchants" :key="merchant.id"><span><strong>{{ merchant.name }}</strong><small>{{ merchant.resource_count }} 条资源</small></span><button class="button secondary small" type="button" @click="beginMerchantEdit(merchant)">编辑</button><button class="icon-button danger" type="button" :aria-label="`删除商家 ${merchant.name}`" @click="deleteMerchant(merchant)"><Trash2 :size="15" /></button></div><p v-if="!merchants.length">还没有商家，可在这里新增，也可在资源表单中直接输入。</p></div></section></div></Teleport>
  </section>
</template>
