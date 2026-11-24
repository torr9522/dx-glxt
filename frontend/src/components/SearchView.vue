<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ArrowDownToLine, ArrowUpFromLine, Box, Database, GitFork, Network, Route, Search, Share2, Users, X } from 'lucide-vue-next'
import { api } from '../api'
import type { SearchContext, SearchResult } from '../types'
import GraphView from './GraphView.vue'
import RelationTree from './RelationTree.vue'

const query = ref('18080')
const loading = ref(false)
const error = ref('')
const result = ref<SearchResult | null>(null)
const stats = ref<Record<string, number>>({})
const graphContext = ref<SearchContext | null>(null)

const suggestions = ['18080', '示例交换点 B', '示例出口 A', '示例用户甲', '自有面板 A']
const endpointMatchCount = computed(() => result.value?.matches.filter((item) => item.type === 'endpoint').length || 0)

async function runSearch(value = query.value) {
  query.value = value
  if (!query.value.trim()) return
  loading.value = true
  error.value = ''
  try {
    result.value = await api<SearchResult>(`/api/search?q=${encodeURIComponent(query.value.trim())}`)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '查询失败'
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  stats.value = await api<Record<string, number>>('/api/stats')
  await runSearch()
})
</script>

<template>
  <section class="search-view">
    <header class="view-header">
      <div><p class="kicker">RELATIONSHIP SEARCH</p><h1>搜索一次，看清整条线路</h1><p>输入端口、IP、服务器、IX、面板、线路或使用者。</p></div>
      <span class="private-pill"><span></span> 私人数据库</span>
    </header>

    <form class="search-panel" @submit.prevent="runSearch()">
      <Search :size="21" />
      <input v-model="query" type="search" autocomplete="off" placeholder="例如 18080、示例交换点 B、示例出口 A、示例用户甲" aria-label="关系搜索" />
      <button class="button primary" type="submit" :disabled="loading">{{ loading ? '查询中…' : '查询关系' }}</button>
    </form>
    <div class="suggestion-row"><span>快速查询</span><button v-for="item in suggestions" :key="item" type="button" @click="runSearch(item)">{{ item }}</button></div>

    <div class="stats-grid">
      <article><span class="stat-icon green"><Box :size="17" /></span><div><strong>{{ stats.hosts || 0 }}</strong><span>服务器资产</span></div></article>
      <article><span class="stat-icon blue"><Network :size="17" /></span><div><strong>{{ stats.endpoints || 0 }}</strong><span>独立端口</span></div></article>
      <article><span class="stat-icon amber"><GitFork :size="17" /></span><div><strong>{{ stats.connections || 0 }}</strong><span>转发关系</span></div></article>
      <article><span class="stat-icon mauve"><Route :size="17" /></span><div><strong>{{ stats.routes || 0 }}</strong><span>确认线路</span></div></article>
    </div>

    <div v-if="error" class="notice error-notice">{{ error }}</div>
    <div v-if="result" class="result-area">
      <div class="result-heading">
        <div><h2>“{{ result.query }}” 的查询结果</h2><p>命中 {{ result.matches.length }} 条记录，定位 {{ result.contexts.length }} 个独立端口<span v-if="endpointMatchCount">，其中 {{ endpointMatchCount }} 个端口直接匹配</span>。</p></div>
        <span v-if="result.truncated" class="limit-badge">结果超过 {{ result.max_contexts }} 个端口，已明确限制</span>
      </div>

      <div v-if="result.matches.length" class="match-strip">
        <span v-for="match in result.matches.slice(0, 12)" :key="`${match.type}-${match.id}`"><b>{{ match.type === 'endpoint' ? '端口' : match.type === 'panel' ? '面板' : match.type === 'route' ? '线路' : match.type === 'person' ? '使用者' : '关系' }}</b>{{ match.label }}</span>
      </div>

      <div v-if="result.contexts.length" class="context-list">
        <article v-for="(context, index) in result.contexts" :key="context.focus.id" class="context-card" :class="{ 'direct-match': result.matches.some((m) => m.type === 'endpoint' && m.id === context.focus.id) }">
          <header class="context-header">
            <div class="context-index">{{ String(index + 1).padStart(2, '0') }}</div>
            <div class="context-title">
              <div class="context-tags"><span>{{ context.focus.host?.role === 'ix' ? 'IX 中转' : context.focus.host?.role === 'entry' ? '前置' : context.focus.host?.role === 'landing' ? '落地' : context.focus.host?.role === 'exit' ? '出口' : '端口' }}</span><span v-if="context.focus.is_demo" class="demo-badge">DEMO</span></div>
              <h3>{{ context.focus.host?.name }} <b>:{{ context.focus.port }}</b></h3>
              <p>{{ context.focus.host?.address || '未记录地址' }} · {{ context.focus.protocol.replace('_', '+').toUpperCase() }} · {{ context.focus.purpose || '未记录用途' }}</p>
            </div>
            <div class="context-actions">
              <span v-if="context.focus.panel" class="panel-chip">{{ context.focus.panel.name }}</span>
              <button class="icon-text-button" type="button" @click="graphContext = context"><Share2 :size="15" /> 关系图</button>
            </div>
          </header>

          <div v-if="context.assignments.length" class="assignment-bar">
            <Users :size="15" /><strong>相关使用者</strong>
            <span v-for="assignment in context.assignments" :key="assignment.id">{{ assignment.person.name }}<small v-if="assignment.route">{{ assignment.route.name }}</small></span>
          </div>

          <div class="relation-columns">
            <section>
              <header><ArrowUpFromLine :size="16" /><div><strong>上游来源</strong><span>反向追踪到入口</span></div></header>
              <RelationTree :node="context.upstream" direction="upstream" :is-root="true" />
            </section>
            <section>
              <header><ArrowDownToLine :size="16" /><div><strong>下游去向</strong><span>展开落地与最终出口</span></div></header>
              <RelationTree :node="context.downstream" direction="downstream" :is-root="true" />
            </section>
          </div>
          <div v-if="context.limits.upstream_truncated || context.limits.downstream_truncated || context.limits.graph_truncated" class="limit-message">路径数量或深度达到安全限制（最多 {{ context.limits.max_paths }} 条、{{ context.limits.max_depth }} 层），未静默继续展开。</div>
        </article>
      </div>
      <div v-else class="empty-state"><span><Database :size="24" /></span><strong>没有找到关联端口</strong><p>检查关键词，或在数据管理中录入资产与关系。</p></div>
    </div>

    <div v-if="graphContext" class="drawer-backdrop" @click.self="graphContext = null">
      <aside class="graph-drawer">
        <header><div><p class="kicker">AUXILIARY GRAPH</p><h2>{{ graphContext.focus.host?.name }}:{{ graphContext.focus.port }}</h2><p>辅助关系图只渲染当前端口的关联子图，不加载整个网络。</p></div><button class="icon-button" type="button" aria-label="关闭关系图" title="关闭" @click="graphContext = null"><X :size="19" /></button></header>
        <GraphView :nodes="graphContext.graph.nodes" :edges="graphContext.graph.edges" :focus-id="graphContext.focus.id" />
        <footer><span><i class="legend-dot entry"></i>前置</span><span><i class="legend-dot ix"></i>IX</span><span><i class="legend-dot landing"></i>落地</span><span><i class="legend-dot exit"></i>出口</span></footer>
      </aside>
    </div>
  </section>
</template>
