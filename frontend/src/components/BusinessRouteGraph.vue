<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { Check, Edit3, Network, X } from 'lucide-vue-next'
import { api, put } from '../api'
import type { BusinessRoute, BusinessRoutePayload, BusinessRouteSplitOutput, BusinessRouteSplitOutputInput, BusinessRouteStep, BusinessRouteStepInput, Connection, Endpoint, Panel } from '../types'
import IpIdentityHint from './IpIdentityHint.vue'
import GraphView from './GraphView.vue'

const props = defineProps<{ route: BusinessRoute }>()
const emit = defineEmits<{ close: []; edit: []; saved: [route: BusinessRoute] }>()
const localRoute = ref(props.route)
const selectedId = ref(props.route.steps[0]?.id || '')
type EditableField = 'asset' | 'role' | 'label' | 'address' | 'domain' | 'port' | 'protocol_type' | 'transport' | 'panel_name' | 'aliases' | 'notes'
const editingField = ref<EditableField | null>(null)
const draftValue = ref('')
const editorControl = ref<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>(null)
const saving = ref(false)
const error = ref('')
const endpoints = ref<Endpoint[]>([])
const panels = ref<Panel[]>([])

const roles = [
  { value: 'entry', label: '前置' },
  { value: 'ix', label: 'IX' },
  { value: 'landing', label: '落地' },
  { value: 'other', label: '其他节点' },
] as const

const selectedStep = computed(() => localRoute.value.steps.find((step) => step.id === selectedId.value) || null)
const selectedOutput = computed(() => localRoute.value.split_outputs.find((output) => output.id === selectedId.value) || null)
const selected = computed(() => selectedStep.value || selectedOutput.value)
const selectedIndex = computed(() => selectedStep.value ? localRoute.value.steps.findIndex((step) => step.id === selectedStep.value?.id) : -1)
const selectedOutputIndex = computed(() => selectedOutput.value ? localRoute.value.split_outputs.findIndex((output) => output.id === selectedOutput.value?.id) : -1)
const selectedRoleLabel = computed(() => selectedStep.value?.role_label || '分流出口')
const selectedGraphFocus = computed(() => selectedOutput.value
  ? `route-graph-output-${selectedOutputIndex.value}`
  : `route-graph-step-${Math.max(selectedIndex.value, 0)}`)
const fieldValue = computed(() => {
  if (!selected.value || !editingField.value) return ''
  if (editingField.value === 'asset') return selected.value.endpoint_id || ''
  const value = (selected.value as unknown as Record<string, unknown>)[editingField.value]
  return value == null ? '' : String(value)
})
const hasUnsavedChange = computed(() => editingField.value !== null && draftValue.value !== fieldValue.value)

const nodes = computed<Endpoint[]>(() => [
  ...localRoute.value.steps.map((step, index) => ({
    id: `route-graph-step-${index}`, host_id: step.host_id || undefined, host_name: step.label,
    normalized_ip: step.normalized_ip, port: step.port, protocol: step.transport, purpose: step.role_label, service_name: '',
    panel_id: step.panel_id, panel_name: step.panel_name, notes: step.notes, status: 'active',
    split_mode: null, is_demo: localRoute.value.is_demo,
    host: { id: step.host_id || step.id, name: step.label, address: step.address || step.domain, region: '', role: step.role },
  })),
  ...localRoute.value.split_outputs.map((output, index) => ({
    id: `route-graph-output-${index}`, host_id: output.host_id || undefined, host_name: output.label,
    normalized_ip: output.normalized_ip, port: output.port, protocol: output.transport, purpose: '分流出口', service_name: '',
    panel_id: output.panel_id, panel_name: output.panel_name, notes: output.notes, status: 'active',
    split_mode: localRoute.value.split_mode, is_demo: localRoute.value.is_demo,
    host: { id: output.host_id || output.id, name: output.label, address: output.address || output.domain, region: '', role: 'exit' },
  })),
])
const edges = computed<Connection[]>(() => [
  ...localRoute.value.steps.slice(0, -1).map((_step, index) => ({
    id: `route-graph-edge-${index}`, upstream_endpoint_id: `route-graph-step-${index}`,
    downstream_endpoint_id: `route-graph-step-${index + 1}`, forward_type: 'route_step', description: '',
    verification_status: 'verified', is_demo: localRoute.value.is_demo,
  })),
  ...localRoute.value.split_outputs.flatMap((output, index) => {
    const landingIndex = output.landing_position ?? [...localRoute.value.steps].map((step) => step.role).lastIndexOf('landing')
    if (landingIndex < 0 || landingIndex >= localRoute.value.steps.length) return []
    return [{
      id: `route-graph-split-edge-${index}`, upstream_endpoint_id: `route-graph-step-${landingIndex}`,
      downstream_endpoint_id: `route-graph-output-${index}`, forward_type: localRoute.value.split_mode || 'split_output',
      description: '分流配置', verification_status: 'verified', is_demo: localRoute.value.is_demo,
    }]
  }),
])

