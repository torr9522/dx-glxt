<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-vue-next'
import { post } from '../api'
import type { Endpoint, Host, Panel, Person } from '../types'

const props = defineProps<{ endpoints: Endpoint[]; hosts: Host[]; panels: Panel[]; persons: Person[] }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const step = ref(0)
const saving = ref(false)
const error = ref('')
const form = reactive({
  name: '', panel_id: '', person_id: '', notes: '', split_mode: '',
  entry: { mode: 'existing', endpoint_id: '', host_name: '', address: '', port: '', protocol: '', purpose: '' },
  ix: { enabled: false, mode: 'existing', endpoint_id: '', host_name: '', address: '', port: '', protocol: '', purpose: '' },
  landing: { mode: 'existing', endpoint_id: '', host_name: '', address: '', port: '', protocol: '', purpose: '' },
  exit: { enabled: false, mode: 'existing', endpoint_id: '', host_name: '', address: '', port: '', protocol: '', purpose: '' },
})
const steps = ['基本信息', '前置与 IX', '落地与出口', '检查并保存']
const roleEndpoints = (role: string) => props.endpoints.filter((item) => item.host?.role === role || props.hosts.find((host) => host.id === item.host_id)?.role === role)
const endpointLabel = (id: string) => {
  const item = props.endpoints.find((value) => value.id === id)
  if (!item) return '未选择'
  return `${item.host_name || item.host?.name || '未命名'}${item.port == null ? '' : `:${item.port}`}`
}
const nodeLabel = (node: typeof form.entry, optional = false) => {
  if (optional && 'enabled' in node && !node.enabled) return '已跳过'
  return node.mode === 'existing' ? endpointLabel(node.endpoint_id) : `${node.host_name || '未填写资产'}${node.port === '' ? '' : `:${node.port}`}`
}
const canContinue = computed(() => {
  if (step.value === 0) return Boolean(form.name.trim())
  if (step.value === 1) return Boolean(form.entry.mode === 'existing' ? form.entry.endpoint_id : form.entry.host_name.trim() && form.entry.port)
  if (step.value === 2) return Boolean(form.landing.mode === 'existing' ? form.landing.endpoint_id : form.landing.host_name.trim() && form.landing.port)
  return true
})

function nodePayload(node: typeof form.entry) {
  if (node.mode === 'existing') return { endpoint_id: node.endpoint_id }
  return {
    host_name: node.host_name.trim(), address: node.address.trim(),
    port: node.port === '' ? null : Number(node.port), protocol: node.protocol || null, purpose: node.purpose.trim(),
  }
}
async function submit() {
  saving.value = true; error.value = ''
  try {
    await post('/api/wizard/routes', {
      name: form.name.trim(), panel_id: form.panel_id || null, person_id: form.person_id || null,
      notes: form.notes.trim(), split_mode: form.split_mode || null,
      entry: nodePayload(form.entry),
      ix: form.ix.enabled ? nodePayload(form.ix) : null,
      landing: nodePayload(form.landing),
      exit: form.exit.enabled ? nodePayload(form.exit) : null,
    })
    emit('saved')
  } catch (reason) { error.value = reason instanceof Error ? reason.message : '线路保存失败' }
  finally { saving.value = false }
}
</script>

