<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, Link2, Plus, Trash2 } from 'lucide-vue-next'
import { api, post, put } from '../api'
import type { BusinessRoute, BusinessRoutePayload, BusinessRouteStepInput, Endpoint, Panel, Person } from '../types'

const props = withDefaults(defineProps<{ route?: BusinessRoute | null; previewRequired?: boolean }>(), { previewRequired: false })
const emit = defineEmits<{ saved: [route: BusinessRoute]; cancel: [] }>()

type EditorStep = BusinessRouteStepInput & { key: string }
const roles = [
  { value: 'entry', label: '前置' },
  { value: 'ix', label: 'IX' },
  { value: 'landing', label: '落地' },
  { value: 'exit', label: '分流出口' },
  { value: 'other', label: '其他节点' },
] as const
const people = ref<Person[]>([])
const endpoints = ref<Endpoint[]>([])
const panels = ref<Panel[]>([])
const saving = ref(false)
const loadingAssets = ref(true)
const error = ref('')
const previewing = ref(false)
const addRole = ref<BusinessRouteStepInput['role']>('ix')
let keyIndex = 0

function blankStep(role: BusinessRouteStepInput['role'] = 'entry'): EditorStep {
  return { key: `step-${++keyIndex}`, role, label: '', host_id: null, endpoint_id: null, address: '', domain: '', port: null, protocol: null, panel_id: null, aliases: '', notes: '' }
}

const form = reactive({
  name: props.route?.name || '',
  status: props.route?.status || 'active',
  expires_on: props.route?.expires_on || '',
  tags: props.route?.tags.join(', ') || '',
  source: props.route?.source || '',
  split_mode: props.route?.split_mode || '',
  notes: props.route?.notes || '',
  person_ids: props.route?.people.map((person) => person.id) || [] as string[],
  new_person_names: '',
  steps: props.route?.steps.map((step) => ({
    key: step.id,
    role: step.role,
    label: step.label,
    host_id: step.host_id || null,
    endpoint_id: step.endpoint_id || null,
    address: step.address,
    domain: step.domain,
    port: step.port,
    protocol: step.protocol,
    panel_id: step.panel_id || null,
    aliases: step.aliases,
    notes: step.notes,
  })) || [blankStep()],
  extra: Object.entries(props.route?.extra || {}).map(([name, value]) => ({ key: `extra-${++keyIndex}`, name, value })),
})

const pathPreview = computed(() => form.steps.map((step) => step.label.trim()).filter(Boolean).join(' → ') || '填写节点后显示线路概要')
const peoplePreview = computed(() => [
  ...people.value.filter((person) => form.person_ids.includes(person.id)).map((person) => person.name),
  ...form.new_person_names.split(/[,，\n]/).map((value) => value.trim()).filter(Boolean),
].join('、') || '未分配')

function addStep() { form.steps.push(blankStep(addRole.value)) }
function removeStep(index: number) { if (form.steps.length > 1) form.steps.splice(index, 1) }
function moveStep(index: number, offset: number) {
  const target = index + offset
  if (target < 0 || target >= form.steps.length) return
  const [step] = form.steps.splice(index, 1)
  form.steps.splice(target, 0, step)
}
function addExtra() { form.extra.push({ key: `extra-${++keyIndex}`, name: '', value: '' }) }

function chooseEndpoint(step: EditorStep, endpointId: string) {
  step.endpoint_id = endpointId || null
  if (!endpointId) { step.host_id = null; return }
  const endpoint = endpoints.value.find((item) => item.id === endpointId)
  if (!endpoint) return
  step.host_id = endpoint.host_id || null
  step.label = endpoint.host_name || step.label
  step.port = endpoint.port
  step.protocol = endpoint.protocol as BusinessRouteStepInput['protocol']
  step.panel_id = endpoint.panel_id || null
}

