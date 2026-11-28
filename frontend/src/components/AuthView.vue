<script setup lang="ts">
import { computed, ref } from 'vue'
import { Eye, EyeOff, LockKeyhole, Network } from 'lucide-vue-next'
import { post, setCsrfToken } from '../api'
import { parseAuthState } from '../contracts'
import type { AuthState } from '../types'

const props = defineProps<{ setupRequired: boolean; initialError?: string }>()
const emit = defineEmits<{ authenticated: [state: AuthState] }>()
const username = ref('')
const password = ref('')
const loadDemo = ref(false)
const showPassword = ref(false)
const submitState = ref<'idle' | 'submitting' | 'success' | 'error'>('idle')
const error = ref('')
const loading = computed(() => submitState.value === 'submitting')

async function submit() {
  error.value = ''
  submitState.value = 'submitting'
  try {
    const path = props.setupRequired ? '/api/auth/setup' : '/api/auth/login'
    const body = props.setupRequired
      ? { username: username.value, password: password.value, load_demo: loadDemo.value }
      : { username: username.value, password: password.value }
    const result = await post<AuthState>(path, body, { parse: parseAuthState })
    setCsrfToken(result.csrf_token)
    submitState.value = 'success'
    emit('authenticated', { ...result, setup_required: false })
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '操作失败'
    submitState.value = 'error'
  }
}
</script>

<template>
  <main class="auth-page">
    <section class="auth-brand">
      <div class="brand-lockup"><span class="brand-mark"><Network :size="22" /></span><strong>DX-GLXT</strong></div>
      <div class="auth-copy">
        <p class="kicker">PRIVATE NETWORK RECORDS</p>
        <h1>从一个端口，<br />看清整条线路。</h1>
        <p>手工维护资产与端口关系。这里不连接面板、不控制转发，只忠实记录你确认过的线路。</p>
      </div>
      <div class="auth-schematic" aria-hidden="true">
        <span class="schematic-node node-a"></span><span class="schematic-node node-b"></span><span class="schematic-node node-c"></span><span class="schematic-node node-d"></span>
        <i class="line-a"></i><i class="line-b"></i><i class="line-c"></i><i class="line-d"></i>
      </div>
    </section>
    <section class="auth-form-wrap">
      <form class="auth-form" @submit.prevent="submit">
        <div class="mobile-brand"><span class="brand-mark"><Network :size="20" /></span><strong>DX-GLXT</strong></div>
        <span class="auth-icon"><LockKeyhole :size="22" /></span>
        <h2>{{ setupRequired ? '创建首位管理员' : '登录私人线路库' }}</h2>
        <p>{{ setupRequired ? '首次运行只允许创建一个管理员账户。' : '使用管理员账户继续。' }}</p>
        <label><span>用户名</span><input v-model="username" autocomplete="username" minlength="3" required /></label>
        <label><span>密码</span><div class="password-input"><input v-model="password" :type="showPassword ? 'text' : 'password'" :autocomplete="setupRequired ? 'new-password' : 'current-password'" minlength="12" required /><button type="button" :aria-label="showPassword ? '隐藏密码' : '显示密码'" :title="showPassword ? '隐藏密码' : '显示密码'" @click="showPassword = !showPassword"><EyeOff v-if="showPassword" :size="17" /><Eye v-else :size="17" /></button></div></label>
        <label v-if="setupRequired" class="checkbox-row"><input v-model="loadDemo" type="checkbox" /><span>载入明确标记为 DEMO 的验收数据</span></label>
        <div v-if="error || initialError" class="form-error">{{ error || initialError }}</div>
        <button class="button primary wide" type="submit" :disabled="loading || submitState === 'success'">{{ loading ? '处理中…' : setupRequired ? '创建并进入' : '安全登录' }}</button>
        <small>会话使用 HttpOnly 安全 Cookie，业务数据不会公开访问。</small>
      </form>
    </section>
  </main>
</template>
