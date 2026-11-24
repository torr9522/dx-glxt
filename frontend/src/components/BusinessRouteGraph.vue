<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, Edit3, Link2, Network, Plus, Save, Trash2, X } from 'lucide-vue-next'
import { api, put } from '../api'
import type { BusinessRoute, BusinessRoutePayload, BusinessRouteStep, BusinessRouteStepInput, Connection, Endpoint, Panel } from '../types'
import GraphView from './GraphView.vue'

const props = defineProps<{ route: BusinessRoute }>()
const emit = defineEmits<{ close: []; edit: []; saved: [route: BusinessRoute] }>()
const localRoute = ref(props.route)
const selectedId = ref(props.route.steps[0]?.id || '')
const editing = ref(false)
const saving = ref(false)
const error = ref('')
const endpoints = ref<Endpoint[]>([])
const panels = ref<Panel[]>([])

const roles = [
  { value: 'entry', label: '前置' },
  { value: 'ix', label: 'IX' },
  { value: 'landing', label: '落地' },
  { value: 'exit', label: '分流出口' },
  { value: 'other', label: '其他节点' },
] as const

const form = reactive<BusinessRouteStepInput>({
  role: 'other', label: '', host_id: null, endpoint_id: null, address: '', domain: '', port: null,
  protocol: null, panel_id: null, aliases: '', notes: '',
})

const selected = computed(() => localRoute.value.steps.find((step) => step.id === selectedId.value) || null)
const selectedIndex = computed(() => selected.value ? localRoute.value.steps.findIndex((step) => step.id === selected.value?.id) : -1)
const upstream = computed(() => selectedIndex.value > 0 ? localRoute.value.steps[selectedIndex.value - 1] : null)
const downstream = computed(() => selectedIndex.value >= 0 && selectedIndex.value < localRoute.value.steps.length - 1 ? localRoute.value.steps[selectedIndex.value + 1] : null)

const nodes = computed<Endpoint[]>(() => localRoute.value.steps.map((step, index) => ({
  id: `route-graph-step-${index}`,
  host_id: step.host_id || undefined,
  host_name: step.label,
  port: step.port,
  protocol: step.protocol,
  purpose: step.role_label,
  service_name: '',
  panel_id: step.panel_id,
  panel_name: step.panel_name,
  notes: step.notes,
  status: 'active',
  split_mode: null,
  is_demo: localRoute.value.is_demo,
  host: { id: step.host_id || step.id, name: step.label, address: step.address || step.domain, region: '', role: step.role },
})))
const edges = computed<Connection[]>(() => localRoute.value.steps.slice(0, -1).map((_step, index) => ({
  id: `route-graph-edge-${index}`,
  upstream_endpoint_id: `route-graph-step-${index}`,
  downstream_endpoint_id: `route-graph-step-${index + 1}`,
  forward_type: 'route_step',
  description: '',
  verification_status: 'verified',
  is_demo: localRoute.value.is_demo,
})))

function stepInput(step: BusinessRouteStep): BusinessRouteStepInput {
  return {
    role: step.role, label: step.label, host_id: step.host_id || null, endpoint_id: step.endpoint_id || null,
    address: step.address, domain: step.domain, port: step.port, protocol: step.protocol,
    panel_id: step.panel_id || null, aliases: step.aliases, notes: step.notes,
  }
}

function routePayload(steps: BusinessRouteStepInput[]): BusinessRoutePayload {
  return {
    name: localRoute.value.name,
    status: localRoute.value.status,
    expires_on: localRoute.value.expires_on,
    tags: localRoute.value.tags,
    source: localRoute.value.source,
    split_mode: localRoute.value.split_mode,
    notes: localRoute.value.notes,
    extra: localRoute.value.extra,
    person_ids: localRoute.value.people.map((person) => person.id),
    new_person_names: [],
    steps,
  }
}

function selectStep(step: BusinessRouteStep | null) {
  if (!step) return
  selectedId.value = step.id
  editing.value = false
  error.value = ''
}

function selectNode(endpoint: Endpoint) {
  const index = Number(endpoint.id.replace('route-graph-step-', ''))
  selectStep(Number.isInteger(index) ? localRoute.value.steps[index] || null : null)
}

function beginEdit() {
  if (!selected.value) return
  Object.assign(form, stepInput(selected.value))
  editing.value = true
  error.value = ''
}

function cancelEdit() {
  editing.value = false
  error.value = ''
}

