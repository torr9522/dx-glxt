<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { CalendarDays, Eye, EyeOff } from '@lucide/vue'
import { post, put } from '../api'
import { billingCycleMonths, shiftCalendarMonths, validBusinessDate, type AccountingDateField } from '../accountingDates'
import { billingCycles, isBillingCycle } from '../accountingPeriods'
import { estimateCny, fixedCnyRates, supportedCurrencies, type SupportedCurrency } from '../accountingRates'
import type { AccountingMerchant, AccountingResource } from '../types'

const props = defineProps<{ resource?: AccountingResource | null; merchants: AccountingMerchant[] }>()
const emit = defineEmits<{ saved: [resource: AccountingResource]; cancel: [] }>()
const saving = ref(false)
const error = ref('')
const showPassword = ref(false)
const lastUserDate = ref<AccountingDateField | null>(null)
const awaitingFirstPeriodicDate = ref(false)
const purchaseDatePicker = ref<HTMLInputElement | null>(null)
const expiryDatePicker = ref<HTMLInputElement | null>(null)
const initialCurrency = supportedCurrencies.includes(props.resource?.currency as SupportedCurrency)
  ? props.resource?.currency || ''
  : props.resource?.currency ? 'USD' : ''
const initialBillingCycle = isBillingCycle(props.resource?.billing_cycle || '') ? props.resource?.billing_cycle || '' : ''
const currencyLabels: Record<SupportedCurrency, string> = {
  CNY: 'CNY',
  USD: 'USD（美元）',
  HKD: 'HKD（港币）',
  JPY: 'JPY（日元）',
  EUR: 'EUR（欧元）',
  GBP: 'GBP（英镑）',
  SGD: 'SGD（新加坡元）',
  CAD: 'CAD（加拿大元）',
}

const form = reactive({
  name: props.resource?.name || '',
  merchant_name: props.resource?.merchant_name || '',
  acquisition_method: props.resource?.acquisition_method || '',
  address: props.resource?.address || '',
  contact: props.resource?.contact || '',
  domain: props.resource?.domain || '',
  purchase_amount: props.resource?.purchase_amount || '',
  currency: initialCurrency,
  billing_cycle: initialBillingCycle,
  purchase_date: props.resource?.purchase_date || '',
  expires_on: props.resource?.expires_on || '',
  renewal_url: props.resource?.renewal_url || '',
  compute_spec: props.resource?.compute_spec || '',
  disk_spec: props.resource?.disk_spec || '',
  server_location: props.resource?.server_location || '',
  traffic_spec: props.resource?.traffic_spec || '',
  account: props.resource?.account || '',
  password: '',
  clear_password: false,
  notes: props.resource?.notes || '',
})
const estimatedCny = computed(() => estimateCny(form.purchase_amount, form.currency))
const selectedRate = computed(() => form.currency in fixedCnyRates
  ? fixedCnyRates[form.currency as SupportedCurrency].toFixed(4)
  : '')

function openDatePicker(picker: HTMLInputElement | null) {
  if (!picker) return
  if (typeof picker.showPicker === 'function') picker.showPicker()
  else picker.click()
}

function calculateOtherDate(anchor: AccountingDateField, months: number) {
  if (anchor === 'purchase_date') form.expires_on = shiftCalendarMonths(form.purchase_date, months)
  else form.purchase_date = shiftCalendarMonths(form.expires_on, -months)
}

function handleBillingCycleChange() {
  const months = billingCycleMonths(form.billing_cycle)
  if (months === null) { awaitingFirstPeriodicDate.value = false; return }
  const purchaseValid = validBusinessDate(form.purchase_date)
  const expiryValid = validBusinessDate(form.expires_on)
  if (!purchaseValid && !expiryValid) {
    awaitingFirstPeriodicDate.value = !form.purchase_date && !form.expires_on
    return
  }
  awaitingFirstPeriodicDate.value = false
  const preferred = lastUserDate.value
  if (preferred === 'expires_on' && expiryValid) calculateOtherDate('expires_on', months)
  else if (preferred === 'purchase_date' && purchaseValid) calculateOtherDate('purchase_date', months)
  else if (purchaseValid) calculateOtherDate('purchase_date', months)
  else calculateOtherDate('expires_on', months)
}

