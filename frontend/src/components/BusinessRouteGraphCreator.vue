<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, Eye, Link2, Link2Off, Network, Plus, Save, Trash2, X } from 'lucide-vue-next'
import { api, post } from '../api'
import type { BusinessRoute, BusinessRoutePayload, BusinessRouteSplitOutputInput, BusinessRouteStepInput, Connection, Endpoint, Panel, Person } from '../types'
import GraphView from './GraphView.vue'

const emit = defineEmits<{ saved: [route: BusinessRoute]; cancel: []; back: [] }>()
type BuilderStep = BusinessRouteStepInput & { key: string; connectedAfter: boolean }
type BuilderOutput = BusinessRouteSplitOutputInput & { key: string }

const roleOptions = [
  { value: 'entry', label: '前置' },
  { value: 'ix', label: 'IX' },
  { value: 'landing', label: '落地' },
  { value: 'other', label: '其他' },
] as const
const roleLabels = Object.fromEntries(roleOptions.map((item) => [item.value, item.label])) as Record<BuilderStep['role'], string>
let keyIndex = 0
const steps = ref<BuilderStep[]>([])
const splitOutputs = ref<BuilderOutput[]>([])
const selectedKey = ref('')
const people = ref<Person[]>([])
const endpoints = ref<Endpoint[]>([])
const panels = ref<Panel[]>([])
const saving = ref(false)
const previewing = ref(false)
const error = ref('')
const form = reactive({
  name: '', status: 'active' as BusinessRoute['status'], expires_on: '', tags: '', source: '',
  split_mode: '' as '' | NonNullable<BusinessRoute['split_mode']>, notes: '', person_ids: [] as string[], new_person_names: '',
})

const selectedIndex = computed(() => steps.value.findIndex((step) => step.key === selectedKey.value))
const selected = computed(() => selectedIndex.value >= 0 ? steps.value[selectedIndex.value] : null)
const pathPreview = computed(() => steps.value.map((step) => step.label.trim()).filter(Boolean).join(' → ') || '尚未添加节点')
const graphNodes = computed<Endpoint[]>(() => [
  ...steps.value.map((step) => ({
  id: step.key,
  host_id: step.host_id || undefined,
  host_name: step.label || '未命名节点',
  port: step.port,
  protocol: step.transport,
  purpose: roleLabels[step.role],
  service_name: '',
  panel_id: step.panel_id, panel_name: step.panel_name,
  notes: step.notes,
  status: 'active',
  split_mode: null,
  is_demo: false,
  host: { id: step.host_id || step.key, name: step.label || '未命名节点', address: step.address || step.domain, region: '', role: step.role },
  })),
  ...splitOutputs.value.map((output) => ({
    id: output.key, host_id: output.host_id || undefined, host_name: output.label || '未命名出口',
    port: output.port, protocol: output.transport, purpose: '分流出口', service_name: '', panel_id: output.panel_id, panel_name: output.panel_name,
    notes: output.notes, status: 'active', split_mode: form.split_mode || null, is_demo: false,
    host: { id: output.host_id || output.key, name: output.label || '未命名出口', address: output.address || output.domain, region: '', role: 'exit' },
  })),
])
const graphEdges = computed<Connection[]>(() => [
  ...steps.value.slice(0, -1).flatMap((step, index) => step.connectedAfter ? [{
  id: `builder-edge-${step.key}`,
  upstream_endpoint_id: step.key,
  downstream_endpoint_id: steps.value[index + 1].key,
  forward_type: 'route_step',
  description: '',
  verification_status: 'verified',
  is_demo: false,
  }] : []),
  ...splitOutputs.value.flatMap((output, index) => {
    const landingIndex = output.landing_position ?? steps.value.map((step) => step.role).lastIndexOf('landing')
    if (landingIndex < 0 || landingIndex >= steps.value.length) return []
    return [{ id: `builder-split-${index}`, upstream_endpoint_id: steps.value[landingIndex].key, downstream_endpoint_id: output.key, forward_type: form.split_mode || 'split_output', description: '分流配置', verification_status: 'verified', is_demo: false }]
  }),
])

