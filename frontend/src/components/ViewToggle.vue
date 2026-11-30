<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{
  modelValue: string
  label: string
  options: Array<{ value: string; label: string; icon?: Component }>
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
</script>

<template>
  <div class="segmented route-view-toggle" :aria-label="label">
    <button v-for="option in options" :key="option.value" type="button" :class="{ active: modelValue === option.value }" @click="emit('update:modelValue', option.value)">
      <component :is="option.icon" v-if="option.icon" :size="14" />{{ option.label }}
    </button>
  </div>
</template>