function stepInput(step: BusinessRouteStep): BusinessRouteStepInput {
  return {
    role: step.role, label: step.label, host_id: step.host_id || null, endpoint_id: step.endpoint_id || null,
    address: step.address, domain: step.domain, port: step.port, protocol_type: step.protocol_type,
    transport: step.transport, panel_id: step.panel_id || null, panel_name: step.panel_name,
    aliases: step.aliases, notes: step.notes,
  }
}

function outputInput(output: BusinessRouteSplitOutput): BusinessRouteSplitOutputInput {
  return {
    landing_position: output.landing_position, label: output.label, host_id: output.host_id || null,
    endpoint_id: output.endpoint_id || null, address: output.address, domain: output.domain, port: output.port,
    protocol_type: output.protocol_type, transport: output.transport, panel_id: output.panel_id || null,
    panel_name: output.panel_name, aliases: output.aliases, notes: output.notes,
  }
}

function routePayload(
  steps = localRoute.value.steps.map(stepInput),
  splitOutputs = localRoute.value.split_outputs.map(outputInput),
): BusinessRoutePayload {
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
    split_outputs: splitOutputs,
  }
}

function selectStep(step: BusinessRouteStep | null) {
  if (!step) return
  if (!discardPendingChange()) return
  selectedId.value = step.id
  error.value = ''
}

function selectOutput(output: BusinessRouteSplitOutput | null) {
  if (!output || !discardPendingChange()) return
  selectedId.value = output.id
  error.value = ''
}

function selectNode(endpoint: Endpoint) {
  if (endpoint.id.startsWith('route-graph-output-')) {
    const index = Number(endpoint.id.replace('route-graph-output-', ''))
    selectOutput(Number.isInteger(index) ? localRoute.value.split_outputs[index] || null : null)
  } else {
    const index = Number(endpoint.id.replace('route-graph-step-', ''))
    selectStep(Number.isInteger(index) ? localRoute.value.steps[index] || null : null)
  }
}

function beginFieldEdit(field: EditableField) {
  if (!selected.value || saving.value) return
  if (editingField.value && editingField.value !== field && !discardPendingChange()) return
  editingField.value = field
  draftValue.value = field === 'asset'
    ? selected.value.endpoint_id || ''
    : String((selected.value as unknown as Record<string, unknown>)[field] ?? '')
  error.value = ''
  void nextTick(() => editorControl.value?.focus())
}

function cancelFieldEdit() {
  editingField.value = null
  draftValue.value = ''
  error.value = ''
}

function discardPendingChange(): boolean {
  if (!editingField.value) return true
  if (hasUnsavedChange.value && !window.confirm('当前字段有尚未保存的修改，确认放弃？')) return false
  cancelFieldEdit()
  return true
}

function requestClose() {
  if (!discardPendingChange()) return
  emit('close')
}

function requestWholeRouteEdit() {
  if (!discardPendingChange()) return
  emit('edit')
}

async function persistRoute(payload: BusinessRoutePayload, focus: { type: 'step' | 'output'; index: number }): Promise<BusinessRoute | null> {
  saving.value = true
  error.value = ''
  try {
    const saved = await put<BusinessRoute>(`/api/business-routes/${localRoute.value.id}`, payload)
    localRoute.value = saved
    const values = focus.type === 'step' ? saved.steps : saved.split_outputs
    selectedId.value = values[Math.min(Math.max(focus.index, 0), values.length - 1)]?.id || saved.steps[0]?.id || ''
    editingField.value = null
    draftValue.value = ''
    emit('saved', saved)
    return saved
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '线路节点保存失败'
    return null
  } finally {
    saving.value = false
  }
}

