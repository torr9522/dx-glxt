<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api, post } from '../api'
import type { AccountingRenewalPreview, AccountingResource } from '../types'

const props = defineProps<{ resource: AccountingResource }>()
const emit = defineEmits<{ saved: [resource: AccountingResource]; cancel: [] }>()
const renewalCycles = ['月付', '季付', '半年付', '年付'] as const
const initialCycle = renewalCycles.includes(props.resource.billing_cycle as typeof renewalCycles[number])
  ? props.resource.billing_cycle
  : '月付'
const billingCycle = ref(initialCycle)
const preview = ref<AccountingRenewalPreview | null>(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
let previewRequest = 0

async function loadPreview() {
  const request = ++previewRequest
  loading.value = true
  error.value = ''
  try {
    const result = await api<AccountingRenewalPreview>(
      `/api/accounting/resources/${props.resource.id}/renewal-preview?billing_cycle=${encodeURIComponent(billingCycle.value)}`,
    )
    if (request === previewRequest) preview.value = result
  } catch (reason) {
    if (request === previewRequest) {
      preview.value = null
      error.value = reason instanceof Error ? reason.message : '续期日期计算失败'
    }
  } finally {
    if (request === previewRequest) loading.value = false
  }
}

async function renew() {
  if (!preview.value || loading.value) return
  saving.value = true
  error.value = ''
  try {
    const resource = await post<AccountingResource>(`/api/accounting/resources/${props.resource.id}/renew`, {
      billing_cycle: billingCycle.value,
    })
    emit('saved', resource)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '资源续期失败'
  } finally {
    saving.value = false
  }
}

onMounted(loadPreview)
</script>

<template>
  <form class="accounting-renewal-form" @submit.prevent="renew">
    <dl class="renewal-current-grid">
      <div><dt>资源名称</dt><dd>{{ resource.name }}</dd></div>
      <div><dt>当前付款周期</dt><dd>{{ resource.billing_cycle || '未记录' }}</dd></div>
      <div><dt>当前购买日期</dt><dd>{{ resource.purchase_date || '未记录' }}</dd></div>
      <div><dt>当前到期日期</dt><dd>{{ resource.expires_on || '未记录' }}</dd></div>
      <div><dt>当前原币金额</dt><dd>{{ resource.purchase_amount ? `${resource.purchase_amount} ${resource.currency}`.trim() : '未记录' }}</dd></div>
      <div><dt>当前预估 CNY</dt><dd>{{ resource.estimated_cny ? `${resource.estimated_cny} CNY` : '未记录' }}</dd></div>
    </dl>

    <label class="renewal-cycle-field"><span>本次续期周期</span><select v-model="billingCycle" @change="loadPreview"><option v-for="cycle in renewalCycles" :key="cycle" :value="cycle">{{ cycle }}</option></select></label>

    <section class="renewal-preview" aria-live="polite">
      <p v-if="loading">正在计算续期日期…</p>
      <template v-else-if="preview">
        <header><strong>续期确认</strong><span>{{ preview.basis === 'current_expiry' ? '未到期：从原到期日延长' : `已过期或无到期日：从当前日期 ${preview.business_date} 起算` }}</span></header>
        <dl>
          <div><dt>原到期日期</dt><dd>{{ preview.original_expires_on || '未记录' }}</dd></div>
          <div><dt>新购买日期</dt><dd>{{ preview.new_purchase_date }}</dd></div>
          <div><dt>新到期日期</dt><dd>{{ preview.new_expires_on }}</dd></div>
        </dl>
      </template>
    </section>
    <p v-if="error" class="form-error">{{ error }}</p>
    <footer><button class="button secondary" type="button" :disabled="saving" @click="emit('cancel')">取消</button><button class="button primary" type="submit" :disabled="saving || loading || !preview">{{ saving ? '正在续期…' : '确认续期' }}</button></footer>
  </form>
</template>
