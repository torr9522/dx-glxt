<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CircleAlert } from 'lucide-vue-next'
import { useIpIdentities } from '../ipIdentities'

const props = defineProps<{ address: string; normalizedIp?: string | null }>()
const { identityFor, loadIpIdentities } = useIpIdentities()
const identity = computed(() => identityFor(props.address, props.normalizedIp))
const open = ref(false)
const trigger = ref<HTMLButtonElement | null>(null)
const tooltipId = `ip-identity-${Math.random().toString(36).slice(2)}`
const position = ref({ left: 0, top: 0 })

function updatePosition() {
  if (!trigger.value) return
  const rect = trigger.value.getBoundingClientRect()
  position.value = {
    left: Math.min(window.innerWidth - 118, Math.max(118, rect.left + rect.width / 2)),
    top: rect.bottom + 8,
  }
}

function show() {
  if (!identity.value) return
  open.value = true
  void nextTick(updatePosition)
}
function showFromHover() { if (window.matchMedia('(hover: hover)').matches) show() }

function hide() { open.value = false }
function toggle(event: MouseEvent) {
  event.stopPropagation()
  if (open.value) hide()
  else show()
}
function onPointerDown(event: PointerEvent) {
  if (trigger.value?.contains(event.target as Node)) return
  hide()
}
function onKeydown(event: KeyboardEvent) { if (event.key === 'Escape') hide() }
function bindOpenListeners() {
  document.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('resize', updatePosition)
  window.addEventListener('scroll', updatePosition, true)
  window.addEventListener('keydown', onKeydown)
}
function unbindOpenListeners() {
  document.removeEventListener('pointerdown', onPointerDown)
  window.removeEventListener('resize', updatePosition)
  window.removeEventListener('scroll', updatePosition, true)
  window.removeEventListener('keydown', onKeydown)
}

watch(identity, (value) => { if (!value) hide() })
watch(open, (value) => {
  unbindOpenListeners()
  if (value) bindOpenListeners()
})
onMounted(() => {
  void loadIpIdentities().catch(() => undefined)
})
onBeforeUnmount(unbindOpenListeners)
</script>

<template>
  <span v-if="identity" class="ip-identity-hint" @mouseenter="showFromHover" @mouseleave="hide">
    <button ref="trigger" type="button" class="ip-identity-trigger" :aria-label="`查看 IP 身份：${address}`" :aria-expanded="open" :aria-describedby="open ? tooltipId : undefined" @click="toggle" @blur="hide">
      <CircleAlert :size="13" />
    </button>
    <Teleport to="body">
      <div v-if="open" :id="tooltipId" class="ip-identity-tooltip" role="tooltip" :style="{ left: `${position.left}px`, top: `${position.top}px` }">
        <span>服务器名称</span><strong>{{ identity.server_name }}</strong>
        <span>IP</span><b>{{ identity.ip_address }}</b>
      </div>
    </Teleport>
  </span>
</template>
