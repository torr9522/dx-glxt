<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ArrowDown, ArrowUp, Cable, CircleUserRound, Edit3, GitFork, MonitorCog, Network, Plus, Route as RouteIcon, Search, Server, Trash2, X } from 'lucide-vue-next'
import { api, post, put, remove } from '../api'
import type { Assignment, Connection, Endpoint, Host, Panel, Person, Route } from '../types'

type Kind = 'panels' | 'hosts' | 'endpoints' | 'connections' | 'routes' | 'persons' | 'assignments'
const tabs: Array<{ key: Kind; label: string; icon: unknown }> = [
  { key: 'panels', label: '面板', icon: MonitorCog }, { key: 'hosts', label: '服务器', icon: Server }, { key: 'endpoints', label: '端口', icon: Network },
  { key: 'connections', label: '转发关系', icon: GitFork }, { key: 'routes', label: '完整线路', icon: RouteIcon }, { key: 'persons', label: '使用者', icon: CircleUserRound }, { key: 'assignments', label: '使用者分配', icon: Cable },
]
const active = ref<Kind>('hosts')
const panels = ref<Panel[]>([]); const hosts = ref<Host[]>([]); const endpoints = ref<Endpoint[]>([]); const connections = ref<Connection[]>([]); const routes = ref<Route[]>([]); const persons = ref<Person[]>([]); const assignments = ref<Assignment[]>([])
const modalOpen = ref(false); const editingId = ref(''); const error = ref(''); const saving = ref(false); const routeSegments = ref<string[]>([])
const candidatePaths = ref<string[][]>([]); const pathMessage = ref('')
const form = reactive<Record<string, any>>({})

const records = computed<any[]>(() => ({ panels: panels.value, hosts: hosts.value, endpoints: endpoints.value, connections: connections.value, routes: routes.value, persons: persons.value, assignments: assignments.value }[active.value]))
const activeLabel = computed(() => tabs.find((tab) => tab.key === active.value)?.label || '')
const endpointLabel = (id: string) => { const item = endpoints.value.find((value) => value.id === id); return item ? `${item.host_name}:${item.port} · ${item.purpose || item.protocol}` : '未知端口' }
const connectionLabel = (id: string) => { const item = connections.value.find((value) => value.id === id); return item ? `${item.upstream_label} → ${item.downstream_label}` : '未知关系' }

async function refreshAll() {
  [panels.value, hosts.value, endpoints.value, connections.value, routes.value, persons.value, assignments.value] = await Promise.all([
    api<Panel[]>('/api/panels'), api<Host[]>('/api/hosts'), api<Endpoint[]>('/api/endpoints'), api<Connection[]>('/api/connections'), api<Route[]>('/api/routes'), api<Person[]>('/api/persons'), api<Assignment[]>('/api/assignments'),
  ])
}

function defaults(kind: Kind) {
  if (kind === 'panels') return { name: '', software: '', ownership: 'owned', notes: '' }
  if (kind === 'hosts') return { name: '', address: '', region: '', provider: '', aliases: '', role: 'other', notes: '' }
  if (kind === 'endpoints') return { host_id: hosts.value[0]?.id || '', port: '', protocol: 'tcp_udp', purpose: '', service_name: '', panel_id: '', notes: '', status: 'active' }
  if (kind === 'connections') return { upstream_endpoint_id: endpoints.value[0]?.id || '', downstream_endpoint_id: endpoints.value[1]?.id || '', panel_id: '', forward_type: 'port_forward', description: '', verification_status: 'pending' }
  if (kind === 'routes') return { name: '', notes: '', status: 'active' }
  if (kind === 'persons') return { name: '', notes: '' }
  return { person_id: persons.value[0]?.id || '', endpoint_id: endpoints.value[0]?.id || '', route_id: '', notes: '' }
}