function chooseEndpoint(endpointId: string) {
  form.endpoint_id = endpointId || null
  if (!endpointId) {
    form.host_id = null
    return
  }
  const endpoint = endpoints.value.find((item) => item.id === endpointId)
  if (!endpoint) return
  form.host_id = endpoint.host_id || endpoint.host?.id || null
  form.label = endpoint.host_name || endpoint.host?.name || form.label
  form.address = endpoint.host?.address || form.address
  form.port = endpoint.port
  form.protocol = endpoint.protocol as BusinessRouteStepInput['protocol']
  form.panel_id = endpoint.panel_id || null
  form.aliases = endpoint.host?.aliases || form.aliases
  form.notes = endpoint.notes || form.notes
}

async function persistSteps(steps: BusinessRouteStepInput[], focusIndex: number): Promise<BusinessRoute | null> {
  saving.value = true
  error.value = ''
  try {
    const saved = await put<BusinessRoute>(`/api/business-routes/${localRoute.value.id}`, routePayload(steps))
    localRoute.value = saved
    selectedId.value = saved.steps[Math.min(Math.max(focusIndex, 0), saved.steps.length - 1)]?.id || ''
    editing.value = false
    emit('saved', saved)
    return saved
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '线路节点保存失败'
    return null
  } finally {
    saving.value = false
  }
}

async function saveNode() {
  if (selectedIndex.value < 0) return
  if (!form.label.trim() && !form.endpoint_id && !form.host_id) {
    error.value = '节点需要名称或资产引用'
    return
  }
  const steps = localRoute.value.steps.map(stepInput)
  steps[selectedIndex.value] = {
    ...form,
    label: form.label.trim(),
    port: typeof form.port === 'number' && Number.isFinite(form.port) ? form.port : null,
  }
  await persistSteps(steps, selectedIndex.value)
}

async function addDownstream() {
  if (selectedIndex.value < 0) return
  const steps = localRoute.value.steps.map(stepInput)
  steps.splice(selectedIndex.value + 1, 0, {
    role: 'other', label: '新下游节点', host_id: null, endpoint_id: null, address: '', domain: '', port: null,
    protocol: null, panel_id: null, aliases: '', notes: '',
  })
  const saved = await persistSteps(steps, selectedIndex.value + 1)
  if (saved) beginEdit()
}

async function removeSelected() {
  if (selectedIndex.value < 0 || localRoute.value.steps.length <= 1 || !selected.value) return
  if (!window.confirm(`从当前线路移除“${selected.value.label}”？\n\n只删除当前线路中的节点引用，不删除全局资产或其他线路中的节点。`)) return
  const steps = localRoute.value.steps.map(stepInput)
  steps.splice(selectedIndex.value, 1)
  await persistSteps(steps, Math.max(0, selectedIndex.value - 1))
}

async function moveSelected(offset: number) {
  const from = selectedIndex.value
  const target = from + offset
  if (from < 0 || target < 0 || target >= localRoute.value.steps.length) return
  const steps = localRoute.value.steps.map(stepInput)
  const [step] = steps.splice(from, 1)
  steps.splice(target, 0, step)
  await persistSteps(steps, target)
}

function onKey(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (editing.value) cancelEdit()
  else emit('close')
}

watch(() => props.route, (value) => {
  localRoute.value = value
  if (!value.steps.some((step) => step.id === selectedId.value)) selectedId.value = value.steps[0]?.id || ''
}, { deep: true })

