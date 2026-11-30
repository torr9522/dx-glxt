<script setup lang="ts">
import { reactive, ref } from 'vue'
import { Eye, EyeOff } from 'lucide-vue-next'
import { post, put } from '../api'
import type { AccountingMerchant, AccountingResource } from '../types'

const props = defineProps<{ resource?: AccountingResource | null; merchants: AccountingMerchant[] }>()
const emit = defineEmits<{ saved: [resource: AccountingResource]; cancel: [] }>()
const saving = ref(false)
const error = ref('')
const showPassword = ref(false)

const form = reactive({
  name: props.resource?.name || '',
  merchant_name: props.resource?.merchant_name || '',
  acquisition_method: props.resource?.acquisition_method || '',
  address: props.resource?.address || '',
  domain: props.resource?.domain || '',
  purchase_amount: props.resource?.purchase_amount || '',
  currency: props.resource?.currency || '',
  billing_cycle: props.resource?.billing_cycle || '',
  purchase_date: props.resource?.purchase_date || '',
  expires_on: props.resource?.expires_on || '',
  renewal_url: props.resource?.renewal_url || '',
  account: props.resource?.account || '',
  password: '',
  clear_password: false,
  notes: props.resource?.notes || '',
})

async function save() {
  error.value = ''
  if (!form.name.trim()) { error.value = '请填写资源名称'; return }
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
        <label><span>资源名称 *</span><input v-model="form.name" maxlength="180" placeholder="例如：示例资源 A" /></label>
        <label><span>商家</span><input v-model="form.merchant_name" list="accounting-merchant-suggestions" maxlength="160" placeholder="选择已有商家或直接输入新商家" /></label>
        <label><span>获取方式</span><input v-model="form.acquisition_method" maxlength="160" placeholder="官方购买、论坛收购、租用 Root…" /></label>
        <label><span>IP / 地址</span><input v-model="form.address" maxlength="255" placeholder="可选" /></label>
        <label><span>域名</span><input v-model="form.domain" maxlength="255" placeholder="可选" /></label>
      </div>
    </section>
    <section>
      <header><strong>购买与到期</strong><span>未记录的字段可以留空</span></header>
      <div class="form-grid">
        <label><span>购买金额</span><input v-model="form.purchase_amount" type="number" min="0" step="0.01" placeholder="可选" /></label>
        <label><span>货币</span><input v-model="form.currency" maxlength="24" placeholder="例如：USD、CNY" /></label>
        <label><span>付款周期</span><input v-model="form.billing_cycle" list="accounting-cycle-suggestions" maxlength="80" placeholder="月付、年付、一次性或自定义" /></label>
        <label><span>购买日期</span><input v-model="form.purchase_date" type="date" /></label>
        <label><span>到期时间</span><input v-model="form.expires_on" type="date" /></label>
        <label><span>续费网站</span><input v-model="form.renewal_url" type="url" maxlength="1000" placeholder="https://…" /></label>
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
    <datalist id="accounting-cycle-suggestions"><option value="月付" /><option value="年付" /><option value="一次性" /><option value="其他" /></datalist>
  </form>
</template>