function payload(): BusinessRoutePayload {
  return {
    name: form.name.trim(),
    status: form.status as BusinessRoute['status'],
    expires_on: form.expires_on || null,
    tags: form.tags.split(/[,，]/).map((value) => value.trim()).filter(Boolean),
    source: form.source.trim(),
    split_mode: (form.split_mode || null) as BusinessRoute['split_mode'],
    notes: form.notes.trim(),
    extra: Object.fromEntries(form.extra.map((item) => [item.name.trim(), item.value.trim()]).filter(([name, value]) => name && value)),
    person_ids: form.person_ids,
    new_person_names: form.new_person_names.split(/[,，\n]/).map((value) => value.trim()).filter(Boolean),
    steps: form.steps.map(({ key: _key, ...step }) => ({
      ...step,
      label: step.label.trim(),
      port: typeof step.port === 'number' && Number.isFinite(step.port) ? step.port : null,
    })),
  }
}

async function save() {
  error.value = ''
  if (!form.name.trim()) { error.value = '请填写线路名称'; return }
  if (form.steps.some((step) => !step.label.trim() && !step.endpoint_id && !step.host_id)) { error.value = '每个线路步骤都需要名称或资产引用'; return }
  if (!props.route && props.previewRequired && !previewing.value) {
    previewing.value = true
    return
  }
  saving.value = true
  try {
    const saved = props.route
      ? await put<BusinessRoute>(`/api/business-routes/${props.route.id}`, payload())
      : await post<BusinessRoute>('/api/business-routes', payload())
    emit('saved', saved)
  } catch (caught) { error.value = caught instanceof Error ? caught.message : '保存失败' }
  finally { saving.value = false }
}

onMounted(async () => {
  try {
    [people.value, endpoints.value, panels.value] = await Promise.all([
      api<Person[]>('/api/persons'), api<Endpoint[]>('/api/endpoints'), api<Panel[]>('/api/panels'),
    ])
  } catch (caught) { error.value = caught instanceof Error ? caught.message : '资产选项加载失败' }
  finally { loadingAssets.value = false }
})
watch(form, () => { previewing.value = false }, { deep: true })
</script>

