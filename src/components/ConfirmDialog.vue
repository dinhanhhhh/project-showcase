<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'

interface Props {
  modelValue: boolean
  title: string
  description: string
  details?: readonly string[]
  warning?: string
  confirmLabel?: string
  cancelLabel?: string
  icon?: string
}

const props = withDefaults(defineProps<Props>(), {
  details: () => [],
  warning: '',
  confirmLabel: 'Xác nhận',
  cancelLabel: 'Hủy bỏ',
  icon: '⚠️',
})

const emit = defineEmits<{
  (e: 'update:modelValue', val: boolean): void
  (e: 'confirm'): void
  (e: 'cancel'): void
}>()

const cancelBtnRef = ref<HTMLButtonElement | null>(null)
const titleId = `confirm-dialog-title-${Math.random().toString(36).slice(2, 8)}`
const descId = `confirm-dialog-desc-${Math.random().toString(36).slice(2, 8)}`

function closeCancel() {
  emit('update:modelValue', false)
  emit('cancel')
}

function handleConfirm() {
  emit('update:modelValue', false)
  emit('confirm')
}

function handleKeydown(e: KeyboardEvent) {
  if (!props.modelValue) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeCancel()
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      void Promise.resolve().then(() => cancelBtnRef.value?.focus())
    }
  },
)

onMounted(() => {
  window.addEventListener('keydown', handleKeydown, true)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown, true)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      class="confirm-backdrop"
      @click.self="closeCancel"
    >
      <div
        class="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-describedby="descId"
      >
        <div class="confirm-badge">
          {{ icon }}
        </div>
        <h3 :id="titleId">
          {{ title }}
        </h3>
        <p
          :id="descId"
          class="confirm-desc"
        >
          {{ description }}
        </p>
        <ul
          v-if="details.length > 0"
          class="confirm-list"
        >
          <li
            v-for="(item, idx) in details"
            :key="idx"
          >
            {{ item }}
          </li>
        </ul>
        <p
          v-if="warning"
          class="confirm-warn"
        >
          {{ warning }}
        </p>
        <div class="confirm-actions">
          <button
            ref="cancelBtnRef"
            type="button"
            class="btn-confirm-cancel"
            @click="closeCancel"
          >
            {{ cancelLabel }}
          </button>
          <button
            type="button"
            class="btn-confirm-delete"
            @click="handleConfirm"
          >
            {{ confirmLabel }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.confirm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10030;
  background: rgba(2, 6, 18, 0.8);
  backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  font-family: 'Inter', sans-serif;
}

.confirm-dialog {
  width: 100%;
  max-width: 440px;
  max-height: 90dvh;
  overflow-y: auto;
  background: var(--bg-modal);
  border: 2px solid var(--danger);
  border-radius: 22px;
  padding: 1.65rem 1.55rem;
  box-shadow:
    0 24px 70px rgba(0, 0, 0, 0.75),
    0 0 36px var(--danger-bg);
  color: var(--text);
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.confirm-badge {
  width: 56px;
  height: 56px;
  margin: 0 auto;
  border-radius: 16px;
  background: var(--danger-bg);
  border: 1px solid var(--danger-border);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.7rem;
}

.confirm-dialog h3 {
  margin: 0;
  font-family: 'Manrope', sans-serif;
  font-size: 1.18rem;
  font-weight: 800;
  color: var(--danger);
}

.confirm-desc,
.confirm-warn {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.5;
  color: var(--text-dim);
}

.confirm-list {
  margin: 0;
  padding: 0.7rem 1rem 0.7rem 1.85rem;
  border-radius: 12px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  text-align: left;
  font-size: 0.82rem;
  line-height: 1.6;
  color: var(--text);
}

.confirm-actions {
  display: flex;
  gap: 0.65rem;
  margin-top: 0.35rem;
}

.btn-confirm-cancel,
.btn-confirm-delete {
  flex: 1;
  min-width: 0;
  padding: 0.68rem 0.9rem;
  border-radius: 12px;
  font-size: 0.86rem;
  font-weight: 700;
  cursor: pointer;
  transition: var(--transition-fast);
}

.btn-confirm-cancel {
  background: var(--bg-card);
  border: 1px solid var(--outline-strong);
  color: var(--text);
}

.btn-confirm-cancel:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.btn-confirm-delete {
  background: var(--danger);
  border: 1px solid var(--danger);
  color: var(--text-inverse);
}

.btn-confirm-delete:hover {
  filter: brightness(1.08);
}

@media (max-width: 420px) {
  .confirm-actions {
    flex-direction: column-reverse;
  }
}
</style>
