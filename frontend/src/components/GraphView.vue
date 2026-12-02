<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import cytoscape, { type Core } from 'cytoscape'
import dagre from 'cytoscape-dagre'
import { Focus, LocateFixed, Minus, Plus, Scan, Workflow } from '@lucide/vue'
import type { Connection, Endpoint } from '../types'
import { useIpIdentities } from '../ipIdentities'

cytoscape.use(dagre)
const props = defineProps<{ nodes: Endpoint[]; edges: Connection[]; focusId: string }>()
const emit = defineEmits<{ select: [endpoint: Endpoint] }>()
const { identities, identityFor, loadIpIdentities } = useIpIdentities()
const container = ref<HTMLElement | null>(null)
const canvasHint = ref<{ endpoint: Endpoint; left: number; top: number } | null>(null)
const canvasIdentity = computed(() => canvasHint.value
  ? identityFor(canvasHint.value.endpoint.host?.address || '', canvasHint.value.endpoint.normalized_ip)
  : null)
let cy: Core | null = null
let resizeObserver: ResizeObserver | null = null
let suppressFocusCenter: string | null = null

function endpointLabelParts(node: Endpoint) {
  const name = (node.host?.name || node.host_name || '').trim()
  const address = (node.host?.address || '').trim()
  const port = node.port == null ? '' : `端口 ${node.port}`
  return { name, address, port }
}

function endpointLabel(node: Endpoint) {
  const { name, address, port } = endpointLabelParts(node)
  return [name, address, port].filter(Boolean).join('\n') || '未命名节点'
}

function endpointDisplayLabel(node: Endpoint) {
  const { name, address, port } = endpointLabelParts(node)
  const lines = [name ? [...name].join('\u200b') : '', address, port].filter(Boolean)
  return lines.join('\n') || [...'未命名节点'].join('\u200b')
}

function showCanvasHint(endpoint: Endpoint, left: number, top: number) {
  if (!identityFor(endpoint.host?.address || '', endpoint.normalized_ip)) return
  const width = container.value?.clientWidth || 0
  canvasHint.value = {
    endpoint,
    left: Math.min(Math.max(left, 118), Math.max(118, width - 118)),
    top: top + 34,
  }
}
function hideCanvasHint() { canvasHint.value = null }
function onDocumentPointerDown(event: PointerEvent) {
  if (!canvasHint.value || container.value?.contains(event.target as Node)) return
  hideCanvasHint()
}

function fitAll() {
  if (!cy) return
  cy.stop(true, false)
  cy.fit(cy.elements(), 36)
}
function centerNode(id: string) {
  if (!cy) return
  const node = cy.getElementById(id)
  if (!node.length) return
  cy.stop(true, false)
  cy.nodes().removeClass('selected')
  node.addClass('selected')
  cy.animate({ center: { eles: node }, duration: 220 })
}
function centerFocus() { centerNode(props.focusId) }
function zoomBy(factor: number) {
  if (!cy) return
  cy.stop(true, false)
  const next = Math.min(cy.maxZoom(), Math.max(cy.minZoom(), cy.zoom() * factor))
  cy.animate({ zoom: { level: next, position: { x: cy.width() / 2, y: cy.height() / 2 } }, duration: 160 })
}
function zoomIn() { zoomBy(1.25) }
function zoomOut() { zoomBy(0.8) }
function resetView() { fitAll() }
function autoLayout() {
  if (!cy) return
  const mobile = window.matchMedia('(max-width: 700px)').matches
  cy.stop(true, false)
  cy.one('layoutstop', () => requestAnimationFrame(fitAll))
  cy.layout({ name: 'dagre', rankDir: mobile ? 'TB' : 'LR', nodeSep: mobile ? 58 : 66, rankSep: mobile ? 100 : 112, padding: 30 } as cytoscape.LayoutOptions).run()
}

function graphIdsMatch() {
  if (!cy) return false
  const nodeIds = new Set(props.nodes.map((node) => node.id))
  const edgeIds = new Set(props.edges.map((edge) => edge.id))
  const currentNodeIds = new Set(cy.nodes().map((node) => node.id()))
  const currentEdgeIds = new Set(cy.edges().map((edge) => edge.id()))
  return cy.nodes().length === nodeIds.size
    && cy.edges().length === edgeIds.size
    && [...currentNodeIds].every((id) => nodeIds.has(id))
    && [...currentEdgeIds].every((id) => edgeIds.has(id))
}

function syncGraphData() {
  if (!cy || !graphIdsMatch()) {
    renderGraph()
    return
  }
  cy.batch(() => {
    for (const endpoint of props.nodes) {
      const node = cy!.getElementById(endpoint.id)
      const parts = endpointLabelParts(endpoint)
      node.data('label', endpointLabel(endpoint))
      node.data('display_label', endpointDisplayLabel(endpoint))
      node.data('address_label', parts.address)
      node.data('port_label', parts.port)
      node.data('purpose', endpoint.purpose)
      node.data('focus', endpoint.id === props.focusId ? 'yes' : 'no')
    }
    for (const connection of props.edges) {
      const edge = cy!.getElementById(connection.id)
      edge.data('label', connection.verification_status === 'verified' ? '' : '待核实')
      edge.data('forward_type', connection.forward_type)
    }
  })
}