<template>
  <form class="business-editor" @submit.prevent="save">
    <section class="editor-section">
      <header><div><strong>线路概要</strong><span>业务信息只属于当前这条线路</span></div></header>
      <div class="form-grid route-meta-grid">
        <label><span>线路名称 *</span><input v-model="form.name" maxlength="180" placeholder="例如：示例用户甲 · 示例出口 A" /></label>
        <label><span>状态</span><select v-model="form.status"><option value="active">使用中</option><option value="standby">备用</option><option value="inactive">停用</option></select></label>
        <label><span>到期时间</span><input v-model="form.expires_on" type="date" /></label>
        <label><span>标签</span><input v-model="form.tags" placeholder="多个标签用逗号分隔" /></label>
        <label><span>来源面板 / 来源</span><input v-model="form.source" placeholder="有信息时填写" /></label>
        <label><span>分流模式</span><select v-model="form.split_mode"><option value="">未记录</option><option value="ai">AI 分流</option><option value="full_proxy">全流量分流（链式代理）</option></select></label>
      </div>
      <label><span>线路备注</span><textarea v-model="form.notes" placeholder="只记录当前业务线路的说明"></textarea></label>
    </section>

    <section class="editor-section">
      <header><div><strong>使用者</strong><span>同一路径的不同业务记录可以分别关联使用者</span></div></header>
      <div v-if="people.length" class="person-picker">
        <label v-for="person in people" :key="person.id"><input v-model="form.person_ids" type="checkbox" :value="person.id" /><span>{{ person.name }}</span></label>
      </div>
      <label><span>快速新增使用者</span><input v-model="form.new_person_names" placeholder="输入新名称，多个名称用逗号分隔" /></label>
    </section>

    <section class="editor-section route-step-editor">
      <header><div><strong>完整链路</strong><span>{{ pathPreview }}</span></div><div class="add-step-control"><select v-model="addRole"><option v-for="role in roles" :key="role.value" :value="role.value">{{ role.label }}</option></select><button class="button secondary small" type="button" @click="addStep"><Plus :size="14" />添加</button></div></header>
      <article v-for="(step, index) in form.steps" :key="step.key" class="step-editor-card">
        <div class="step-editor-head"><b>{{ index + 1 }}</b><select v-model="step.role"><option v-for="role in roles" :key="role.value" :value="role.value">{{ role.label }}</option></select><div><button type="button" :disabled="index === 0" title="上移" @click="moveStep(index, -1)"><ArrowUp :size="14" /></button><button type="button" :disabled="index === form.steps.length - 1" title="下移" @click="moveStep(index, 1)"><ArrowDown :size="14" /></button><button type="button" :disabled="form.steps.length === 1" title="删除步骤" @click="removeStep(index)"><Trash2 :size="14" /></button></div></div>
        <label class="asset-select"><span><Link2 :size="12" />引用已有端口（可选）</span><select :value="step.endpoint_id || ''" :disabled="loadingAssets" @change="chooseEndpoint(step, ($event.target as HTMLSelectElement).value)"><option value="">不引用，保存线路专属信息</option><option v-for="endpoint in endpoints" :key="endpoint.id" :value="endpoint.id">{{ endpoint.host_name }}{{ endpoint.port == null ? '' : `:${endpoint.port}` }}</option></select></label>
        <div class="form-grid step-fields">
          <label><span>名称 *</span><input v-model="step.label" placeholder="服务器、IX 或出口名称" /></label>
          <label><span>IP / 地址</span><input v-model="step.address" placeholder="可选" /></label>
          <label><span>域名</span><input v-model="step.domain" placeholder="可选" /></label>
          <label><span>端口</span><input v-model.number="step.port" type="number" min="1" max="65535" placeholder="IX 内部端口可留空" /></label>
          <label><span>协议</span><select v-model="step.protocol"><option :value="null">未记录</option><option value="tcp">TCP</option><option value="udp">UDP</option><option value="tcp_udp">TCP + UDP</option></select></label>
          <label><span>来源面板</span><select v-model="step.panel_id"><option :value="null">未关联</option><option v-for="panel in panels" :key="panel.id" :value="panel.id">{{ panel.name }}</option></select></label>
          <label><span>别名</span><input v-model="step.aliases" placeholder="多个别名可用逗号分隔" /></label>
          <label><span>节点备注</span><input v-model="step.notes" placeholder="可选" /></label>
        </div>
      </article>
    </section>

    <section class="editor-section">
      <header><div><strong>自定义补充信息</strong><span>有值才会展示和参与搜索</span></div><button class="button secondary small" type="button" @click="addExtra"><Plus :size="14" />添加字段</button></header>
      <div v-if="form.extra.length" class="extra-editor">
        <div v-for="(item, index) in form.extra" :key="item.key"><input v-model="item.name" placeholder="字段名称" /><input v-model="item.value" placeholder="字段内容" /><button type="button" title="删除字段" @click="form.extra.splice(index, 1)"><Trash2 :size="14" /></button></div>
      </div>
    </section>

    <section v-if="previewing" class="route-form-preview" aria-label="线路创建预览"><header><div><strong>保存前预览</strong><span>确认业务信息和步骤顺序</span></div></header><h3>{{ form.name }}</h3><p>{{ pathPreview }}</p><dl><div><dt>使用者</dt><dd>{{ peoplePreview }}</dd></div><div><dt>状态</dt><dd>{{ form.status === 'active' ? '使用中' : form.status === 'standby' ? '备用' : '停用' }}</dd></div><div v-if="form.expires_on"><dt>到期</dt><dd>{{ form.expires_on }}</dd></div><div v-if="form.split_mode"><dt>分流</dt><dd>{{ form.split_mode === 'ai' ? 'AI 分流' : '全流量分流（链式代理）' }}</dd></div></dl></section>
    <p v-if="error" class="form-error">{{ error }}</p>
    <footer class="editor-actions"><button class="button secondary" type="button" :disabled="saving" @click="emit('cancel')">取消</button><button class="button primary" type="submit" :disabled="saving">{{ saving ? '正在保存…' : !route && previewRequired ? previewing ? '确认创建线路' : '预览线路' : '保存线路' }}</button></footer>
  </form>
</template>