function blankStep(role: BuilderStep['role']): BuilderStep {
  return {
    key: `graph-step-${++keyIndex}`, connectedAfter: false, role, label: '', host_id: null, endpoint_id: null,
    address: '', domain: '', port: null, protocol_type: '', transport: null, panel_id: null, panel_name: '', aliases: '', notes: '',
  }
}

function addOutput() {
  const landings = steps.value.map((step, index) => step.role === 'landing' ? index : -1).filter((index) => index >= 0)
  splitOutputs.value.push({
    key: `graph-output-${++keyIndex}`, landing_position: landings.length === 1 ? landings[0] : null,
    label: '', host_id: null, endpoint_id: null, address: '', domain: '', port: null, protocol_type: '', transport: null,
    panel_id: null, panel_name: '', aliases: '', notes: '',
  })
}

function addStep(role: BuilderStep['role']) {
  const step = blankStep(role)
  steps.value.push(step)
  selectedKey.value = step.key
  previewing.value = false
  error.value = ''
}

function selectNode(endpoint: Endpoint) {
  selectedKey.value = endpoint.id
  previewing.value = false
}

function chooseEndpoint(endpointId: string) {
  if (!selected.value) return
  selected.value.endpoint_id = endpointId || null
  if (!endpointId) {
    selected.value.host_id = null
    return
  }
  const endpoint = endpoints.value.find((item) => item.id === endpointId)
  if (!endpoint) return
  selected.value.host_id = endpoint.host_id || endpoint.host?.id || null
  selected.value.label = endpoint.host_name || endpoint.host?.name || selected.value.label
  selected.value.address = endpoint.host?.address || selected.value.address
  selected.value.port = endpoint.port
  selected.value.transport = endpoint.protocol === 'tcp' ? 'TCP' : endpoint.protocol === 'tcp_udp' ? 'TCP+UDP' : endpoint.protocol
  selected.value.panel_id = endpoint.panel_id || null
  selected.value.panel_name = endpoint.panel_name || ''
  selected.value.aliases = endpoint.host?.aliases || selected.value.aliases
}

function chooseOutputEndpoint(output: BuilderOutput, endpointId: string) {
  output.endpoint_id = endpointId || null
  if (!endpointId) { output.host_id = null; return }
  const endpoint = endpoints.value.find((item) => item.id === endpointId)
  if (!endpoint) return
  output.host_id = endpoint.host_id || endpoint.host?.id || null
  output.label = endpoint.host_name || endpoint.host?.name || output.label
  output.address = endpoint.host?.address || output.address
  output.port = endpoint.port
  output.transport = endpoint.protocol === 'tcp' ? 'TCP' : endpoint.protocol === 'tcp_udp' ? 'TCP+UDP' : endpoint.protocol
  output.panel_id = endpoint.panel_id || null
  output.panel_name = endpoint.panel_name || ''
  output.aliases = endpoint.host?.aliases || output.aliases
}

function removeSelected() {
  if (selectedIndex.value < 0 || !selected.value) return
  const index = selectedIndex.value
  if (index > 0) steps.value[index - 1].connectedAfter = false
  steps.value.splice(index, 1)
  splitOutputs.value.forEach((output) => {
    if (output.landing_position === index) output.landing_position = null
    else if (output.landing_position != null && output.landing_position > index) output.landing_position -= 1
  })
  selectedKey.value = steps.value[Math.min(index, steps.value.length - 1)]?.key || ''
  previewing.value = false
}

function moveSelected(offset: number) {
  const from = selectedIndex.value
  const target = from + offset
  if (from < 0 || target < 0 || target >= steps.value.length) return
  const landingKeys = splitOutputs.value.map((output) => output.landing_position == null ? null : steps.value[output.landing_position]?.key || null)
  const [step] = steps.value.splice(from, 1)
  steps.value.splice(target, 0, step)
  splitOutputs.value.forEach((output, index) => {
    const landingKey = landingKeys[index]
    output.landing_position = landingKey ? steps.value.findIndex((candidate) => candidate.key === landingKey) : null
  })
  steps.value.forEach((item) => { item.connectedAfter = false })
  selectedKey.value = step.key
  previewing.value = false
  error.value = '节点顺序已调整，请重新确认并建立相邻连线。'
}

