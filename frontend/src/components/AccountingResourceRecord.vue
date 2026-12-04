<script setup lang="ts">
import { computed, ref } from 'vue'
import { CalendarDays, Check, Copy, Edit3, ExternalLink, Eye, EyeOff, KeyRound, RefreshCw, Trash2 } from '@lucide/vue'
import { renewalUrlLabel, safeRenewalUrl } from '../renewalUrls'
import type { AccountingResource } from '../types'
import AccountingExpiryStatus from './AccountingExpiryStatus.vue'

const props = defineProps<{
  resource: AccountingResource
  expanded: boolean
  detail?: AccountingResource
  revealedPassword?: string
}>()
const emit = defineEmits<{ toggle: []; edit: [entry: 'detail' | 'row']; renew: []; delete: []; reveal: [] }>()
const passwordVisible = ref(false)
const copied = ref('')
const copyError = ref('')
const listAddress = computed(() => props.resource.address?.trim() || '')
const purchaseAmount = computed(() => formatRecordedAmount(props.resource.purchase_amount))
const estimatedCny = computed(() => formatRecordedAmount(props.resource.estimated_cny))
const purchaseCurrency = computed(() => props.resource.currency?.trim() || '')

function formatRecordedAmount(value: string | null): string {
  const normalized = value?.trim() || ''
  return normalized && Number.isFinite(Number(normalized)) ? normalized : ''
}

async function copy(value: string, label: string) {
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
    copyError.value = ''
    copied.value = label
    window.setTimeout(() => { if (copied.value === label) copied.value = '' }, 1400)
  } catch {
    copyError.value = '复制失败，请重试'
    window.setTimeout(() => { copyError.value = '' }, 2400)
  }
}

function toggleFromKeyboard(event: KeyboardEvent) {
  if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return
  event.preventDefault()
  emit('toggle')
}

function togglePassword() {
  if (passwordVisible.value) { passwordVisible.value = false; return }
  if (props.revealedPassword === undefined) emit('reveal')
  passwordVisible.value = true
}
</script>

<template>
  <article class="accounting-resource-record" :class="{ expanded }" :data-resource-id="resource.id">
    <div class="accounting-resource-summary-wrap"><div class="accounting-resource-summary" role="button" tabindex="0" :aria-expanded="expanded" @click="emit('toggle')" @keydown="toggleFromKeyboard">
        <span class="resource-merchant-summary"><strong>{{ resource.merchant_name || '未指定商家' }}</strong><small>{{ resource.account || '未记录' }}</small></span>
        <span class="resource-name-summary"><strong>{{ resource.name }}</strong><small class="resource-address-summary"><span>{{ listAddress || '未记录' }}</span><button v-if="listAddress" class="resource-address-copy" type="button" :aria-label="`复制 IP / 地址：${listAddress}`" :title="copied === 'list-address' ? '已复制' : '复制 IP / 地址'" :data-copied="copied === 'list-address'" @click.stop="copy(listAddress, 'list-address')"><Check v-if="copied === 'list-address'" :size="12" /><Copy v-else :size="12" /></button></small></span>
        <span><span>{{ resource.billing_cycle || '未记录' }}</span><small><a v-if="safeRenewalUrl(resource.renewal_url)" :href="safeRenewalUrl(resource.renewal_url)" target="_blank" rel="noopener noreferrer" @click.stop>{{ renewalUrlLabel(resource.renewal_url) }}</a><span v-else>未记录</span></small></span>
        <span class="resource-amount-summary"><span>{{ purchaseAmount ? `${purchaseAmount}${purchaseCurrency ? ` ${purchaseCurrency}` : ''}` : '未记录' }}</span><small v-if="purchaseAmount && purchaseCurrency && estimatedCny">预估 CNY {{ estimatedCny }}</small></span>
        <AccountingExpiryStatus :status="resource.expiration_status" :expires-on="resource.expires_on" />
      </div><div class="resource-quick-actions"><button class="button secondary small resource-edit-quick" type="button" :aria-label="`编辑 ${resource.name}`" data-resource-edit="row" @click.stop="emit('edit', 'row')"><Edit3 :size="14" />编辑</button><button class="button secondary small resource-renew-quick" type="button" :aria-label="`续期 ${resource.name}`" @click.stop="emit('renew')"><RefreshCw :size="14" />续期</button></div></div>
    <p v-if="copyError" class="form-error resource-copy-error" role="alert">{{ copyError }}</p>
    <div v-if="expanded" class="accounting-resource-detail">
      <div class="resource-detail-toolbar"><div><strong>资源详情</strong><span>敏感密码仅在主动查看时解密</span></div><div><button class="button secondary small" type="button" @click="emit('renew')"><RefreshCw :size="14" />续期</button><button class="button secondary small" type="button" data-resource-edit="detail" @click="emit('edit', 'detail')"><Edit3 :size="14" />编辑</button><button class="button danger small" type="button" @click="emit('delete')"><Trash2 :size="14" />删除</button></div></div>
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