function openCreate() { editingId.value = ''; Object.assign(form, defaults(active.value)); routeSegments.value = []; candidatePaths.value = []; pathMessage.value = ''; error.value = ''; modalOpen.value = true }
function openEdit(item: any) {
  editingId.value = item.id
  Object.assign(form, defaults(active.value), JSON.parse(JSON.stringify(item)))
  routeSegments.value = active.value === 'routes' ? [...item.connection_ids] : []
  candidatePaths.value = []; pathMessage.value = ''
  error.value = ''; modalOpen.value = true
}
function closeModal() { modalOpen.value = false; editingId.value = ''; error.value = '' }
function addSegment() { const id = form.next_connection_id; if (id && !routeSegments.value.includes(id)) routeSegments.value.push(id); form.next_connection_id = '' }
function moveSegment(index: number, direction: number) { const next = index + direction; if (next < 0 || next >= routeSegments.value.length) return; [routeSegments.value[index], routeSegments.value[next]] = [routeSegments.value[next], routeSegments.value[index]] }
async function findPossiblePaths() {
  if (!form.path_start || !form.path_end) { pathMessage.value = '请先选择起点和终点端口'; return }
  try {
    const result = await api<{ paths: string[][]; truncated: boolean; max_paths: number }>(`/api/paths?start_endpoint_id=${encodeURIComponent(form.path_start)}&end_endpoint_id=${encodeURIComponent(form.path_end)}`)
    candidatePaths.value = result.paths
    pathMessage.value = result.paths.length ? `找到 ${result.paths.length} 条候选路径${result.truncated ? `，已限制为 ${result.max_paths} 条` : ''}` : '未找到连续路径'
  } catch (reason) { pathMessage.value = reason instanceof Error ? reason.message : '路径查找失败' }
}

async function submit() {
  saving.value = true; error.value = ''
  try {
    const body: Record<string, any> = {}
    const keys: Record<Kind, string[]> = {
      panels: ['name', 'software', 'ownership', 'notes'], hosts: ['name', 'address', 'region', 'provider', 'aliases', 'role', 'notes'], endpoints: ['host_id', 'port', 'protocol', 'purpose', 'service_name', 'panel_id', 'notes', 'status'],
      connections: ['upstream_endpoint_id', 'downstream_endpoint_id', 'panel_id', 'forward_type', 'description', 'verification_status'], routes: ['name', 'notes', 'status'], persons: ['name', 'notes'], assignments: ['person_id', 'endpoint_id', 'route_id', 'notes'],
    }
    keys[active.value].forEach((key) => { body[key] = form[key] })
    if (active.value === 'endpoints') body.port = Number(body.port)
    if (['endpoints', 'connections', 'assignments'].includes(active.value)) {
      for (const key of ['panel_id', 'route_id']) if (key in body && !body[key]) body[key] = null
    }
    if (active.value === 'routes') body.connection_ids = routeSegments.value
    if (editingId.value) await put(`/api/${active.value}/${editingId.value}`, body)
    else await post(`/api/${active.value}`, body)
    await refreshAll(); closeModal()
  } catch (reason) { error.value = reason instanceof Error ? reason.message : '保存失败' } finally { saving.value = false }
}

async function deleteRecord(item: any) {
  if (!confirm(`删除“${item.name || item.upstream_label || item.person_name || item.endpoint_label}”？有关联时系统会拒绝删除。`)) return
  try { await remove(`/api/${active.value}/${item.id}`); await refreshAll() } catch (reason) { alert(reason instanceof Error ? reason.message : '删除失败') }
}

function cellTitle(item: any) {
  if (active.value === 'connections') return item.upstream_label
  if (active.value === 'assignments') return item.person_name
  if (active.value === 'endpoints') return `${item.host_name}:${item.port}`
  return item.name
}
function cellDetail(item: any) {
  if (active.value === 'panels') return `${item.software || '未填软件'} · ${item.ownership === 'owned' ? '自有' : item.ownership === 'shared' ? '拼车' : '第三方'}`
  if (active.value === 'hosts') return `${item.region || '未填地区'} · ${item.address || '未填地址'}`
  if (active.value === 'endpoints') return `${item.protocol.replace('_', '+').toUpperCase()} · ${item.purpose || '未填用途'} · ${item.panel_name || '未关联面板'}`
  if (active.value === 'connections') return `→ ${item.downstream_label} · ${item.verification_status === 'verified' ? '已核实' : item.verification_status === 'inactive' ? '已失效' : '待核实'}`
  if (active.value === 'routes') return item.connection_labels.join(' / ')
  if (active.value === 'persons') return item.notes || '无备注'
  return `${item.endpoint_label} · ${item.route_name || '未关联线路'}`
}

onMounted(refreshAll)
</script>