onMounted(async () => {
  window.addEventListener('keydown', onKey)
  try { [endpoints.value, panels.value] = await Promise.all([api<Endpoint[]>('/api/endpoints'), api<Panel[]>('/api/panels')]) }
  catch { /* Existing route snapshots remain editable when asset options cannot load. */ }
})
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="route-graph-backdrop" role="presentation" @click.self="emit('close')">
    <section class="route-graph-modal" role="dialog" aria-modal="true" :aria-label="`${localRoute.name} 关系图`">
      <header><div><span><Network :size="17" /></span><div><h2>{{ localRoute.name }}</h2><p>{{ localRoute.path_summary }}</p></div></div><div><button class="button secondary small" type="button" @click="emit('edit')"><Edit3 :size="14" />编辑整条线路</button><button class="icon-button" type="button" title="关闭关系图" aria-label="关闭关系图" @click="emit('close')"><X :size="18" /></button></div></header>
      <div class="route-graph-workspace">
        <GraphView v-if="nodes.length" :nodes="nodes" :edges="edges" :focus-id="`route-graph-step-${Math.max(selectedIndex, 0)}`" @select="selectNode" />
        <div v-else class="empty-state"><strong>这条线路还没有步骤</strong></div>
        <aside class="route-graph-inspector">
          <template v-if="selected && !editing">
            <div class="inspector-title-row"><span class="role-badge" :class="`role-${selected.role}`">{{ selected.role_label }}</span><button class="button secondary small" type="button" @click="beginEdit"><Edit3 :size="13" />编辑节点</button></div>
            <h3>{{ selected.label }}</h3>
            <dl>
              <div v-if="selected.address"><dt>IP / 地址</dt><dd>{{ selected.address }}</dd></div>
              <div v-if="selected.domain"><dt>域名</dt><dd>{{ selected.domain }}</dd></div>
              <div v-if="selected.port != null"><dt>端口</dt><dd>{{ selected.port }}</dd></div>
              <div v-if="selected.protocol"><dt>协议</dt><dd>{{ selected.protocol }}</dd></div>
              <div v-if="selected.panel_name"><dt>面板</dt><dd>{{ selected.panel_name }}</dd></div>
              <div v-if="selected.aliases"><dt>别名</dt><dd>{{ selected.aliases }}</dd></div>
              <div v-if="selected.notes"><dt>备注</dt><dd>{{ selected.notes }}</dd></div>
            </dl>
            <p v-if="selected.asset_linked" class="asset-linked"><Network :size="13" />已引用共享资产；这里的修改只保存到当前线路，不影响其他线路或全局资产。</p>
            <section class="route-neighbors"><strong>直接关系</strong><button v-if="upstream" type="button" @click="selectStep(upstream)"><ArrowUp :size="13" />上游：{{ upstream.label }}</button><span v-else>没有直接上游</span><button v-if="downstream" type="button" @click="selectStep(downstream)"><ArrowDown :size="13" />下游：{{ downstream.label }}</button><span v-else>没有直接下游</span></section>
            <section class="route-relation-actions"><strong>当前线路关系</strong><div><button type="button" :disabled="selectedIndex <= 0 || saving" title="向上移动" @click="moveSelected(-1)"><ArrowUp :size="14" /></button><button type="button" :disabled="selectedIndex >= localRoute.steps.length - 1 || saving" title="向下移动" @click="moveSelected(1)"><ArrowDown :size="14" /></button><button type="button" :disabled="saving" title="添加下游节点" @click="addDownstream"><Plus :size="14" /></button><button class="danger-icon" type="button" :disabled="localRoute.steps.length <= 1 || saving" title="移除当前线路节点" @click="removeSelected"><Trash2 :size="14" /></button></div></section>
          </template>

          <form v-else-if="selected" class="graph-node-editor" @submit.prevent="saveNode">
            <header><div><strong>编辑当前节点</strong><span>保持关系图和节点位置</span></div></header>
            <label><span><Link2 :size="12" />替换为已有端口（可选）</span><select :value="form.endpoint_id || ''" @change="chooseEndpoint(($event.target as HTMLSelectElement).value)"><option value="">不引用，使用线路专属信息</option><option v-for="endpoint in endpoints" :key="endpoint.id" :value="endpoint.id">{{ endpoint.host_name }}{{ endpoint.port == null ? '' : `:${endpoint.port}` }}</option></select></label>
            <label><span>角色</span><select v-model="form.role"><option v-for="role in roles" :key="role.value" :value="role.value">{{ role.label }}</option></select></label>
            <label><span>节点名称 *</span><input v-model="form.label" maxlength="180" /></label>
            <label><span>IP / 地址</span><input v-model="form.address" maxlength="255" /></label>
            <label><span>域名</span><input v-model="form.domain" maxlength="255" /></label>
            <label><span>端口</span><input v-model.number="form.port" type="number" min="1" max="65535" /></label>
            <label><span>协议</span><select v-model="form.protocol"><option :value="null">未记录</option><option value="tcp">TCP</option><option value="udp">UDP</option><option value="tcp_udp">TCP + UDP</option></select></label>
            <label><span>来源面板</span><select v-model="form.panel_id"><option :value="null">未关联</option><option v-for="panel in panels" :key="panel.id" :value="panel.id">{{ panel.name }}</option></select></label>
            <label><span>别名</span><input v-model="form.aliases" /></label>
            <label><span>备注</span><textarea v-model="form.notes"></textarea></label>
            <p v-if="selected.asset_linked" class="asset-scope-note">保存范围：仅当前业务线路。共享资产和其他线路不会被修改。</p>
            <p v-if="error" class="form-error">{{ error }}</p>
            <footer><button class="button secondary" type="button" :disabled="saving" @click="cancelEdit">取消</button><button class="button primary" type="submit" :disabled="saving"><Save :size="14" />{{ saving ? '保存中…' : '保存节点' }}</button></footer>
          </form>
          <div v-else class="empty-state small-empty"><strong>点击节点查看详情</strong></div>
          <p v-if="error && !editing" class="form-error">{{ error }}</p>
        </aside>
      </div>
    </section>
  </div>
</template>
