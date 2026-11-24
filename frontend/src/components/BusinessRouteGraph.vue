<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Edit3, Network, X } from 'lucide-vue-next'
import type { BusinessRoute, BusinessRouteStep, Connection, Endpoint } from '../types'
import GraphView from './GraphView.vue'

const props = defineProps<{ route: BusinessRoute }>()
const emit = defineEmits<{ close: []; edit: [] }>()
const selected = ref<BusinessRouteStep | null>(props.route.steps[0] || null)

const nodes = computed<Endpoint[]>(() => props.route.steps.map((step) => ({
  id: step.id,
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
  is_demo: props.route.is_demo,
  host: { id: step.host_id || step.id, name: step.label, address: step.address || step.domain, region: '', role: step.role },
})))
const edges = computed<Connection[]>(() => props.route.steps.slice(0, -1).map((step, index) => ({
  id: `${props.route.id}-edge-${index}`,
  upstream_endpoint_id: step.id,
  downstream_endpoint_id: props.route.steps[index + 1].id,
  forward_type: 'route_step',
  description: '',
  verification_status: 'verified',
  is_demo: props.route.is_demo,
})))

function selectNode(endpoint: Endpoint) { selected.value = props.route.steps.find((step) => step.id === endpoint.id) || null }
function onKey(event: KeyboardEvent) { if (event.key === 'Escape') emit('close') }
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="route-graph-backdrop" role="presentation" @click.self="emit('close')">
    <section class="route-graph-modal" role="dialog" aria-modal="true" :aria-label="`${route.name} 关系图`">
      <header><div><span><Network :size="17" /></span><div><h2>{{ route.name }}</h2><p>{{ route.path_summary }}</p></div></div><div><button class="button secondary small" type="button" @click="emit('edit')"><Edit3 :size="14" />编辑线路</button><button class="icon-button" type="button" title="关闭关系图" aria-label="关闭关系图" @click="emit('close')"><X :size="18" /></button></div></header>
      <div class="route-graph-workspace">
        <GraphView v-if="nodes.length" :nodes="nodes" :edges="edges" :focus-id="selected?.id || nodes[0].id" @select="selectNode" />
        <div v-else class="empty-state"><strong>这条线路还没有步骤</strong></div>
        <aside class="route-graph-inspector">
          <template v-if="selected">
            <span class="role-badge" :class="`role-${selected.role}`">{{ selected.role_label }}</span>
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
            <p v-if="selected.asset_linked" class="asset-linked"><Network :size="13" />已引用全局资产</p>
          </template>
          <div v-else class="empty-state small-empty"><strong>点击节点查看详情</strong></div>
        </aside>
      </div>
    </section>
  </div>
</template>