function connectDownstream(value: boolean) {
  if (!selected.value || selectedIndex.value >= steps.value.length - 1) return
  selected.value.connectedAfter = value
  previewing.value = false
  error.value = ''
}

function validate(): boolean {
  if (!form.name.trim()) { error.value = '请填写线路名称'; return false }
  if (steps.value.length < 2) { error.value = '关系图模式至少需要两个节点'; return false }
  if (steps.value.some((step) => !step.label.trim() && !step.endpoint_id && !step.host_id)) { error.value = '每个节点都需要名称或资产引用'; return false }
  if (splitOutputs.value.some((output) => !output.label.trim() && !output.endpoint_id && !output.host_id)) { error.value = '每个分流出口都需要名称或资产引用'; return false }
  if (splitOutputs.value.length && !form.split_mode) { error.value = '添加分流出口后必须选择分流模式'; return false }
  if (steps.value.slice(0, -1).some((step) => !step.connectedAfter)) { error.value = '存在尚未建立的相邻节点连线'; return false }
  error.value = ''
  return true
}

function preview() {
  if (!validate()) return
  previewing.value = true
}

function payload(): BusinessRoutePayload {
  return {
    name: form.name.trim(),
    status: form.status,
    expires_on: form.expires_on || null,
    tags: form.tags.split(/[,，]/).map((value) => value.trim()).filter(Boolean),
    source: form.source.trim(),
    split_mode: form.split_mode || null,
    notes: form.notes.trim(),
    extra: {},
    person_ids: form.person_ids,
    new_person_names: form.new_person_names.split(/[,，\n]/).map((value) => value.trim()).filter(Boolean),
    steps: steps.value.map(({ key: _key, connectedAfter: _connectedAfter, ...step }) => ({
      ...step,
      label: step.label.trim(),
      port: typeof step.port === 'number' && Number.isFinite(step.port) ? step.port : null,
    })),
    split_outputs: splitOutputs.value.map(({ key: _key, ...output }) => ({
      ...output,
      label: output.label.trim(),
      port: typeof output.port === 'number' && Number.isFinite(output.port) ? output.port : null,
    })),
  }
}

async function save() {
  if (!previewing.value || !validate()) return
  saving.value = true
  try {
    const saved = await post<BusinessRoute>('/api/business-routes', payload())
    emit('saved', saved)
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '关系图线路保存失败'
    previewing.value = false
  } finally {
    saving.value = false
  }
}

watch([form, steps, splitOutputs], () => { previewing.value = false }, { deep: true })
onMounted(async () => {
  try {
    [people.value, endpoints.value, panels.value] = await Promise.all([
      api<Person[]>('/api/persons'), api<Endpoint[]>('/api/endpoints'), api<Panel[]>('/api/panels'),
    ])
  } catch (caught) { error.value = caught instanceof Error ? caught.message : '资产选项加载失败' }
})
</script>

