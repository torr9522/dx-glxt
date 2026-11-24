<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import cytoscape, { type Core } from 'cytoscape'
import dagre from 'cytoscape-dagre'
import type { Connection, Endpoint } from '../types'

cytoscape.use(dagre)
const props = defineProps<{ nodes: Endpoint[]; edges: Connection[]; focusId: string }>()
const container = ref<HTMLElement | null>(null)
let cy: Core | null = null

const roleColors: Record<string, string> = { entry: '#2e6751', ix: '#4d75a3', landing: '#9b6b3d', exit: '#8c5574', other: '#6e7772' }

function renderGraph() {
  if (!container.value) return
  cy?.destroy()
  cy = cytoscape({
    container: container.value,
    elements: [
      ...props.nodes.map((node) => ({ data: { id: node.id, label: `${node.host?.name}\n:${node.port}`, color: roleColors[node.host?.role || 'other'], focus: node.id === props.focusId ? 'yes' : 'no' } })),
      ...props.edges.map((edge) => ({ data: { id: edge.id, source: edge.upstream_endpoint_id, target: edge.downstream_endpoint_id, label: edge.verification_status === 'verified' ? '' : '待核实' } })),
    ],
    style: [
      { selector: 'node', style: { 'background-color': 'data(color)', label: 'data(label)', color: '#26332e', 'font-size': '10px', 'text-wrap': 'wrap', 'text-max-width': '100px', 'text-valign': 'bottom', 'text-margin-y': '7px', width: '28px', height: '28px', 'border-width': '3px', 'border-color': '#fff', 'shadow-blur': '10px', 'shadow-opacity': .12, 'shadow-color': '#15231e' } },
      { selector: 'node[focus = "yes"]', style: { width: '40px', height: '40px', 'border-color': '#b9d85e', 'border-width': '5px' } },
      { selector: 'edge', style: { width: '1.6px', 'line-color': '#aebbb5', 'target-arrow-color': '#71847b', 'target-arrow-shape': 'triangle', 'curve-style': 'bezier', label: 'data(label)', 'font-size': '8px', color: '#b06043', 'text-background-color': '#fff', 'text-background-opacity': 1, 'text-background-padding': '2px' } },
    ] as cytoscape.Stylesheet[],
    layout: { name: 'dagre', rankDir: 'LR', nodeSep: 40, rankSep: 80, padding: 30 } as cytoscape.LayoutOptions,
    minZoom: .35,
    maxZoom: 2,
  })
}

onMounted(renderGraph)
watch(() => [props.nodes, props.edges, props.focusId], renderGraph, { deep: true })
onBeforeUnmount(() => cy?.destroy())
</script>

<template><div ref="container" class="graph-canvas" role="img" aria-label="端口关系图"></div></template>