async function saveField() {
  if (!editingField.value || !selected.value) return
  const field = editingField.value
  const draft = String(draftValue.value ?? '')
  const input: BusinessRouteStepInput | BusinessRouteSplitOutputInput = selectedStep.value
    ? stepInput(selectedStep.value)
    : outputInput(selectedOutput.value!)
  if (field === 'label' && !draft.trim() && !input.endpoint_id && !input.host_id) {
    error.value = '节点需要名称或资产引用'
    return
  }
  if (field === 'port') {
    const port = draft.trim() ? Number(draft) : null
    if (port !== null && (!Number.isInteger(port) || port < 1 || port > 65535)) {
      error.value = '端口必须是 1 到 65535 的整数'
      return
    }
    input.port = port
  } else if (field === 'asset') {
    input.endpoint_id = draft || null
    if (!draft) input.host_id = null
    else {
      const endpoint = endpoints.value.find((item) => item.id === draft)
      if (!endpoint) {
        error.value = '选择的共享资产不存在，请重新选择'
        return
      }
      input.host_id = endpoint.host_id || endpoint.host?.id || null
      input.label = endpoint.host_name || endpoint.host?.name || input.label
      input.address = endpoint.host?.address || input.address
      input.port = endpoint.port
      input.transport = endpoint.protocol === 'tcp' ? 'TCP' : endpoint.protocol === 'tcp_udp' ? 'TCP+UDP' : endpoint.protocol
      input.panel_id = endpoint.panel_id || null
      input.panel_name = endpoint.panel_name || ''
      input.aliases = endpoint.host?.aliases || input.aliases
    }
  } else if (field === 'transport') input.transport = draft || null
  else if (field === 'protocol_type') input.protocol_type = draft.trim()
  else if (field === 'panel_name') input.panel_name = draft.trim()
  else if (field === 'role' && selectedStep.value) (input as BusinessRouteStepInput).role = draft as BusinessRouteStepInput['role']
  else (input as unknown as Record<string, unknown>)[field] = field === 'label' ? draft.trim() : draft

  if (selectedStep.value) {
    const steps = localRoute.value.steps.map(stepInput)
    steps[selectedIndex.value] = input as BusinessRouteStepInput
    await persistRoute(routePayload(steps), { type: 'step', index: selectedIndex.value })
  } else {
    const outputs = localRoute.value.split_outputs.map(outputInput)
    outputs[selectedOutputIndex.value] = input as BusinessRouteSplitOutputInput
    await persistRoute(routePayload(undefined, outputs), { type: 'output', index: selectedOutputIndex.value })
  }
}

function onKey(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (editingField.value) cancelFieldEdit()
  else requestClose()
}

watch(() => props.route, (value) => {
  localRoute.value = value
  if (![...value.steps, ...value.split_outputs].some((item) => item.id === selectedId.value)) {
    selectedId.value = value.steps[0]?.id || value.split_outputs[0]?.id || ''
  }
}, { deep: true })

