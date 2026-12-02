<script setup lang="ts">
import type { ExpirationStatus } from '../types'

defineProps<{
  status: ExpirationStatus
  expiresOn: string | null
}>()

const statusLabels: Record<ExpirationStatus, string> = {
  expired: '已到期',
  today: '即将到期',
  within_7_days: '即将到期',
  future: '正常',
  unrecorded: '未记录',
}
</script>

<template>
  <span class="accounting-expiry-display" :data-expiration-status="status">
    <b class="expiry-status" :class="`expiry-${status}`">{{ statusLabels[status] }}</b>
    <small>{{ expiresOn || '未记录日期' }}</small>
  </span>
</template>
