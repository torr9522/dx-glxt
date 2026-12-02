<script setup lang="ts">
import { ref } from 'vue'
import { CalendarDays, Copy, Edit3, ExternalLink, Eye, EyeOff, KeyRound, RefreshCw, Trash2 } from '@lucide/vue'
import { renewalUrlLabel, safeRenewalUrl } from '../renewalUrls'
import type { AccountingResource } from '../types'

const props = defineProps<{
  resource: AccountingResource
  expanded: boolean
  detail?: AccountingResource
  revealedPassword?: string
}>()
const emit = defineEmits<{ toggle: []; edit: []; renew: []; delete: []; reveal: [] }>()
const passwordVisible = ref(false)
const copied = ref('')

const statusLabels = {
  expired: '已过期', today: '今天到期', within_7_days: '即将到期', future: '正常', unrecorded: '未记录',
}

async function copy(value: string, label: string) {
  if (!value) return
  await navigator.clipboard.writeText(value)
  copied.value = label
  window.setTimeout(() => { if (copied.value === label) copied.value = '' }, 1400)
}

function togglePassword() {
  if (passwordVisible.value) { passwordVisible.value = false; return }
  if (props.revealedPassword === undefined) emit('reveal')
  passwordVisible.value = true
}
</script>

<template>
  <article class="accounting-resource-record" :class="{ expanded }" :data-resource-id="resource.id">
    <div class="accounting-resource-summary-wrap"><button class="accounting-resource-summary" type="button" :aria-expanded="expanded" @click="emit('toggle')">
        <span><strong>{{ resource.name }}</strong><small>{{ resource.address || resource.domain || '未记录地址' }}</small></span>
        <span><span>{{ resource.merchant_name || '未指定商家' }}</span><small>{{ resource.account || '未记录' }}</small></span>
        <span><span>{{ resource.billing_cycle || '未记录' }}</span><small><a v-if="safeRenewalUrl(resource.renewal_url)" :href="safeRenewalUrl(resource.renewal_url)" target="_blank" rel="noopener noreferrer" @click.stop>{{ renewalUrlLabel(resource.renewal_url) }}</a><span v-else>未记录</span></small></span>
        <span><b class="expiry-status" :class="`expiry-${resource.expiration_status}`">{{ statusLabels[resource.expiration_status] }}</b><small>{{ resource.expires_on || '未记录日期' }}</small></span>
      </button><button class="button secondary small resource-renew-quick" type="button" :aria-label="`续期 ${resource.name}`" @click="emit('renew')"><RefreshCw :size="14" />续期</button></div>
    <div v-if="expanded" class="accounting-resource-detail">
      <div class="resource-detail-toolbar"><div><strong>资源详情</strong><span>敏感密码仅在主动查看时解密</span></div><div><button class="button secondary small" type="button" @click="emit('renew')"><RefreshCw :size="14" />续期</button><button class="button secondary small" type="button" @click="emit('edit')"><Edit3 :size="14" />编辑</button><button class="button danger small" type="button" @click="emit('delete')"><Trash2 :size="14" />删除</button></div></div>
      <div v-if="!detail" class="resource-detail-loading">正在读取完整资料…</div>
      <template v-else>
        <dl class="resource-detail-grid">
          <div><dt>资源名称</dt><dd>{{ detail.name }}</dd></div>
          <div><dt>商家</dt><dd>{{ detail.merchant_name || '未指定' }}</dd></div>
          <div><dt>获取方式</dt><dd>{{ detail.acquisition_method || '未记录' }}</dd></div>
          <div><dt>IP / 地址</dt><dd><span>{{ detail.address || '未记录' }}</span><button v-if="detail.address" type="button" aria-label="复制 IP / 地址" @click="copy(detail.address, 'address')"><Copy :size="14" /></button></dd></div>
          <div><dt>联系方式</dt><dd>{{ detail.contact || '未记录' }}</dd></div>
          <div><dt>域名</dt><dd>{{ detail.domain || '未记录' }}</dd></div>
          <div><dt>购买金额</dt><dd>{{ detail.purchase_amount ? `${detail.purchase_amount} ${detail.currency}`.trim() : '未记录' }}</dd></div>
          <div><dt>预估 CNY</dt><dd>{{ detail.estimated_cny ? `${detail.estimated_cny} CNY` : '未记录' }}</dd></div>
          <div><dt>付款周期</dt><dd>{{ detail.billing_cycle || '未记录' }}</dd></div>
          <div><dt>购买日期</dt><dd>{{ detail.purchase_date || '未记录' }}</dd></div>
          <div><dt>到期时间</dt><dd><CalendarDays :size="14" />{{ detail.expires_on || '未记录' }}</dd></div>
          <div><dt>续费网站</dt><dd><a v-if="safeRenewalUrl(detail.renewal_url)" :href="safeRenewalUrl(detail.renewal_url)" target="_blank" rel="noopener noreferrer">打开续费网站 <ExternalLink :size="13" /></a><span v-else>未记录</span></dd></div>
          <div v-if="detail.compute_spec"><dt>计算配置</dt><dd>{{ detail.compute_spec }}</dd></div>
          <div v-if="detail.disk_spec"><dt>硬盘</dt><dd>{{ detail.disk_spec }}</dd></div>
          <div v-if="detail.server_location"><dt>位置</dt><dd>{{ detail.server_location }}</dd></div>
          <div v-if="detail.traffic_spec"><dt>流量</dt><dd>{{ detail.traffic_spec }}</dd></div>
          <div><dt>账号</dt><dd><span>{{ detail.account || '未记录' }}</span><button v-if="detail.account" type="button" aria-label="复制账号" @click="copy(detail.account, 'account')"><Copy :size="14" /></button></dd></div>
          <div><dt>密码</dt><dd v-if="detail.has_password" class="resource-password"><KeyRound :size="14" /><code>{{ passwordVisible ? (revealedPassword ?? '正在解密…') : '••••••••' }}</code><button type="button" :aria-label="passwordVisible ? '隐藏密码' : '查看密码'" @click="togglePassword"><EyeOff v-if="passwordVisible" :size="15" /><Eye v-else :size="15" /></button><button v-if="passwordVisible && revealedPassword !== undefined" type="button" aria-label="复制密码" @click="copy(revealedPassword, 'password')"><Copy :size="14" /></button></dd><dd v-else>未记录</dd></div>
        </dl>
        <p v-if="detail.notes" class="resource-notes">{{ detail.notes }}</p>
        <p v-if="copied" class="resource-copy-notice">已复制</p>
      </template>
    </div>
  </article>
</template>
