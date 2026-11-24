<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Archive, Download, FileJson, History, RotateCcw, Upload } from 'lucide-vue-next'
import { api, post } from '../api'

interface Backup { filename: string; size: number; modified_at: number }
const backups = ref<Backup[]>([])
const message = ref('')
const error = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

async function refresh() { backups.value = await api<Backup[]>('/api/backup/list') }
function notify(text: string) { message.value = text; error.value = ''; setTimeout(() => { if (message.value === text) message.value = '' }, 2600) }

async function createBackup() {
  try { const result = await post<{ filename: string }>('/api/backup/create'); notify(`已创建 ${result.filename}`); await refresh() } catch (reason) { error.value = reason instanceof Error ? reason.message : '备份失败' }
}

async function exportJson() {
  try {
    const data = await api('/api/backup/export')
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `LineAtlas-${new Date().toISOString().slice(0, 10)}.json`; link.click(); URL.revokeObjectURL(link.href)
  } catch (reason) { error.value = reason instanceof Error ? reason.message : '导出失败' }
}

async function importJson(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const data = JSON.parse(await file.text())
    const result = await post<{ warnings: string[]; counts: Record<string, number> }>('/api/backup/import', { data, mode: 'replace' })
    notify(`导入完成，${result.warnings.length} 条迁移提示`)
    if (result.warnings.length) alert(result.warnings.join('\n'))
    await refresh()
  } catch (reason) { error.value = reason instanceof Error ? reason.message : '导入失败' }
  if (fileInput.value) fileInput.value.value = ''
}

async function restore(item: Backup) {
  if (!confirm(`恢复 ${item.filename}？当前数据会先自动备份。`)) return
  try { await post(`/api/backup/restore/${encodeURIComponent(item.filename)}`); notify('数据已恢复'); await refresh() } catch (reason) { error.value = reason instanceof Error ? reason.message : '恢复失败' }
}

onMounted(refresh)
</script>

<template>
  <section>
    <header class="view-header compact"><div><p class="kicker">BACKUP & RESTORE</p><h1>数据备份</h1><p>导出可携带的 JSON，或保留服务器端快照。</p></div></header>
    <div v-if="message" class="notice success-notice">{{ message }}</div><div v-if="error" class="notice error-notice">{{ error }}</div>
    <div class="backup-actions">
      <button class="action-tile" type="button" @click="createBackup"><span><Archive :size="20" /></span><strong>创建服务器快照</strong><small>保存在独立备份目录</small></button>
      <button class="action-tile" type="button" @click="exportJson"><span><Download :size="20" /></span><strong>导出 JSON</strong><small>下载到当前设备</small></button>
      <label class="action-tile"><span><Upload :size="20" /></span><strong>导入 JSON</strong><small>兼容 LineAtlas 与原型格式</small><input ref="fileInput" type="file" accept="application/json,.json" @change="importJson" /></label>
    </div>
    <article class="panel backup-list">
      <header><div><History :size="18" /><h2>服务器备份记录</h2></div><span>{{ backups.length }} 份</span></header>
      <div v-if="backups.length" class="backup-rows">
        <div v-for="item in backups" :key="item.filename"><FileJson :size="18" /><div><strong>{{ item.filename }}</strong><span>{{ new Date(item.modified_at * 1000).toLocaleString('zh-CN') }} · {{ (item.size / 1024).toFixed(1) }} KB</span></div><button class="button secondary small" type="button" @click="restore(item)"><RotateCcw :size="14" /> 恢复</button></div>
      </div>
      <div v-else class="empty-state small-empty"><strong>还没有服务器快照</strong><p>创建第一份备份后会显示在这里。</p></div>
    </article>
  </section>
</template>
