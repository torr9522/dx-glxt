<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { AlertCircle, Archive, ArchiveX, ChevronDown, Database, LogOut, Network, ReceiptText, RotateCcw, Route as RouteIcon, ShieldCheck } from '@lucide/vue'
import { api, isCancelledRequest, post, setCsrfToken } from './api'
import { parseAuthState } from './contracts'
import type { AuthState } from './types'
import AuthView from './components/AuthView.vue'

const auth = ref<AuthState | null>(null)
const initialization = ref<'initializing' | 'ready' | 'error'>('initializing')
const initializationError = ref('')
const authNotice = ref('')
const route = useRoute()
const router = useRouter()
let initializationController: AbortController | null = null
const lineNavItems = [
  { key: 'routes' as const, label: '线路总览', icon: RouteIcon },
  { key: 'manage' as const, label: '数据管理', icon: Database },
]
const lineOpen = ref(true)
const accountingOpen = ref(route.name === 'accounting' || route.name === 'accounting-expired')
function lineActive() { return route.name === 'routes' || route.name === 'manage' }
function accountingActive() { return route.name === 'accounting' || route.name === 'accounting-expired' }
watch(() => route.name, (name) => {
  if (name === 'routes' || name === 'manage') lineOpen.value = true
  if (name === 'accounting' || name === 'accounting-expired') accountingOpen.value = true
})
function authenticated(state: AuthState) { auth.value = state; authNotice.value = ''; setCsrfToken(state.csrf_token) }
async function logout() { await post('/api/auth/logout'); auth.value = { setup_required: false, authenticated: false }; setCsrfToken(''); await router.replace({ name: 'routes' }) }

async function restoreAuthentication() {
  initializationController?.abort()
  const controller = new AbortController()
  initializationController = controller
  initialization.value = 'initializing'
  initializationError.value = ''
  try {
    auth.value = await api<AuthState>('/api/auth/status', { signal: controller.signal, parse: parseAuthState })
    setCsrfToken(auth.value.csrf_token)
    initialization.value = 'ready'
  } catch (reason) {
    if (isCancelledRequest(reason)) return
    initializationError.value = reason instanceof Error ? reason.message : '无法恢复登录状态'
    initialization.value = 'error'
  }
}

function requireAuthentication(event: Event) {
  const detail = event instanceof CustomEvent && typeof event.detail === 'string' ? event.detail : '登录状态已失效'
  auth.value = { setup_required: false, authenticated: false }
  authNotice.value = detail
  setCsrfToken('')
  initialization.value = 'ready'
  void router.replace({ name: 'routes' })
}

onMounted(() => {
  window.addEventListener('dx-glxt:auth-required', requireAuthentication)
  void restoreAuthentication()
})
onUnmounted(() => {
  initializationController?.abort()
  window.removeEventListener('dx-glxt:auth-required', requireAuthentication)
})
</script>

<template>
  <div v-if="initialization === 'initializing'" class="boot-screen"><span class="brand-mark"><Network :size="22" /></span><p>正在打开私人线路库…</p></div>
  <div v-else-if="initialization === 'error'" class="boot-screen boot-error" role="alert"><span><AlertCircle :size="22" /></span><strong>无法打开私人线路库</strong><p>{{ initializationError }}</p><button class="button primary" type="button" @click="restoreAuthentication"><RotateCcw :size="15" />重试</button></div>
  <AuthView v-else-if="!auth?.authenticated" :setup-required="Boolean(auth?.setup_required)" :initial-error="authNotice" @authenticated="authenticated" />
  <div v-else class="app-shell">
    <aside class="sidebar">
      <div class="brand-lockup"><span class="brand-mark"><Network :size="20" /></span><div><strong>DX-GLXT</strong><small>私人线路关系库</small></div></div>
      <nav class="system-nav">
        <section :class="{ active: lineActive() }">
          <button class="nav-system-heading" type="button" :aria-expanded="lineOpen" @click="lineOpen = !lineOpen"><Network :size="17" /><span>线路系统</span><ChevronDown :size="14" /></button>
          <div v-show="lineOpen" class="nav-system-children"><RouterLink v-for="item in lineNavItems" :key="item.key" :to="{ name: item.key }" :class="{ active: route.name === item.key }"><component :is="item.icon" :size="16" /><span>{{ item.label }}</span></RouterLink></div>
        </section>
        <section :class="{ active: accountingActive() }">
          <button class="nav-system-heading" type="button" :aria-expanded="accountingOpen" @click="accountingOpen = !accountingOpen"><ReceiptText :size="17" /><span>记账系统</span><ChevronDown :size="14" /></button>
          <div v-show="accountingOpen" class="nav-system-children"><RouterLink :to="{ name: 'accounting' }" :class="{ active: route.name === 'accounting' }"><Database :size="16" /><span>资源总览</span></RouterLink><RouterLink :to="{ name: 'accounting-expired' }" :class="{ active: route.name === 'accounting-expired' }"><ArchiveX :size="16" /><span>过期资源</span></RouterLink></div>
        </section>
        <RouterLink class="nav-global-link" :to="{ name: 'backup' }" :class="{ active: route.name === 'backup' }"><Archive :size="17" /><span>备份恢复</span></RouterLink>
      </nav>
      <div class="sidebar-note"><ShieldCheck :size="15" /><p><strong>仅手工维护</strong><span>不接入面板或运行核心</span></p></div>
      <div class="account-block"><span>{{ auth.username?.slice(0, 1).toUpperCase() }}</span><div><strong>{{ auth.username }}</strong><small>管理员</small></div><button type="button" aria-label="退出登录" title="退出登录" @click="logout"><LogOut :size="16" /></button></div>
    </aside>
    <main class="main-content">
      <RouterView v-slot="{ Component }"><KeepAlive><component :is="Component" /></KeepAlive></RouterView>
    </main>
    <nav class="mobile-nav">
      <RouterLink :to="{ name: 'routes' }" :class="{ active: route.name === 'routes' }"><RouteIcon :size="18" /><span>线路</span></RouterLink>
      <RouterLink :to="{ name: 'manage' }" :class="{ active: route.name === 'manage' }"><Database :size="18" /><span>数据</span></RouterLink>
      <RouterLink :to="{ name: 'accounting' }" :class="{ active: accountingActive() }"><ReceiptText :size="18" /><span>记账</span></RouterLink>
      <RouterLink :to="{ name: 'backup' }" :class="{ active: route.name === 'backup' }"><Archive :size="18" /><span>备份</span></RouterLink>
    </nav>
  </div>
</template>