<template>
  <section>
    <header class="view-header compact"><div><p class="kicker">DATA MANAGEMENT</p><h1>手工建立真实关系</h1><p>先建资产与端口，再登记明确的有向连接；共享服务器不会自动拼接线路。</p></div><button class="button primary" type="button" @click="openCreate"><Plus :size="16" /> 新增{{ activeLabel }}</button></header>
    <div class="manager-layout">
      <nav class="manager-tabs">
        <button v-for="tab in tabs" :key="tab.key" type="button" :class="{ active: active === tab.key }" @click="active = tab.key"><component :is="tab.icon" :size="16" /><span>{{ tab.label }}</span><b>{{ ({ panels: panels.length, hosts: hosts.length, endpoints: endpoints.length, connections: connections.length, routes: routes.length, persons: persons.length, assignments: assignments.length } as Record<Kind, number>)[tab.key] }}</b></button>
      </nav>
      <article class="panel records-panel">
        <header><div><h2>{{ activeLabel }}管理</h2><p>{{ records.length }} 条记录</p></div><button class="icon-text-button" type="button" @click="openCreate"><Plus :size="15" /> 新增</button></header>
        <div v-if="records.length" class="record-table">
          <div v-for="item in records" :key="item.id" class="record-row">
            <div class="record-main"><div><strong>{{ cellTitle(item) }}</strong><span v-if="item.is_demo" class="demo-badge">DEMO</span></div><p>{{ cellDetail(item) }}</p></div>
            <span v-if="active === 'endpoints' || active === 'connections'" class="status-chip" :class="`status-${item.status || item.verification_status}`">{{ item.status === 'active' ? '使用中' : item.status === 'planned' ? '计划中' : item.verification_status === 'verified' ? '已核实' : item.verification_status === 'pending' ? '待核实' : '已失效' }}</span>
            <div class="record-actions"><button type="button" aria-label="编辑" title="编辑" @click="openEdit(item)"><Edit3 :size="15" /></button><button class="danger-icon" type="button" aria-label="删除" title="删除" @click="deleteRecord(item)"><Trash2 :size="15" /></button></div>
          </div>
        </div>
        <div v-else class="empty-state"><span><component :is="tabs.find((tab) => tab.key === active)?.icon" :size="24" /></span><strong>还没有{{ activeLabel }}记录</strong><p>点击“新增{{ activeLabel }}”开始录入。</p></div>
      </article>
    </div>

    <div v-if="modalOpen" class="modal-backdrop" @click.self="closeModal">
      <form class="data-modal" @submit.prevent="submit">
        <header><div><p class="kicker">{{ editingId ? 'EDIT RECORD' : 'NEW RECORD' }}</p><h2>{{ editingId ? '编辑' : '新增' }}{{ activeLabel }}</h2></div><button class="icon-button" type="button" aria-label="关闭" title="关闭" @click="closeModal"><X :size="18" /></button></header>
        <div class="form-body">
          <template v-if="active === 'panels'">
            <label><span>面板名称 *</span><input v-model="form.name" required /></label><label><span>软件名称</span><input v-model="form.software" /></label>
            <label><span>来源类型</span><select v-model="form.ownership"><option value="owned">自有</option><option value="shared">拼车</option><option value="third_party">第三方</option></select></label>
          </template>
          <template v-else-if="active === 'hosts'">
            <label><span>服务器名称 *</span><input v-model="form.name" required /></label>
            <div class="form-grid"><label><span>IP / 域名</span><input v-model="form.address" /></label><label><span>节点角色</span><select v-model="form.role"><option value="entry">前置</option><option value="ix">IX 中转</option><option value="landing">落地</option><option value="exit">出口</option><option value="other">其他</option></select></label></div>
            <div class="form-grid"><label><span>地区</span><input v-model="form.region" /></label><label><span>服务商</span><input v-model="form.provider" /></label></div><label><span>别名（用逗号分隔）</span><input v-model="form.aliases" /></label>
          </template>
          <template v-else-if="active === 'endpoints'">
            <label><span>所属服务器 *</span><select v-model="form.host_id" required><option v-for="item in hosts" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
            <div class="form-grid"><label><span>端口号 *</span><input v-model="form.port" type="number" min="1" max="65535" required /></label><label><span>协议</span><select v-model="form.protocol"><option value="tcp_udp">TCP + UDP</option><option value="tcp">TCP</option><option value="udp">UDP</option></select></label></div>
            <label><span>端口用途</span><input v-model="form.purpose" /></label><div class="form-grid"><label><span>服务名称</span><input v-model="form.service_name" /></label><label><span>所属面板</span><select v-model="form.panel_id"><option value="">无</option><option v-for="item in panels" :key="item.id" :value="item.id">{{ item.name }}</option></select></label></div>
            <label><span>状态</span><select v-model="form.status"><option value="active">使用中</option><option value="planned">计划中</option><option value="inactive">已停用</option></select></label>
          </template>
          <template v-else-if="active === 'connections'">
            <label><span>上游 Endpoint *</span><select v-model="form.upstream_endpoint_id" required><option v-for="item in endpoints" :key="item.id" :value="item.id">{{ item.host_name }}:{{ item.port }} · {{ item.purpose }}</option></select></label>
            <label><span>下游 Endpoint *</span><select v-model="form.downstream_endpoint_id" required><option v-for="item in endpoints" :key="item.id" :value="item.id">{{ item.host_name }}:{{ item.port }} · {{ item.purpose }}</option></select></label>
            <div class="form-grid"><label><span>对应面板</span><select v-model="form.panel_id"><option value="">无</option><option v-for="item in panels" :key="item.id" :value="item.id">{{ item.name }}</option></select></label><label><span>转发类型</span><input v-model="form.forward_type" /></label></div>
            <label><span>核实状态</span><select v-model="form.verification_status"><option value="verified">已核实</option><option value="pending">待核实</option><option value="inactive">已失效</option></select></label><label><span>关系说明</span><textarea v-model="form.description"></textarea></label>
          </template>
          <template v-else-if="active === 'routes'">
            <label><span>线路名称 *</span><input v-model="form.name" required /></label><label><span>状态</span><select v-model="form.status"><option value="active">使用中</option><option value="inactive">已停用</option></select></label>
            <div class="path-finder"><span>自动查找候选路径</span><div class="form-grid"><select v-model="form.path_start"><option value="">选择起点 Endpoint</option><option v-for="item in endpoints" :key="item.id" :value="item.id">{{ endpointLabel(item.id) }}</option></select><select v-model="form.path_end"><option value="">选择终点 Endpoint</option><option v-for="item in endpoints" :key="item.id" :value="item.id">{{ endpointLabel(item.id) }}</option></select></div><button class="button secondary" type="button" @click="findPossiblePaths"><Search :size="14" /> 查找连续路径</button><small v-if="pathMessage">{{ pathMessage }}</small><div v-if="candidatePaths.length" class="candidate-paths"><button v-for="(path, index) in candidatePaths.slice(0, 8)" :key="index" type="button" @click="routeSegments = [...path]"><b>候选 {{ index + 1 }}</b><span>{{ path.map(connectionLabel).join(' / ') }}</span></button></div></div>
            <div class="route-builder"><span>依次添加连续的转发关系 *</span><div class="route-picker"><select v-model="form.next_connection_id"><option value="">选择下一段</option><option v-for="item in connections" :key="item.id" :value="item.id">{{ item.upstream_label }} → {{ item.downstream_label }}</option></select><button class="button secondary" type="button" @click="addSegment"><Plus :size="14" /> 添加</button></div>
              <div class="segment-list"><div v-for="(id, index) in routeSegments" :key="id"><b>{{ index + 1 }}</b><span>{{ connectionLabel(id) }}</span><button type="button" title="上移" @click="moveSegment(index, -1)"><ArrowUp :size="13" /></button><button type="button" title="下移" @click="moveSegment(index, 1)"><ArrowDown :size="13" /></button><button type="button" title="移除" @click="routeSegments.splice(index, 1)"><X :size="13" /></button></div></div>
            </div>
          </template>
          <template v-else-if="active === 'persons'"><label><span>使用者名称 *</span><input v-model="form.name" required /></label></template>
          <template v-else>
            <label><span>使用者 *</span><select v-model="form.person_id" required><option v-for="item in persons" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
            <label><span>具体 Endpoint *</span><select v-model="form.endpoint_id" required><option v-for="item in endpoints" :key="item.id" :value="item.id">{{ endpointLabel(item.id) }}</option></select></label>
            <label><span>确认线路</span><select v-model="form.route_id"><option value="">不绑定线路</option><option v-for="item in routes" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
          </template>
          <label v-if="!['connections'].includes(active)"><span>备注</span><textarea v-model="form.notes"></textarea></label>
          <div v-if="error" class="form-error">{{ error }}</div>
        </div>
        <footer><button class="button secondary" type="button" @click="closeModal">取消</button><button class="button primary" type="submit" :disabled="saving">{{ saving ? '保存中…' : '保存记录' }}</button></footer>
      </form>
    </div>
  </section>
</template>