<template>
  <div class="modal-backdrop" @click.self="$emit('close')">
    <form class="data-modal wizard-modal" @submit.prevent="step < 3 ? step++ : submit()">
      <header><div><p class="kicker">GUIDED ROUTE CREATION</p><h2>建立线路</h2></div><button class="icon-button" type="button" aria-label="关闭" title="关闭" @click="$emit('close')"><X :size="18" /></button></header>
      <div class="wizard-progress"><span v-for="(label, index) in steps" :key="label" :class="{ active: index === step, done: index < step }"><b>{{ index < step ? '✓' : index + 1 }}</b>{{ label }}</span></div>
      <div class="form-body wizard-body">
        <template v-if="step === 0">
          <label><span>线路名称 *</span><input v-model="form.name" required autofocus /></label>
          <div class="form-grid"><label><span>来源面板</span><select v-model="form.panel_id"><option value="">不指定</option><option v-for="item in panels" :key="item.id" :value="item.id">{{ item.name }}</option></select></label><label><span>使用者</span><select v-model="form.person_id"><option value="">暂不分配</option><option v-for="item in persons" :key="item.id" :value="item.id">{{ item.name }}</option></select></label></div>
          <label><span>线路备注</span><textarea v-model="form.notes"></textarea></label>
        </template>

        <template v-else-if="step === 1">
          <section class="wizard-node"><header><strong>前置入口 *</strong><div class="segmented"><button type="button" :class="{ active: form.entry.mode === 'existing' }" @click="form.entry.mode = 'existing'">选择已有</button><button type="button" :class="{ active: form.entry.mode === 'new' }" @click="form.entry.mode = 'new'">创建新的</button></div></header><select v-if="form.entry.mode === 'existing'" v-model="form.entry.endpoint_id" required><option value="">选择前置 Endpoint</option><option v-for="item in roleEndpoints('entry')" :key="item.id" :value="item.id">{{ endpointLabel(item.id) }}</option></select><div v-else class="node-fields"><input v-model="form.entry.host_name" placeholder="前置服务器名称 *" /><input v-model="form.entry.address" placeholder="IP / 域名（选填）" /><input v-model="form.entry.port" type="number" min="1" max="65535" placeholder="入口端口 *" /><select v-model="form.entry.protocol"><option value="">协议未填写</option><option value="tcp">TCP</option><option value="udp">UDP</option><option value="tcp_udp">TCP + UDP</option></select></div></section>
          <section class="wizard-node"><header><label class="toggle-row"><input v-model="form.ix.enabled" type="checkbox" /><span>经过 IX / 中转（可跳过）</span></label><div v-if="form.ix.enabled" class="segmented"><button type="button" :class="{ active: form.ix.mode === 'existing' }" @click="form.ix.mode = 'existing'">选择已有</button><button type="button" :class="{ active: form.ix.mode === 'new' }" @click="form.ix.mode = 'new'">创建新的</button></div></header><template v-if="form.ix.enabled"><select v-if="form.ix.mode === 'existing'" v-model="form.ix.endpoint_id"><option value="">选择 IX Endpoint</option><option v-for="item in roleEndpoints('ix')" :key="item.id" :value="item.id">{{ endpointLabel(item.id) }}</option></select><div v-else class="node-fields"><input v-model="form.ix.host_name" placeholder="IX 名称 *" /><input v-model="form.ix.address" placeholder="IP / 域名（选填）" /><input v-model="form.ix.port" type="number" min="1" max="65535" placeholder="内部端口（选填）" /><select v-model="form.ix.protocol"><option value="">协议未填写</option><option value="tcp">TCP</option><option value="udp">UDP</option><option value="tcp_udp">TCP + UDP</option></select></div></template></section>
        </template>

        <template v-else-if="step === 2">
          <section class="wizard-node"><header><strong>落地入口 *</strong><div class="segmented"><button type="button" :class="{ active: form.landing.mode === 'existing' }" @click="form.landing.mode = 'existing'">选择已有</button><button type="button" :class="{ active: form.landing.mode === 'new' }" @click="form.landing.mode = 'new'">创建新的</button></div></header><select v-if="form.landing.mode === 'existing'" v-model="form.landing.endpoint_id" required><option value="">选择落地 Endpoint</option><option v-for="item in roleEndpoints('landing')" :key="item.id" :value="item.id">{{ endpointLabel(item.id) }}</option></select><div v-else class="node-fields"><input v-model="form.landing.host_name" placeholder="落地服务器名称 *" /><input v-model="form.landing.address" placeholder="IP / 域名（选填）" /><input v-model="form.landing.port" type="number" min="1" max="65535" placeholder="落地入口端口 *" /><select v-model="form.landing.protocol"><option value="">协议未填写</option><option value="tcp">TCP</option><option value="udp">UDP</option><option value="tcp_udp">TCP + UDP</option></select></div><label><span>分流模式</span><select v-model="form.split_mode"><option value="">未指定</option><option value="ai">AI 分流</option><option value="full_proxy">全流量分流（链式代理）</option></select></label></section>
          <section class="wizard-node"><header><label class="toggle-row"><input v-model="form.exit.enabled" type="checkbox" /><span>连接分流出口（可跳过）</span></label><div v-if="form.exit.enabled" class="segmented"><button type="button" :class="{ active: form.exit.mode === 'existing' }" @click="form.exit.mode = 'existing'">选择已有</button><button type="button" :class="{ active: form.exit.mode === 'new' }" @click="form.exit.mode = 'new'">创建新的</button></div></header><template v-if="form.exit.enabled"><select v-if="form.exit.mode === 'existing'" v-model="form.exit.endpoint_id"><option value="">选择出口 Endpoint</option><option v-for="item in roleEndpoints('exit')" :key="item.id" :value="item.id">{{ endpointLabel(item.id) }}</option></select><div v-else class="node-fields"><input v-model="form.exit.host_name" placeholder="出口名称 *" /><input v-model="form.exit.address" placeholder="IP / 域名（选填）" /><input v-model="form.exit.port" type="number" min="1" max="65535" placeholder="出口端口 *" /><select v-model="form.exit.protocol"><option value="">协议未填写</option><option value="tcp">TCP</option><option value="udp">UDP</option><option value="tcp_udp">TCP + UDP</option></select></div></template></section>
        </template>

        <template v-else>
          <div class="route-preview"><h3>{{ form.name }}</h3><div class="preview-path"><span><small>前置</small>{{ nodeLabel(form.entry) }}</span><i>→</i><span v-if="form.ix.enabled"><small>IX / 中转</small>{{ nodeLabel(form.ix, true) }}</span><i v-if="form.ix.enabled">→</i><span><small>落地</small>{{ nodeLabel(form.landing) }}</span><i v-if="form.exit.enabled">→</i><span v-if="form.exit.enabled"><small>出口</small>{{ nodeLabel(form.exit, true) }}</span></div><dl><div v-if="form.split_mode"><dt>分流</dt><dd>{{ form.split_mode === 'ai' ? 'AI 分流' : '全流量分流（链式代理）' }}</dd></div><div v-if="form.panel_id"><dt>面板</dt><dd>{{ panels.find(item => item.id === form.panel_id)?.name }}</dd></div><div v-if="form.person_id"><dt>使用者</dt><dd>{{ persons.find(item => item.id === form.person_id)?.name }}</dd></div></dl><p>保存后会创建缺少的资产、Endpoint 和有向连接；已有记录会复用，不会复制资产。</p></div>
        </template>
        <div v-if="error" class="form-error">{{ error }}</div>
      </div>
      <footer><button class="button secondary" type="button" :disabled="step === 0 || saving" @click="step--"><ArrowLeft :size="15" /> 上一步</button><button v-if="step < 3" class="button primary" type="submit" :disabled="!canContinue">下一步 <ArrowRight :size="15" /></button><button v-else class="button primary" type="submit" :disabled="saving"><Check :size="15" /> {{ saving ? '保存中…' : '确认建立线路' }}</button></footer>
    </form>
  </div>
</template>
