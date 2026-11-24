<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Archive, Database, LogOut, Network, Search, ShieldCheck } from 'lucide-vue-next'
import { api, post, setCsrfToken } from './api'
import type { AuthState } from './types'
import AuthView from './components/AuthView.vue'
import BackupView from './components/BackupView.vue'
import DataManager from './components/DataManager.vue'
import SearchView from './components/SearchView.vue'

type View = 'search' | 'manage' | 'backup'
const auth = ref<AuthState | null>(null)
const view = ref<View>('search')
const loading = ref(true)
const navItems = [
  { key: 'search' as const, label: '关系搜索', icon: Search },
  { key: 'manage' as const, label: '数据管理', icon: Database },
  { key: 'backup' as const, label: '备份恢复', icon: Archive },
]

function authenticated(state: AuthState) { auth.value = state; setCsrfToken(state.csrf_token) }
async function logout() { await post('/api/auth/logout'); auth.value = { setup_required: false, authenticated: false }; setCsrfToken('') }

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
      <div class="brand-lockup"><span class="brand-mark"><Network :size="20" /></span><div><strong>LineAtlas</strong><small>私人线路关系库</small></div></div>
      <nav>
        <button v-for="item in navItems" :key="item.key" type="button" :class="{ active: view === item.key }" @click="view = item.key"><component :is="item.icon" :size="17" /><span>{{ item.label }}</span></button>
      </nav>
      <div class="sidebar-note"><ShieldCheck :size="15" /><p><strong>仅手工维护</strong><span>不接入面板或运行核心</span></p></div>
      <div class="account-block"><span>{{ auth.username?.slice(0, 1).toUpperCase() }}</span><div><strong>{{ auth.username }}</strong><small>管理员</small></div><button type="button" aria-label="退出登录" title="退出登录" @click="logout"><LogOut :size="16" /></button></div>
    </aside>
    <main class="main-content">
      <SearchView v-if="view === 'search'" />
      <DataManager v-else-if="view === 'manage'" />
      <BackupView v-else />
    </main>
    <nav class="mobile-nav">
      <button v-for="item in navItems" :key="item.key" type="button" :class="{ active: view === item.key }" @click="view = item.key"><component :is="item.icon" :size="18" /><span>{{ item.label.replace('关系', '').replace('数据', '') }}</span></button>
    </nav>
  </div>
</template>
