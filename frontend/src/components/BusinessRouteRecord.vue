<script setup lang="ts">
import { CalendarDays, ChevronDown, Edit3, Network, Trash2, UserRound } from 'lucide-vue-next'
import type { BusinessRoute } from '../types'
import IpIdentityHint from './IpIdentityHint.vue'

defineProps<{
  route: BusinessRoute
  expanded: boolean
  hits?: Array<{ field: string; value: string; step_id: string | null }>
}>()
const emit = defineEmits<{
  toggle: []
  edit: []
  delete: []
  graph: []
}>()

const statusLabels = { active: '使用中', standby: '备用', inactive: '停用' }
const splitLabels = { ai: 'AI 分流', full_proxy: '全流量分流（链式代理）' }
function dateLabel(value: string | null) { return value || '未记录' }
</script>

<template>
  <article class="business-route-record" :class="{ expanded }" :data-route-id="route.id">
    <button class="route-summary-row" type="button" :aria-expanded="expanded" @click="emit('toggle')">
      <span class="route-name-cell"><ChevronDown :size="15" /><span><strong>{{ route.name }}</strong><small v-if="route.is_demo">DEMO</small></span></span>
      <span class="route-path-cell" :title="route.path_summary">{{ route.path_summary || '尚未记录完整链路' }}</span>
      <span class="route-exit-cell">{{ route.split_outputs.map((output) => output.label).filter(Boolean).join('、') || '未记录' }}</span>
      <span class="route-people-cell">{{ route.people.map((person) => person.name).join('、') || '未分配' }}</span>
      <span class="route-expiry-cell">{{ dateLabel(route.expires_on) }}</span>
      <span><i class="route-status" :class="`status-${route.status}`">{{ statusLabels[route.status] }}</i></span>
    </button>

    <div v-if="hits?.length" class="route-hit-row"><span>命中</span><b v-for="hit in hits" :key="`${hit.field}-${hit.value}`">{{ hit.field }} · {{ hit.value }}</b></div>

    <div v-if="expanded" class="route-expanded">
      <div class="route-detail-toolbar"><div><strong>完整线路</strong><span>按实际业务顺序展示，空字段已隐藏</span></div><div><button class="button secondary small" type="button" @click="emit('graph')"><Network :size="14" />关系图</button><button class="button secondary small" type="button" @click="emit('edit')"><Edit3 :size="14" />编辑</button><button class="button danger small" type="button" @click="emit('delete')"><Trash2 :size="14" />删除</button></div></div>
      <div class="ordered-route-path">
          <template v-for="(step, index) in route.steps" :key="step.id">
            <section class="route-step" :class="`role-${step.role}`">
              <header><b>{{ index + 1 }}</b><span>{{ step.role_label }}</span><small v-if="step.asset_linked">已引用资产</small></header>
              <h3>{{ step.label }}</h3>
              <dl>
                <div v-if="step.address"><dt>IP / 地址</dt><dd class="ip-address-value"><span>{{ step.address }}</span><IpIdentityHint :address="step.address" :normalized-ip="step.normalized_ip" /></dd></div>
                <div v-if="step.domain"><dt>域名</dt><dd>{{ step.domain }}</dd></div>
                <div v-if="step.port != null"><dt>端口</dt><dd>{{ step.port }}</dd></div>
                <div v-if="step.protocol_type"><dt>协议 / 转发类型</dt><dd>{{ step.protocol_type }}</dd></div>
                <div v-if="step.transport"><dt>传输方式</dt><dd>{{ step.transport }}</dd></div>
                <div v-if="step.panel_name"><dt>来源面板</dt><dd>{{ step.panel_name }}</dd></div>
                <div v-if="step.aliases"><dt>别名</dt><dd>{{ step.aliases }}</dd></div>
                <div v-if="step.notes"><dt>备注</dt><dd>{{ step.notes }}</dd></div>
              </dl>
            </section>
            <span v-if="index < route.steps.length - 1" class="path-arrow">↓</span>
          </template>
      </div>
      <section v-if="route.split_outputs.length" class="route-split-summary">
        <header><strong>分流配置</strong><span>{{ route.split_mode ? splitLabels[route.split_mode] : '未记录模式' }}</span></header>
        <div>
          <article v-for="output in route.split_outputs" :key="output.id">
            <strong>{{ output.label }}</strong>
            <span v-if="output.address" class="ip-address-value"><span>{{ output.address }}{{ output.port == null ? '' : `:${output.port}` }}</span><IpIdentityHint :address="output.address" :normalized-ip="output.normalized_ip" /></span>
            <span v-else-if="output.domain">{{ output.domain }}{{ output.port == null ? '' : `:${output.port}` }}</span>
            <span v-else-if="output.port != null">端口 {{ output.port }}</span>
            <small v-if="output.protocol_type">协议 / 转发类型：{{ output.protocol_type }}</small>
            <small v-if="output.transport">传输方式：{{ output.transport }}</small>
            <small v-if="output.panel_name">来源面板：{{ output.panel_name }}</small>
            <small v-if="output.notes">备注：{{ output.notes }}</small>
            <small v-if="output.landing_position != null">归属：{{ route.steps[output.landing_position]?.label || '未指定落地' }}</small>
          </article>
        </div>
      </section>
        <div class="route-business-details">
          <div v-if="route.people.length"><UserRound :size="15" /><span><small>使用者</small><strong>{{ route.people.map((person) => person.name).join('、') }}</strong></span></div>
          <div v-if="route.expires_on"><CalendarDays :size="15" /><span><small>到期时间</small><strong>{{ route.expires_on }}</strong></span></div>
          <div v-if="route.split_mode"><Network :size="15" /><span><small>分流模式</small><strong>{{ splitLabels[route.split_mode] }}</strong></span></div>
          <div v-if="route.source"><span><small>来源</small><strong>{{ route.source }}</strong></span></div>
          <div v-if="route.tags.length"><span><small>标签</small><strong>{{ route.tags.join('、') }}</strong></span></div>
          <div v-for="(value, key) in route.extra" :key="key"><span><small>{{ key }}</small><strong>{{ value }}</strong></span></div>
        </div>
      <p v-if="route.notes" class="route-notes">{{ route.notes }}</p>
    </div>
  </article>
</template>
