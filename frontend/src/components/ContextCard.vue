<script setup lang="ts">
import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, Share2, Users } from 'lucide-vue-next'
import type { SearchContext } from '../types'
import RelationTree from './RelationTree.vue'

const props = defineProps<{ context: SearchContext; direct: boolean; expanded: boolean }>()
defineEmits<{ toggle: []; graph: [] }>()

const roleLabel = (role?: string) => ({ entry: '前置', ix: 'IX 中转', landing: '落地', exit: '出口', other: '端口' }[role || 'other'] || '端口')
const endpointMeta = () => [
  props.context.focus.host?.address,
  props.context.focus.protocol?.replace('_', '+').toUpperCase(),
  props.context.focus.purpose,
  props.context.focus.split_mode === 'ai' ? 'AI 分流' : props.context.focus.split_mode === 'full_proxy' ? '全流量分流' : '',
].filter(Boolean).join(' · ')
const directAssignments = () => props.context.assignments.filter((item) => item.direct)
const relatedAssignments = () => props.context.assignments.filter((item) => !item.direct)
</script>

<template>
  <article class="context-card" :class="{ 'direct-match': direct }">
    <header class="context-header">
      <div class="context-title">
        <div class="context-tags"><span>{{ roleLabel(context.focus.host?.role) }}</span><span v-if="direct" class="direct-badge">直接命中</span><span v-if="context.focus.is_demo" class="demo-badge">DEMO</span></div>
        <h3>{{ context.focus.host?.name }}<b v-if="context.focus.port != null">:{{ context.focus.port }}</b></h3>
        <p v-if="endpointMeta()">{{ endpointMeta() }}</p>
      </div>
      <div class="context-actions"><span v-if="context.focus.panel" class="panel-chip">{{ context.focus.panel.name }}</span><button class="icon-text-button" type="button" @click="$emit('graph')"><Share2 :size="15" /> 关系图</button><button class="icon-text-button expand-button" type="button" :aria-expanded="expanded" @click="$emit('toggle')"><ChevronDown :size="15" /> {{ expanded ? '收起关系' : '展开关系' }}</button></div>
    </header>

    <template v-if="expanded">
      <div v-if="directAssignments().length" class="assignment-bar direct-assignments"><Users :size="15" /><strong>直接分配</strong><span v-for="assignment in directAssignments()" :key="assignment.id">{{ assignment.person.name }}<small v-if="assignment.route">{{ assignment.route.name }}</small></span></div>
      <div v-if="relatedAssignments().length" class="assignment-bar related-assignments"><Users :size="15" /><strong>关联线路使用者</strong><span v-for="assignment in relatedAssignments()" :key="assignment.id">{{ assignment.person.name }}<small v-if="assignment.route">{{ assignment.route.name }}</small></span></div>
      <div class="relation-columns">
        <section><header><ArrowUpFromLine :size="16" /><div><strong>上游来源</strong><span>反向追踪到入口</span></div></header><RelationTree :node="context.upstream" direction="upstream" :is-root="true" /></section>
        <section><header><ArrowDownToLine :size="16" /><div><strong>下游去向</strong><span>展开落地与最终出口</span></div></header><RelationTree :node="context.downstream" direction="downstream" :is-root="true" /></section>
      </div>
      <div v-if="context.limits.upstream_truncated || context.limits.downstream_truncated || context.limits.graph_truncated" class="limit-message">路径数量或深度达到安全限制（最多 {{ context.limits.max_paths }} 条、{{ context.limits.max_depth }} 层），未静默继续展开。</div>
    </template>
  </article>
</template>