function renderGraph() {
  if (!container.value) return
  const mobile = window.matchMedia('(max-width: 700px)').matches
  cy?.destroy()
  cy = cytoscape({
    container: container.value,
    elements: [
      ...props.nodes.map((node) => {
        const parts = endpointLabelParts(node)
        return { data: { id: node.id, label: endpointLabel(node), display_label: endpointDisplayLabel(node), address_label: parts.address, port_label: parts.port, purpose: node.purpose, focus: node.id === props.focusId ? 'yes' : 'no' } }
      }),
      ...props.edges.map((edge) => ({ data: { id: edge.id, source: edge.upstream_endpoint_id, target: edge.downstream_endpoint_id, forward_type: edge.forward_type, label: edge.verification_status === 'verified' ? '' : '待核实' } })),
    ],
    style: [
      { selector: 'node', style: { 'background-color': '#DBEAFE', label: 'data(display_label)', color: '#1E3A5F', 'font-size': '14px', 'text-wrap': 'wrap', 'text-max-width': '150px', 'text-valign': 'bottom', 'text-margin-y': '8px', width: '28px', height: '28px', 'border-width': '3px', 'border-color': '#93C5FD', 'shadow-blur': '10px', 'shadow-opacity': .12, 'shadow-color': '#64748B' } },
      { selector: 'node.hovered', style: { 'background-color': '#EFF6FF', 'border-color': '#60A5FA', 'border-width': '4px' } },
      { selector: 'node[focus = "yes"]', style: { width: '40px', height: '40px', 'border-color': '#60A5FA', 'border-width': '5px' } },
      { selector: 'node.selected', style: { 'background-color': '#2563EB', color: '#FFFFFF', 'border-color': '#1D4ED8', 'border-width': '6px', 'overlay-color': '#2563EB', 'overlay-opacity': .08, 'overlay-padding': '8px', 'text-background-color': '#2563EB', 'text-background-opacity': 1, 'text-background-padding': '2px' } },
      { selector: 'edge', style: { width: '1.6px', 'line-color': '#94A3B8', 'target-arrow-color': '#64748B', 'target-arrow-shape': 'triangle', 'curve-style': 'bezier', label: 'data(label)', 'font-size': '12px', color: '#64748B', 'text-background-color': '#fff', 'text-background-opacity': 1, 'text-background-padding': '2px' } },
    ] as cytoscape.Stylesheet[],
    layout: { name: 'dagre', rankDir: mobile ? 'TB' : 'LR', nodeSep: mobile ? 58 : 66, rankSep: mobile ? 100 : 112, padding: 30 } as cytoscape.LayoutOptions,
    minZoom: .35,
    maxZoom: 2,
    wheelSensitivity: .18,
  })
  cy.on('tap', 'node', (event) => {
    const id = event.target.id()
    const endpoint = props.nodes.find((item) => item.id === id)
    if (!endpoint) return
    cy?.stop(true, false)
    cy?.nodes().removeClass('selected')
    event.target.addClass('selected')
    suppressFocusCenter = id
    emit('select', endpoint)
    const position = event.target.renderedPosition()
    showCanvasHint(endpoint, position.x, position.y)
  })
  cy.on('mouseover', 'node', (event) => {
    if (!window.matchMedia('(hover: hover)').matches) return
    event.target.addClass('hovered')
    const endpoint = props.nodes.find((item) => item.id === event.target.id())
    const position = event.target.renderedPosition()
    if (endpoint) showCanvasHint(endpoint, position.x, position.y)
  })
  cy.on('mouseout', 'node', (event) => {
    if (window.matchMedia('(hover: hover)').matches) {
      event.target.removeClass('hovered')
      hideCanvasHint()
    }
  })
  cy.on('tap', (event) => { if (event.target === cy) hideCanvasHint() })
  cy.on('pan zoom', hideCanvasHint)
  cy.one('layoutstop', () => requestAnimationFrame(fitAll))
}

onMounted(async () => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  renderGraph()
  void loadIpIdentities().catch(() => undefined)
  await nextTick()
  if (container.value) {
    resizeObserver = new ResizeObserver(() => {
      cy?.resize()
      fitAll()
    })
    resizeObserver.observe(container.value)
  }
})
watch(() => [props.nodes, props.edges], syncGraphData, { deep: true })
watch(identities, syncGraphData, { deep: true })
watch(() => props.focusId, (value) => {
  syncGraphData()
  if (value === suppressFocusCenter) {
    suppressFocusCenter = null
    return
  }
  suppressFocusCenter = null
  centerNode(value)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  resizeObserver?.disconnect()
  cy?.destroy()
})

defineExpose({ fitAll, centerNode, centerFocus, zoomIn, zoomOut, resetView, autoLayout })
</script>

<template>
  <div class="graph-frame">
    <div class="graph-toolbar" aria-label="关系图视图控制">
      <button type="button" title="适配全部节点" aria-label="适配全部节点" @click="fitAll"><Scan :size="16" /></button>
      <button type="button" title="回到当前焦点" aria-label="回到当前焦点" @click="centerFocus"><LocateFixed :size="16" /></button>
      <button type="button" title="放大" aria-label="放大" @click="zoomIn"><Plus :size="16" /></button>
      <button type="button" title="缩小" aria-label="缩小" @click="zoomOut"><Minus :size="16" /></button>
      <button type="button" title="重置视图" aria-label="重置视图" @click="resetView"><Focus :size="16" /></button>
      <button type="button" title="自动布局" aria-label="自动布局" @click="autoLayout"><Workflow :size="16" /></button>
    </div>
    <div ref="container" class="graph-canvas" role="img" aria-label="端口关系图" @mouseleave="hideCanvasHint"></div>
    <div v-if="canvasHint && canvasIdentity" class="graph-ip-identity-tooltip" role="tooltip" :style="{ left: `${canvasHint.left}px`, top: `${canvasHint.top}px` }">
      <span>服务器名称</span><strong>{{ canvasIdentity.server_name }}</strong><span>IP</span><b>{{ canvasIdentity.ip_address }}</b>
    </div>
  </div>
</template>
