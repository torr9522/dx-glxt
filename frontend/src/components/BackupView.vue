<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Archive, Database, Download, FileJson, History, RotateCcw, Upload } from 'lucide-vue-next'
import { api, post } from '../api'

interface Backup { filename: string; size: number; modified_at: number }
const backups = ref<Backup[]>([])
const accountingBackups = ref<Backup[]>([])
const message = ref('')
const error = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

async function refresh() {
  [backups.value, accountingBackups.value] = await Promise.all([
    api<Backup[]>('/api/backup/list'), api<Backup[]>('/api/accounting/backup/list'),
  ])
}
function notify(text: string) { message.value = text; error.value = ''; setTimeout(() => { if (message.value === text) message.value = '' }, 2600) }

async function createBackup() {
  try { const result = await post<{ filename: string }>('/api/backup/create'); notify(`已创建 ${result.filename}`); await refresh() } catch (reason) { error.value = reason instanceof Error ? reason.message : '备份失败' }
}

async function createAccountingBackup() {
  try { const result = await post<{ filename: string }>('/api/accounting/backup/create'); notify(`已创建 ${result.filename}`); await refresh() } catch (reason) { error.value = reason instanceof Error ? reason.message : '记账备份失败' }
}

async function exportJson() {
  try {
    const data = await api('/api/backup/export')
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `DX-GLXT-${new Date().toISOString().slice(0, 10)}.json`; link.click(); URL.revokeObjectURL(link.href)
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

async function restoreAccounting(item: Backup) {
  if (!confirm(`恢复记账数据库 ${item.filename}？当前记账数据会先自动备份，线路数据库不会改变。`)) return
  try { await post(`/api/accounting/backup/restore/${encodeURIComponent(item.filename)}`); notify('记账数据库已恢复'); await refresh() } catch (reason) { error.value = reason instanceof Error ? reason.message : '记账恢复失败' }
}

onMounted(refresh)
</script>

<template>
  <section>
    <header class="view-header compact"><div><p class="kicker">BACKUP & RESTORE</p><h1>备份恢复</h1><p>线路数据库与记账数据库独立备份、独立恢复，互不覆盖。</p></div></header>
    <div v-if="message" class="notice success-notice">{{ message }}</div><div v-if="error" class="notice error-notice">{{ error }}</div>
    <div class="backup-actions">
      <button class="action-tile" type="button" @click="createBackup"><span><Archive :size="20" /></span><strong>创建线路快照</strong><small>只包含线路系统数据</small></button>
      <button class="action-tile" type="button" @click="exportJson"><span><Download :size="20" /></span><strong>导出线路 JSON</strong><small>下载到当前设备</small></button>
      <label class="action-tile"><span><Upload :size="20" /></span><strong>导入线路 JSON</strong><small>不会覆盖记账数据库</small><input ref="fileInput" type="file" accept="application/json,.json" @change="importJson" /></label>
    </div>
    <article class="panel backup-list">
      <header><div><History :size="18" /><h2>线路系统备份恢复</h2></div><span>{{ backups.length }} 份</span></header>
      <div v-if="backups.length" class="backup-rows">
        <div v-for="item in backups" :key="item.filename"><FileJson :size="18" /><div><strong>{{ item.filename }}</strong><span>{{ new Date(item.modified_at * 1000).toLocaleString('zh-CN') }} · {{ (item.size / 1024).toFixed(1) }} KB</span></div><button class="button secondary small" type="button" @click="restore(item)"><RotateCcw :size="14" /> 恢复</button></div>
      </div>
      <div v-else class="empty-state small-empty"><strong>还没有服务器快照</strong><p>创建第一份备份后会显示在这里。</p></div>
    </article>
    <div class="accounting-backup-actions"><button class="action-tile" type="button" @click="createAccountingBackup"><span><Database :size="20" /></span><strong>创建记账数据库备份</strong><small>SQLite 在线备份，包含加密后的资源凭据</small></button></div>
    <article class="panel backup-list accounting-backup-list">
      <header><div><Database :size="18" /><h2>记账系统备份恢复</h2></div><span>{{ accountingBackups.length }} 份</span></header>
      <div v-if="accountingBackups.length" class="backup-rows"><div v-for="item in accountingBackups" :key="item.filename"><FileJson :size="18" /><div><strong>{{ item.filename }}</strong><span>{{ new Date(item.modified_at * 1000).toLocaleString('zh-CN') }} · {{ (item.size / 1024).toFixed(1) }} KB</span></div><button class="button secondary small" type="button" @click="restoreAccounting(item)"><RotateCcw :size="14" /> 恢复记账</button></div></div>
      <div v-else class="empty-state small-empty"><strong>还没有记账数据库备份</strong><p>创建备份只处理 accounting.db，不会修改线路数据库。</p></div>
    </article>
  </section>
</template>