<template>
  <div class="route-graph-backdrop" role="presentation" @click.self="emit('cancel')">
    <section class="route-graph-modal route-graph-create-modal" role="dialog" aria-modal="true" aria-label="关系图创建线路">
      <header><div><span><Network :size="17" /></span><div><h2>关系图创建线路</h2><p>{{ pathPreview }}</p></div></div><div><button class="button secondary small" type="button" @click="emit('back')">返回方式选择</button><button class="icon-button" type="button" title="关闭" aria-label="关闭" @click="emit('cancel')"><X :size="18" /></button></div></header>
      <div class="graph-create-toolbar" aria-label="添加线路节点"><div><span>添加节点</span><button v-for="role in roleOptions" :key="role.value" type="button" @click="addStep(role.value)"><Plus :size="13" />{{ role.label }}</button></div><div v-if="steps.length" class="graph-create-steps" aria-label="当前线路步骤"><button v-for="(step, index) in steps" :key="step.key" type="button" :class="{ active: selectedKey === step.key }" :aria-label="`选择节点 ${step.label || index + 1}`" @click="selectedKey = step.key"><b>{{ index + 1 }}</b>{{ step.label || roleLabels[step.role] }}</button></div></div>
      <div class="route-graph-workspace">
        <GraphView v-if="graphNodes.length" :nodes="graphNodes" :edges="graphEdges" :focus-id="selected?.key || graphNodes[0].id" @select="selectNode" />
        <div v-else class="graph-create-empty"><Network :size="28" /><strong>从顶部添加第一个节点</strong><span>建议按前置、IX、落地的基础转发顺序建立。</span></div>
        <aside class="route-graph-inspector graph-create-inspector">
          <template v-if="previewing">
            <section class="graph-create-preview"><span class="role-badge">保存前预览</span><h3>{{ form.name }}</h3><p>{{ pathPreview }}</p><dl><div><dt>节点</dt><dd>{{ graphNodes.length }}</dd></div><div><dt>连线</dt><dd>{{ graphEdges.length }}</dd></div><div><dt>状态</dt><dd>{{ form.status === 'active' ? '使用中' : form.status === 'standby' ? '备用' : '停用' }}</dd></div><div v-if="form.expires_on"><dt>到期</dt><dd>{{ form.expires_on }}</dd></div></dl><button class="button primary wide" type="button" :disabled="saving" @click="save"><Save :size="15" />{{ saving ? '正在保存…' : '确认创建线路' }}</button><button class="button secondary wide" type="button" :disabled="saving" @click="previewing = false">返回修改</button></section>
          </template>
          <template v-else>
            <section class="graph-route-meta"><strong>业务线路信息</strong><label><span>线路名称 *</span><input v-model="form.name" placeholder="例如：示例用户甲 · 示例出口 A" /></label><div><label><span>状态</span><select v-model="form.status"><option value="active">使用中</option><option value="standby">备用</option><option value="inactive">停用</option></select></label><label><span>到期时间</span><input v-model="form.expires_on" type="date" /></label></div><label><span>标签</span><input v-model="form.tags" placeholder="逗号分隔" /></label><label><span>来源</span><input v-model="form.source" /></label><label><span>线路备注</span><textarea v-model="form.notes"></textarea></label><div v-if="people.length" class="graph-person-picker"><span>使用者</span><label v-for="person in people" :key="person.id"><input v-model="form.person_ids" type="checkbox" :value="person.id" />{{ person.name }}</label></div><label><span>快速新增使用者</span><input v-model="form.new_person_names" placeholder="多个名称用逗号分隔" /></label></section>
            <section class="graph-route-meta graph-split-config"><div class="graph-split-heading"><strong>分流配置</strong><button class="button secondary small" type="button" @click="addOutput"><Plus :size="13" />添加出口</button></div><label><span>分流模式</span><select v-model="form.split_mode"><option value="">未配置</option><option value="ai">AI 分流</option><option value="full_proxy">全流量分流（链式代理）</option></select></label><p v-if="!splitOutputs.length" class="split-config-empty">分流出口独立于基础链路。</p><article v-for="(output, outputIndex) in splitOutputs" :key="output.key" class="graph-split-output"><header><strong>分流出口 {{ outputIndex + 1 }}</strong><button type="button" title="删除分流出口" @click="splitOutputs.splice(outputIndex, 1)"><Trash2 :size="13" /></button></header><label v-if="steps.some((step) => step.role === 'landing')"><span>归属落地入口</span><select v-model.number="output.landing_position"><option :value="null">未指定</option><option v-for="(step, stepIndex) in steps" v-show="step.role === 'landing'" :key="step.key" :value="stepIndex">{{ step.label || `落地节点 ${stepIndex + 1}` }}</option></select></label><label><span>引用已有端口（可选）</span><select :value="output.endpoint_id || ''" @change="chooseOutputEndpoint(output, ($event.target as HTMLSelectElement).value)"><option value="">不引用</option><option v-for="endpoint in endpoints" :key="endpoint.id" :value="endpoint.id">{{ endpoint.host_name }}{{ endpoint.port == null ? '' : `:${endpoint.port}` }}</option></select></label><label><span>出口名称 *</span><input v-model="output.label" /></label><label><span>IP / 地址</span><input v-model="output.address" /></label><label><span>域名</span><input v-model="output.domain" /></label><label><span>端口</span><input v-model.number="output.port" type="number" min="1" max="65535" /></label><label><span>协议 / 转发类型</span><input v-model="output.protocol_type" placeholder="可自由填写" /></label><label><span>传输方式</span><select v-model="output.transport"><option :value="null">未记录</option><option value="TCP">TCP</option><option value="TCP+UDP">TCP+UDP</option></select></label><label><span>来源面板</span><input v-model="output.panel_name" list="graph-panel-suggestions" placeholder="可自由填写" /></label><label><span>别名</span><input v-model="output.aliases" /></label><label><span>备注</span><textarea v-model="output.notes"></textarea></label></article></section>

            <section v-if="selected" class="graph-builder-node"><div class="inspector-title-row"><span class="role-badge">{{ roleLabels[selected.role] }}</span><div><button type="button" :disabled="selectedIndex <= 0" title="上移节点" @click="moveSelected(-1)"><ArrowUp :size="14" /></button><button type="button" :disabled="selectedIndex >= steps.length - 1" title="下移节点" @click="moveSelected(1)"><ArrowDown :size="14" /></button><button class="danger-icon" type="button" title="删除节点" @click="removeSelected"><Trash2 :size="14" /></button></div></div><label><span>引用已有端口（可选）</span><select :value="selected.endpoint_id || ''" @change="chooseEndpoint(($event.target as HTMLSelectElement).value)"><option value="">不引用，使用线路专属信息</option><option v-for="endpoint in endpoints" :key="endpoint.id" :value="endpoint.id">{{ endpoint.host_name }}{{ endpoint.port == null ? '' : `:${endpoint.port}` }}</option></select></label><label><span>角色</span><select v-model="selected.role"><option v-for="role in roleOptions" :key="role.value" :value="role.value">{{ role.label }}</option></select></label><label><span>名称 *</span><input v-model="selected.label" /></label><label><span>IP / 地址</span><input v-model="selected.address" /></label><label><span>域名</span><input v-model="selected.domain" /></label><label><span>端口</span><input v-model.number="selected.port" type="number" min="1" max="65535" /></label><label><span>协议 / 转发类型</span><input v-model="selected.protocol_type" placeholder="可自由填写" /></label><label><span>传输方式</span><select v-model="selected.transport"><option :value="null">未记录</option><option value="TCP">TCP</option><option value="TCP+UDP">TCP+UDP</option></select></label><label><span>来源面板</span><input v-model="selected.panel_name" list="graph-panel-suggestions" placeholder="可自由填写" /></label><label><span>别名</span><input v-model="selected.aliases" /></label><label><span>备注</span><textarea v-model="selected.notes"></textarea></label><div v-if="selectedIndex < steps.length - 1" class="graph-connect-control"><span>下游：{{ steps[selectedIndex + 1].label || '未命名节点' }}</span><button v-if="!selected.connectedAfter" class="button primary" type="button" @click="connectDownstream(true)"><Link2 :size="14" />建立连线</button><button v-else class="button secondary" type="button" @click="connectDownstream(false)"><Link2Off :size="14" />删除连线</button></div></section>
            <section v-else class="graph-builder-placeholder"><strong>选择或添加节点</strong><span>节点属性会在这里编辑。</span></section>
            <p v-if="error" class="form-error">{{ error }}</p>
            <button class="button primary wide graph-preview-button" type="button" @click="preview"><Eye :size="15" />预览并检查</button>
          </template>
        </aside>
      </div>
      <datalist id="graph-panel-suggestions"><option v-for="panel in panels" :key="panel.id" :value="panel.name" /></datalist>
    </section>
  </div>
</template>