function applyUserDate(field: AccountingDateField, value: string) {
  form[field] = value
  lastUserDate.value = field
  const months = billingCycleMonths(form.billing_cycle)
  if (!awaitingFirstPeriodicDate.value || months === null || !validBusinessDate(value)) return
  calculateOtherDate(field, months)
  awaitingFirstPeriodicDate.value = false
}

function handleDateInput(field: AccountingDateField, event: Event) {
  applyUserDate(field, (event.target as HTMLInputElement).value)
}

function applyPickedDate(field: AccountingDateField, event: Event) {
  applyUserDate(field, (event.target as HTMLInputElement).value)
}

async function save() {
  error.value = ''
  if (!form.name.trim()) { error.value = '请填写资源名称'; return }
  if (form.purchase_date && !validBusinessDate(form.purchase_date)) { error.value = '购买日期必须是有效的 YYYY-MM-DD 日期'; return }
  if (form.expires_on && !validBusinessDate(form.expires_on)) { error.value = '到期日期必须是有效的 YYYY-MM-DD 日期'; return }
  if (form.currency && !supportedCurrencies.includes(form.currency as SupportedCurrency)) { error.value = '货币必须从固定选项中选择'; return }
  saving.value = true
  const payload = {
    ...form,
    name: form.name.trim(),
    merchant_id: null,
    merchant_name: form.merchant_name.trim(),
    purchase_amount: form.purchase_amount === '' ? null : form.purchase_amount,
    purchase_date: form.purchase_date || null,
    expires_on: form.expires_on || null,
  }
  try {
    const saved = props.resource
      ? await put<AccountingResource>(`/api/accounting/resources/${props.resource.id}`, payload)
      : await post<AccountingResource>('/api/accounting/resources', payload)
    emit('saved', saved)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '资源保存失败'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="accounting-resource-form" @submit.prevent="save">
    <section>
      <header><strong>资源身份</strong><span>一条记录代表一个独立购买资源</span></header>
      <div class="form-grid">
        <label><span>商家</span><input v-model="form.merchant_name" list="accounting-merchant-suggestions" maxlength="160" placeholder="选择已有商家或直接输入新商家" /></label>
        <label><span>资源名称 *</span><input v-model="form.name" maxlength="180" placeholder="例如：示例资源 A" /></label>
        <label><span>获取方式</span><input v-model="form.acquisition_method" maxlength="160" placeholder="官方购买、论坛收购、租用 Root…" /></label>
        <label><span>IP / 地址</span><input v-model="form.address" maxlength="255" placeholder="可选" /></label>
        <label><span>联系方式</span><input v-model="form.contact" maxlength="500" placeholder="论坛用户名、Telegram、联系账号…" /></label>
        <label><span>域名</span><input v-model="form.domain" maxlength="255" placeholder="可选" /></label>
      </div>
    </section>
    <section>
      <header><strong>购买与到期</strong><span>未记录的字段可以留空</span></header>
      <div class="form-grid">
        <label><span>购买金额</span><input v-model="form.purchase_amount" type="number" min="0" step="0.01" placeholder="可选" /></label>
        <label><span>货币</span><select v-model="form.currency"><option value="">未记录</option><option v-for="currency in supportedCurrencies" :key="currency" :value="currency">{{ currencyLabels[currency] }}</option></select></label>
        <label class="estimated-cny-field"><span>预估 CNY</span><input :value="estimatedCny" readonly inputmode="decimal" placeholder="输入金额并选择货币后自动计算" /><small v-if="selectedRate">固定汇率：1 {{ form.currency }} = {{ selectedRate }} CNY</small></label>
        <label class="billing-cycle-field"><span>付款周期</span><select v-model="form.billing_cycle" @change="handleBillingCycleChange"><option value="">未记录</option><option v-for="cycle in billingCycles" :key="cycle" :value="cycle">{{ cycle }}</option></select><small>切换周期时按最近修改的日期计算一次，之后仍可自由调整</small></label>
        <div class="date-form-field"><label for="accounting-purchase-date">购买日期</label><div class="date-entry"><input id="accounting-purchase-date" :value="form.purchase_date" type="text" inputmode="numeric" maxlength="10" placeholder="YYYY-MM-DD" autocomplete="off" @input="handleDateInput('purchase_date', $event)" /><button type="button" aria-label="选择购买日期" title="选择购买日期" @click="openDatePicker(purchaseDatePicker)"><CalendarDays :size="17" /></button><input ref="purchaseDatePicker" class="native-date-picker" type="date" tabindex="-1" aria-hidden="true" :value="form.purchase_date" @input="applyPickedDate('purchase_date', $event)" /></div></div>
        <div class="date-form-field"><label for="accounting-expiry-date">到期日期</label><div class="date-entry"><input id="accounting-expiry-date" :value="form.expires_on" type="text" inputmode="numeric" maxlength="10" placeholder="YYYY-MM-DD" autocomplete="off" @input="handleDateInput('expires_on', $event)" /><button type="button" aria-label="选择到期日期" title="选择到期日期" @click="openDatePicker(expiryDatePicker)"><CalendarDays :size="17" /></button><input ref="expiryDatePicker" class="native-date-picker" type="date" tabindex="-1" aria-hidden="true" :value="form.expires_on" @input="applyPickedDate('expires_on', $event)" /></div></div>
        <label><span>续费网站</span><input v-model="form.renewal_url" type="text" maxlength="1000" placeholder="https://…" /></label>
      </div>
    </section>
    <section>
      <header><strong>服务器配置</strong><span>未记录的字段可以留空</span></header>
      <div class="form-grid">
        <label><span>计算配置</span><input v-model="form.compute_spec" maxlength="1000" placeholder="例如：1C1G" /></label>
        <label><span>硬盘</span><input v-model="form.disk_spec" maxlength="1000" placeholder="例如：50G SSD" /></label>
        <label><span>位置</span><input v-model="form.server_location" maxlength="1000" placeholder="例如：洛杉矶" /></label>
        <label><span>流量</span><input v-model="form.traffic_spec" maxlength="1000" placeholder="例如：100G/月" /></label>
      </div>
    </section>
    <section>
      <header><strong>登录资料</strong><span>密码使用独立密钥加密，列表和搜索不会返回</span></header>
      <div class="form-grid">
        <label><span>账号</span><input v-model="form.account" maxlength="320" autocomplete="off" placeholder="可选" /></label>
        <label class="password-editor-field"><span>{{ resource?.has_password ? '新密码（留空则保留）' : '密码' }}</span><span><input v-model="form.password" :type="showPassword ? 'text' : 'password'" maxlength="500" autocomplete="new-password" placeholder="可选" /><button type="button" :aria-label="showPassword ? '隐藏密码输入' : '显示密码输入'" @click="showPassword = !showPassword"><EyeOff v-if="showPassword" :size="17" /><Eye v-else :size="17" /></button></span></label>
      </div>
      <label v-if="resource?.has_password" class="clear-password-option"><input v-model="form.clear_password" type="checkbox" /><span>删除当前已保存密码</span></label>
    </section>
    <section>
      <header><strong>备注</strong><span>只保存用户输入的内容</span></header>
      <label><span>资源备注</span><textarea v-model="form.notes" rows="4" placeholder="可选"></textarea></label>
    </section>
    <p v-if="error" class="form-error">{{ error }}</p>
    <footer><button class="button secondary" type="button" :disabled="saving" @click="emit('cancel')">取消</button><button class="button primary" type="submit" :disabled="saving">{{ saving ? '正在保存…' : resource ? '保存修改' : '新增资源' }}</button></footer>
    <datalist id="accounting-merchant-suggestions"><option v-for="merchant in merchants" :key="merchant.id" :value="merchant.name" /></datalist>
  </form>
</template>
