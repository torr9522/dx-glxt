<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { Archive, Database, LogOut, Network, Route as RouteIcon, ShieldCheck } from 'lucide-vue-next'
import { api, post, setCsrfToken } from './api'
import type { AuthState } from './types'
import AuthView from './components/AuthView.vue'

const auth = ref<AuthState | null>(null)
const loading = ref(true)
const route = useRoute()
const router = useRouter()
function storedRouteQuery(): Record<string, string> {
  try { return JSON.parse(sessionStorage.getItem('dx-glxt:last-route-query') || '{}') }
  catch { return {} }
}
const savedRouteQuery = ref<Record<string, string>>(storedRouteQuery())
const navItems = [
  { key: 'routes' as const, label: '线路总览', icon: RouteIcon },
  { key: 'manage' as const, label: '数据管理', icon: Database },
  { key: 'backup' as const, label: '备份恢复', icon: Archive },
]
const routesTarget = computed(() => ({ name: 'routes', query: savedRouteQuery.value }))

watch(() => [route.name, route.query] as const, () => {
  if (route.name !== 'routes') return
  savedRouteQuery.value = Object.fromEntries(
    Object.entries(route.query).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
  sessionStorage.setItem('dx-glxt:last-route-query', JSON.stringify(savedRouteQuery.value))
}, { immediate: true, deep: true })

function authenticated(state: AuthState) { auth.value = state; setCsrfToken(state.csrf_token) }
async function logout() { await post('/api/auth/logout'); auth.value = { setup_required: false, authenticated: false }; setCsrfToken(''); await router.replace({ name: 'routes' }) }

onMounted(async () => {
  try { auth.value = await api<AuthState>('/api/auth/status'); setCsrfToken(auth.value.csrf_token) }
  catch { auth.value = { setup_required: false, authenticated: false } }
  finally { loading.value = false }
})
</script>

<template>
  <div v-if="loading" class="boot-screen"><span class="brand-mark"><Network :size="22" /></span><p>正在打开私人线路库…</p></div>
  <AuthView v-else-if="!auth?.authenticated" :setup-required="Boolean(auth?.setup_required)" @authenticated="authenticated" />
  <div v-else class="app-shell">
    <aside class="sidebar">
      <div class="brand-lockup"><span class="brand-mark"><Network :size="20" /></span><div><strong>DX-GLXT</strong><small>私人线路关系库</small></div></div>
      <nav>
        <RouterLink v-for="item in navItems" :key="item.key" :to="item.key === 'routes' ? routesTarget : { name: item.key }" :class="{ active: route.name === item.key }"><component :is="item.icon" :size="17" /><span>{{ item.label }}</span></RouterLink>
      </nav>
      <div class="sidebar-note"><ShieldCheck :size="15" /><p><strong>仅手工维护</strong><span>不接入面板或运行核心</span></p></div>
      <div class="account-block"><span>{{ auth.username?.slice(0, 1).toUpperCase() }}</span><div><strong>{{ auth.username }}</strong><small>管理员</small></div><button type="button" aria-label="退出登录" title="退出登录" @click="logout"><LogOut :size="16" /></button></div>
    </aside>
    <main class="main-content">
      <RouterView v-slot="{ Component }"><KeepAlive><component :is="Component" /></KeepAlive></RouterView>
    </main>
    <nav class="mobile-nav">
      <RouterLink v-for="item in navItems" :key="item.key" :to="item.key === 'routes' ? routesTarget : { name: item.key }" :class="{ active: route.name === item.key }"><component :is="item.icon" :size="18" /><span>{{ item.label.replace('线路', '').replace('数据', '') }}</span></RouterLink>
    </nav>
  </div>
</template>
