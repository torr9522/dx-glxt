<script setup lang="ts">
import { ChevronRight, GitBranch, Link2, Repeat2, TriangleAlert } from 'lucide-vue-next'
import type { TreeNode } from '../types'

withDefaults(defineProps<{ node: TreeNode; direction?: 'upstream' | 'downstream'; depth?: number; isRoot?: boolean }>(), {
  direction: 'downstream', depth: 0, isRoot: false,
})

const roleLabels: Record<string, string> = { entry: '前置', ix: 'IX', landing: '落地', exit: '出口', other: '其他' }
</script>

<template>
  <div class="tree-branch" :class="{ 'tree-root': isRoot }">
    <details :open="depth < 2 || isRoot">
      <summary>
        <ChevronRight v-if="node.children.length" class="tree-chevron" :size="15" />
        <Link2 v-else :size="14" class="leaf-icon" />
        <span class="node-role">{{ roleLabels[node.endpoint.host?.role || 'other'] }}</span>
        <strong>{{ node.endpoint.host?.name }}<b v-if="node.endpoint.port != null">:{{ node.endpoint.port }}</b></strong>
        <span v-if="node.endpoint.protocol" class="protocol">{{ node.endpoint.protocol.replace('_', '+').toUpperCase() }}</span>
        <span v-if="node.endpoint.is_demo" class="demo-badge">DEMO</span>
        <span v-if="node.shared" class="shared-badge"><Repeat2 :size="11" /> 复用</span>
        <span v-if="node.cycle" class="warning-badge"><TriangleAlert :size="11" /> 环路</span>
      </summary>
      <div v-if="node.endpoint.purpose || node.endpoint.panel" class="node-detail">
        <span>{{ node.endpoint.purpose || '未填写用途' }}</span><span v-if="node.endpoint.panel">{{ node.endpoint.panel.name }}</span>
      </div>
      <div v-if="node.children.length" class="tree-children">
        <div v-for="edge in node.children" :key="`${edge.connection.id}-${edge.node.endpoint.id}`" class="tree-edge">
          <div class="edge-label">
            <GitBranch :size="12" />
            <span>{{ edge.connection.forward_type }}</span>
            <i>·</i><span :class="`verify-${edge.connection.verification_status}`">{{ edge.connection.verification_status === 'verified' ? '已核实' : edge.connection.verification_status === 'inactive' ? '已失效' : '待核实' }}</span>
            <i v-if="edge.connection.panel">·</i><span v-if="edge.connection.panel">{{ edge.connection.panel.name }}</span>
          </div>
          <RelationTree :node="edge.node" :direction="direction" :depth="depth + 1" />
        </div>
      </div>
      <div v-if="node.depth_limited" class="limit-note">达到最大展开深度</div>
    </details>
  </div>
</template>