onMounted(async () => {
  window.addEventListener('keydown', onKey)
  try { [endpoints.value, panels.value] = await Promise.all([api<Endpoint[]>('/api/endpoints'), api<Panel[]>('/api/panels')]) }
  catch { /* Existing route snapshots remain editable when asset options cannot load. */ }
})
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="route-graph-backdrop" role="presentation" @click.self="requestClose">
    <section class="route-graph-modal" role="dialog" aria-modal="true" :aria-label="`${localRoute.name} 关系图`">
      <header><div><span><Network :size="17" /></span><div><h2>{{ localRoute.name }}</h2><p>{{ localRoute.path_summary }}</p></div></div><div><button class="button secondary small" type="button" @click="requestWholeRouteEdit"><Edit3 :size="14" />编辑整条线路</button><button class="icon-button" type="button" title="关闭关系图" aria-label="关闭关系图" @click="requestClose"><X :size="18" /></button></div></header>
      <div class="route-graph-workspace">
        <GraphView v-if="nodes.length" :nodes="nodes" :edges="edges" :focus-id="selectedGraphFocus" @select="selectNode" />
        <div v-else class="empty-state"><strong>这条线路还没有步骤</strong></div>
        <aside class="route-graph-inspector">
          <template v-if="selected">
            <div class="inspector-title-row"><button v-if="selectedStep" class="role-badge editable-role" :class="`role-${selectedStep.role}`" type="button" title="点击修改角色" @click="beginFieldEdit('role')">{{ selectedRoleLabel }}</button><span v-else class="role-badge role-exit">分流出口</span><span>点击字段直接修改</span></div>
            <h3><button type="button" title="点击修改名称" @click="beginFieldEdit('label')">{{ selected.label }}</button></h3>
            <dl>
              <div v-if="editingField === 'label'" class="inline-field-row inline-name-editor"><dt>名称</dt><dd class="inline-field-editor"><input ref="editorControl" v-model="draftValue" aria-label="名称" maxlength="180" @keydown.enter.prevent="saveField" /><span><button type="button" :disabled="saving" @click="cancelFieldEdit"><X :size="13" />取消</button><button type="button" :disabled="saving" @click="saveField"><Check :size="13" />保存</button></span></dd></div>
              <div><dt>IP / 地址</dt><dd v-if="editingField === 'address'" class="inline-field-editor"><input ref="editorControl" v-model="draftValue" aria-label="IP / 地址" maxlength="255" @keydown.enter.prevent="saveField" /><span><button type="button" :disabled="saving" @click="cancelFieldEdit"><X :size="13" />取消</button><button type="button" :disabled="saving" @click="saveField"><Check :size="13" />保存</button></span></dd><dd v-else class="ip-editable-value"><button class="editable-field-value" type="button" @click="beginFieldEdit('address')">{{ selected.address || '未记录' }}</button><IpIdentityHint v-if="selected.address" :address="selected.address" :normalized-ip="selected.normalized_ip" /></dd></div>
              <div><dt>域名</dt><dd v-if="editingField === 'domain'" class="inline-field-editor"><input ref="editorControl" v-model="draftValue" aria-label="域名" maxlength="255" @keydown.enter.prevent="saveField" /><span><button type="button" :disabled="saving" @click="cancelFieldEdit"><X :size="13" />取消</button><button type="button" :disabled="saving" @click="saveField"><Check :size="13" />保存</button></span></dd><dd v-else><button class="editable-field-value" type="button" @click="beginFieldEdit('domain')">{{ selected.domain || '未记录' }}</button></dd></div>
              <div><dt>端口</dt><dd v-if="editingField === 'port'" class="inline-field-editor"><input ref="editorControl" v-model="draftValue" aria-label="端口" inputmode="numeric" pattern="[0-9]*" @keydown.enter.prevent="saveField" /><span><button type="button" :disabled="saving" @click="cancelFieldEdit"><X :size="13" />取消</button><button type="button" :disabled="saving" @click="saveField"><Check :size="13" />保存</button></span></dd><dd v-else><button class="editable-field-value" type="button" @click="beginFieldEdit('port')">{{ selected.port ?? '未记录' }}</button></dd></div>
              <div><dt>协议 / 转发类型</dt><dd v-if="editingField === 'protocol_type'" class="inline-field-editor"><input ref="editorControl" v-model="draftValue" aria-label="协议 / 转发类型" maxlength="160" @keydown.enter.prevent="saveField" /><span><button type="button" :disabled="saving" @click="cancelFieldEdit"><X :size="13" />取消</button><button type="button" :disabled="saving" @click="saveField"><Check :size="13" />保存</button></span></dd><dd v-else><button class="editable-field-value" type="button" @click="beginFieldEdit('protocol_type')">{{ selected.protocol_type || '未记录' }}</button></dd></div>
              <div><dt>传输方式</dt><dd v-if="editingField === 'transport'" class="inline-field-editor"><select ref="editorControl" v-model="draftValue" aria-label="传输方式" @keydown.enter.prevent="saveField"><option value="">未记录</option><option value="TCP">TCP</option><option value="TCP+UDP">TCP+UDP</option></select><span><button type="button" :disabled="saving" @click="cancelFieldEdit"><X :size="13" />取消</button><button type="button" :disabled="saving" @click="saveField"><Check :size="13" />保存</button></span></dd><dd v-else><button class="editable-field-value" type="button" @click="beginFieldEdit('transport')">{{ selected.transport || '未记录' }}</button></dd></div>
              <div><dt>面板</dt><dd v-if="editingField === 'panel_name'" class="inline-field-editor"><input ref="editorControl" v-model="draftValue" aria-label="来源面板" list="graph-inspector-panel-suggestions" maxlength="160" @keydown.enter.prevent="saveField" /><span><button type="button" :disabled="saving" @click="cancelFieldEdit"><X :size="13" />取消</button><button type="button" :disabled="saving" @click="saveField"><Check :size="13" />保存</button></span></dd><dd v-else><button class="editable-field-value" type="button" @click="beginFieldEdit('panel_name')">{{ selected.panel_name || '未记录' }}</button></dd></div>
              <div><dt>别名</dt><dd v-if="editingField === 'aliases'" class="inline-field-editor"><input ref="editorControl" v-model="draftValue" aria-label="别名" @keydown.enter.prevent="saveField" /><span><button type="button" :disabled="saving" @click="cancelFieldEdit"><X :size="13" />取消</button><button type="button" :disabled="saving" @click="saveField"><Check :size="13" />保存</button></span></dd><dd v-else><button class="editable-field-value" type="button" @click="beginFieldEdit('aliases')">{{ selected.aliases || '未记录' }}</button></dd></div>
              <div><dt>备注</dt><dd v-if="editingField === 'notes'" class="inline-field-editor"><textarea ref="editorControl" v-model="draftValue" aria-label="备注" @keydown.ctrl.enter.prevent="saveField"></textarea><span><button type="button" :disabled="saving" @click="cancelFieldEdit"><X :size="13" />取消</button><button type="button" :disabled="saving" @click="saveField"><Check :size="13" />保存</button></span></dd><dd v-else><button class="editable-field-value multiline" type="button" @click="beginFieldEdit('notes')">{{ selected.notes || '未记录' }}</button></dd></div>
              <div><dt>资产引用</dt><dd v-if="editingField === 'asset'" class="inline-field-editor"><select ref="editorControl" v-model="draftValue" aria-label="资产引用" @keydown.enter.prevent="saveField"><option value="">不引用，使用线路专属信息</option><option v-for="endpoint in endpoints" :key="endpoint.id" :value="endpoint.id">{{ endpoint.host_name }}{{ endpoint.port == null ? '' : `:${endpoint.port}` }}</option></select><span><button type="button" :disabled="saving" @click="cancelFieldEdit"><X :size="13" />取消</button><button type="button" :disabled="saving" @click="saveField"><Check :size="13" />保存</button></span></dd><dd v-else><button class="editable-field-value" type="button" @click="beginFieldEdit('asset')">{{ selected.asset_linked ? '已引用共享资产' : '线路专属信息' }}</button></dd></div>
              <div v-if="editingField === 'role'" class="inline-field-row"><dt>角色</dt><dd class="inline-field-editor"><select ref="editorControl" v-model="draftValue" aria-label="角色" @keydown.enter.prevent="saveField"><option v-for="role in roles" :key="role.value" :value="role.value">{{ role.label }}</option></select><span><button type="button" :disabled="saving" @click="cancelFieldEdit"><X :size="13" />取消</button><button type="button" :disabled="saving" @click="saveField"><Check :size="13" />保存</button></span></dd></div>
            </dl>
            <p v-if="selected.asset_linked" class="asset-linked"><Network :size="13" />已引用共享资产；这里的修改只保存到当前线路，不影响其他线路或全局资产。</p>
            <p v-if="error" class="form-error inline-field-error">{{ error }}</p>
          </template>
          <div v-else class="empty-state small-empty"><strong>点击节点查看详情</strong></div>
          <datalist id="graph-inspector-panel-suggestions"><option v-for="panel in panels" :key="panel.id" :value="panel.name" /></datalist>
        </aside>
      </div>
    </section>
  </div>
</template>
