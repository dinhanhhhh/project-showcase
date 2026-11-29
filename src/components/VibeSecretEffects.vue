<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { applyThemeToDocument, useDevMode } from '@/composables/useHomeSettings'
import { advanceKonamiBuffer, unlockSecret, type SecretEggDefinition } from '@/utils/easter-eggs'
import { isEditableEventTarget } from '@/utils/keyboard'

interface ToastItem {
  id: number
  icon: string
  title: string
  subtitle: string
}

const route = useRoute()
const router = useRouter()
const { devMode } = useDevMode()

const isMatrixActive = ref(false)
const isAboutDevOpen = ref(false)
const toasts = ref<ToastItem[]>([])
const fpsValue = ref(60)
const viewportSize = ref('0×0')

const matrixCanvasRef = ref<HTMLCanvasElement | null>(null)
const confettiCanvasRef = ref<HTMLCanvasElement | null>(null)

let konamiBuffer: string[] = []
let toastSeq = 0
const toastTimers = new Map<number, ReturnType<typeof setTimeout>>()

// RAF loops with zero per-frame object allocation
let matrixRafId: number | null = null
let matrixDrops: Float32Array = new Float32Array(0)
let matrixCols = 0
let matrixWidth = 0
let matrixHeight = 0

let confettiRafId: number | null = null
const CONFETTI_COUNT = 70
const cfX = new Float32Array(CONFETTI_COUNT)
const cfY = new Float32Array(CONFETTI_COUNT)
const cfVx = new Float32Array(CONFETTI_COUNT)
const cfVy = new Float32Array(CONFETTI_COUNT)
const cfLife = new Float32Array(CONFETTI_COUNT)
const cfColorIdx = new Uint8Array(CONFETTI_COUNT)
const CONFETTI_COLORS = ['#6dddff', '#d277ff', '#34d399', '#fbbf24', '#fb7185', '#ffffff'] as const

let fpsRafId: number | null = null
let fpsFrameCount = 0
let fpsLastSample = 0

function pushToast(icon: string, title: string, subtitle: string) {
  const id = ++toastSeq
  toasts.value = [...toasts.value.slice(-2), { id, icon, title, subtitle }]
  const timer = setTimeout(() => {
    toasts.value = toasts.value.filter((t) => t.id !== id)
    toastTimers.delete(id)
  }, 4200)
  toastTimers.set(id, timer)
}

function stopMatrix() {
  isMatrixActive.value = false
  if (matrixRafId !== null) {
    cancelAnimationFrame(matrixRafId)
    matrixRafId = null
  }
}

function startMatrix() {
  stopMatrix()
  const canvas = matrixCanvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  isMatrixActive.value = true
  matrixWidth = canvas.width = window.innerWidth
  matrixHeight = canvas.height = window.innerHeight
  const fontSize = 15
  matrixCols = Math.max(1, Math.floor(matrixWidth / fontSize))
  matrixDrops = new Float32Array(matrixCols)
  for (let i = 0; i < matrixCols; i++) {
    matrixDrops[i] = -Math.random() * 40
  }

  const glyphs = '01アイウエオカキクケコVIBE<>/{}[]*'
  let lastTick = 0

  const renderFrame = (now: number) => {
    if (!isMatrixActive.value) return
    if (now - lastTick >= 42) {
      lastTick = now
      ctx.fillStyle = 'rgba(2, 10, 4, 0.08)'
      ctx.fillRect(0, 0, matrixWidth, matrixHeight)
      ctx.fillStyle = '#39ff14'
      ctx.font = `${fontSize}px monospace`

      for (let i = 0; i < matrixCols; i++) {
        const ch = glyphs.charAt((i * 7 + Math.floor(now * 0.02)) % glyphs.length)
        const y = matrixDrops[i] * fontSize
        if (y > 0) {
          ctx.fillText(ch, i * fontSize, y)
        }
        if (y > matrixHeight && Math.random() > 0.975) {
          matrixDrops[i] = 0
        } else {
          matrixDrops[i] += 1
        }
      }
    }
    matrixRafId = requestAnimationFrame(renderFrame)
  }

  matrixRafId = requestAnimationFrame(renderFrame)
}

function stopConfetti() {
  if (confettiRafId !== null) {
    cancelAnimationFrame(confettiRafId)
    confettiRafId = null
  }
}

function launchPartyConfetti() {
  stopConfetti()
  const canvas = confettiCanvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const width = (canvas.width = window.innerWidth)
  const height = (canvas.height = window.innerHeight)

  for (let i = 0; i < CONFETTI_COUNT; i++) {
    cfX[i] = width * (0.2 + Math.random() * 0.6)
    cfY[i] = height * 0.25 + (Math.random() - 0.5) * 80
    cfVx[i] = (Math.random() - 0.5) * 9
    cfVy[i] = -4 - Math.random() * 7
    cfLife[i] = 1
    cfColorIdx[i] = i % CONFETTI_COLORS.length
  }

  const renderConfetti = () => {
    ctx.clearRect(0, 0, width, height)
    let alive = false
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      if (cfLife[i] <= 0.02) continue
      alive = true
      cfX[i] += cfVx[i]
      cfY[i] += cfVy[i]
      cfVy[i] += 0.22
      cfLife[i] -= 0.012

      ctx.globalAlpha = Math.max(0, cfLife[i])
      ctx.fillStyle = CONFETTI_COLORS[cfColorIdx[i]] ?? '#6dddff'
      ctx.fillRect(cfX[i], cfY[i], 7, 7)
    }
    ctx.globalAlpha = 1

    if (alive) {
      confettiRafId = requestAnimationFrame(renderConfetti)
    } else {
      ctx.clearRect(0, 0, width, height)
      confettiRafId = null
    }
  }

  confettiRafId = requestAnimationFrame(renderConfetti)
}

function stopFpsMonitor() {
  if (fpsRafId !== null) {
    cancelAnimationFrame(fpsRafId)
    fpsRafId = null
  }
}

function startFpsMonitor() {
  stopFpsMonitor()
  if (!devMode.value || typeof window === 'undefined') return
  viewportSize.value = `${window.innerWidth}×${window.innerHeight}`
  fpsFrameCount = 0
  fpsLastSample = performance.now()

  const tickFps = (now: number) => {
    if (!devMode.value) return
    fpsFrameCount += 1
    if (now - fpsLastSample >= 500) {
      fpsValue.value = Math.min(144, Math.round((fpsFrameCount * 1000) / (now - fpsLastSample)))
      fpsFrameCount = 0
      fpsLastSample = now
    }
    fpsRafId = requestAnimationFrame(tickFps)
  }

  fpsRafId = requestAnimationFrame(tickFps)
}

function handleResize() {
  if (typeof window === 'undefined') return
  viewportSize.value = `${window.innerWidth}×${window.innerHeight}`
  if (isMatrixActive.value && matrixCanvasRef.value) {
    matrixWidth = matrixCanvasRef.value.width = window.innerWidth
    matrixHeight = matrixCanvasRef.value.height = window.innerHeight
  }
}

function handleGlobalKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (isAboutDevOpen.value) {
      isAboutDevOpen.value = false
      e.preventDefault()
      return
    }
    if (isMatrixActive.value) {
      stopMatrix()
      e.preventDefault()
      return
    }
  }

  if (e.ctrlKey || e.metaKey || e.altKey || isEditableEventTarget(e.target)) return
  const res = advanceKonamiBuffer(konamiBuffer, e.key)
  konamiBuffer = res.nextBuffer
  if (res.matched) {
    applyThemeToDocument('retro')
    try {
      localStorage.setItem('vibe:theme', 'retro')
    } catch {
      // Ignore storage restriction
    }
    unlockSecret('konami_crt')
    window.dispatchEvent(new CustomEvent('vibe:theme-retro-activated'))
    launchPartyConfetti()
    pushToast('🕹️', 'Konami Code Kích Hoạt!', 'Đã mở khóa giao diện bí mật Retro CRT.')
  }
}

function handleSecretEffect(event: Event) {
  const detail = (event as CustomEvent<{
    type: 'matrix' | 'party' | 'about-dev' | 'toast'
    icon?: string
    title?: string
    subtitle?: string
  }>).detail
  if (!detail) return

  if (detail.type === 'matrix') {
    if (isMatrixActive.value) {
      stopMatrix()
      pushToast('🟩', 'Matrix Rain đã tắt', 'Trở lại thực tại Vibe Platform.')
    } else {
      startMatrix()
      unlockSecret('cmd_matrix')
      pushToast('🟩', 'Wake up, Neo...', 'Nhấn ESC hoặc chạy lại /matrix để tắt.')
    }
  } else if (detail.type === 'party') {
    launchPartyConfetti()
    unlockSecret('cmd_party')
    pushToast('🎉', detail.title ?? 'Vibe Party Mode!', detail.subtitle ?? 'Chúc bạn trải nghiệm vui vẻ!')
  } else if (detail.type === 'about-dev') {
    isAboutDevOpen.value = true
    unlockSecret('cmd_about_dev')
  } else if (detail.type === 'toast' && detail.title) {
    pushToast(detail.icon ?? '🥚', detail.title, detail.subtitle ?? '')
  }
}

function handleSecretUnlocked(event: Event) {
  const secret = (event as CustomEvent<{ secret?: SecretEggDefinition }>).detail?.secret
  if (!secret) return
  pushToast(secret.icon, `Mở khóa bí mật: ${secret.title}`, secret.appName)
}

function openAchievementsPage() {
  isAboutDevOpen.value = false
  void router.push('/achievements')
}

watch(devMode, (enabled) => {
  if (enabled) startFpsMonitor()
  else stopFpsMonitor()
})

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown)
  window.addEventListener('resize', handleResize)
  window.addEventListener('vibe:secret-effect', handleSecretEffect)
  window.addEventListener('vibe:secret-unlocked', handleSecretUnlocked)
  if (devMode.value) {
    startFpsMonitor()
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown)
  window.removeEventListener('resize', handleResize)
  window.removeEventListener('vibe:secret-effect', handleSecretEffect)
  window.removeEventListener('vibe:secret-unlocked', handleSecretUnlocked)
  stopMatrix()
  stopConfetti()
  stopFpsMonitor()
  for (const timer of toastTimers.values()) {
    clearTimeout(timer)
  }
  toastTimers.clear()
})
</script>

<template>
  <Teleport to="body">
    <canvas
      v-show="isMatrixActive"
      ref="matrixCanvasRef"
      class="secret-canvas matrix-canvas"
      aria-hidden="true"
    />
    <canvas
      ref="confettiCanvasRef"
      class="secret-canvas confetti-canvas"
      aria-hidden="true"
    />

    <button
      v-if="isMatrixActive"
      type="button"
      class="exit-matrix-pill"
      @click="stopMatrix"
    >
      ✕ Thoát Matrix (ESC)
    </button>

    <!-- Dev Telemetry HUD -->
    <aside
      v-if="devMode"
      class="dev-telemetry-pill"
      aria-label="Thông số nhà phát triển"
    >
      <span>⚡ {{ fpsValue }} FPS</span>
      <span>📐 {{ viewportSize }}</span>
      <span>🧭 {{ route.path }}</span>
    </aside>

    <!-- Toast thông báo Easter Egg -->
    <div
      class="secret-toast-stack"
      aria-live="polite"
    >
      <div
        v-for="t in toasts"
        :key="t.id"
        class="secret-toast"
      >
        <span class="toast-icon">{{ t.icon }}</span>
        <div class="toast-copy">
          <strong>{{ t.title }}</strong>
          <small>{{ t.subtitle }}</small>
        </div>
      </div>
    </div>

    <!-- Modal /about-dev: Mini CV Tác giả -->
    <div
      v-if="isAboutDevOpen"
      class="dev-modal-backdrop"
      @click.self="isAboutDevOpen = false"
    >
      <article
        class="dev-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-dev-title"
      >
        <header class="dev-modal-head">
          <div class="dev-avatar">
            TĐA
          </div>
          <div>
            <h2 id="about-dev-title">
              Trương Đình Anh
            </h2>
            <p>Fullstack / Frontend Developer · Tác giả Vibe Platform</p>
          </div>
          <button
            type="button"
            class="dev-close"
            aria-label="Đóng thông tin tác giả"
            @click="isAboutDevOpen = false"
          >
            ✕
          </button>
        </header>

        <p class="dev-summary">
          Vibe Platform là bộ sưu tập 10 mini-app &amp; game tương tác chạy 100% client-side, nhấn mạnh kiến trúc sạch (Zero-any TypeScript, tách Engine thuần, Zod validation, Canvas 2.5D 60fps, Web Audio &amp; AI Minimax).
        </p>

        <div class="dev-stack-pills">
          <span>Vue 3 Composition API</span>
          <span>TypeScript Strict</span>
          <span>Pinia Persist</span>
          <span>Zod Schema</span>
          <span>Web Audio Synth</span>
          <span>Canvas 2.5D</span>
        </div>

        <div class="dev-modal-actions">
          <button
            type="button"
            class="dev-btn-primary"
            @click="openAchievementsPage"
          >
            🏆 Xem Hồ sơ &amp; Thành tựu
          </button>
          <button
            type="button"
            class="dev-btn-ghost"
            @click="isAboutDevOpen = false"
          >
            Đóng (ESC)
          </button>
        </div>
      </article>
    </div>
  </Teleport>
</template>

<style scoped>
.secret-canvas {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.matrix-canvas {
  z-index: 9990;
  opacity: 0.34;
}

.confetti-canvas {
  z-index: 9995;
}

.exit-matrix-pill {
  position: fixed;
  top: 14px;
  right: 16px;
  z-index: 9996;
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  background: var(--bg-modal);
  border: 1px solid var(--primary);
  color: var(--primary);
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

.dev-telemetry-pill {
  position: fixed;
  bottom: 12px;
  left: 14px;
  z-index: 9992;
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.34rem 0.75rem;
  border-radius: 999px;
  background: var(--bg-modal);
  border: 1px solid var(--outline-strong);
  color: var(--primary);
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.72rem;
  font-weight: 700;
  box-shadow: var(--shadow-card);
  pointer-events: none;
}

.secret-toast-stack {
  position: fixed;
  top: 14px;
  right: 14px;
  z-index: 10005;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-width: min(340px, calc(100vw - 28px));
  pointer-events: none;
}

.secret-toast {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.65rem 0.9rem;
  border-radius: 14px;
  background: var(--bg-modal);
  border: 1px solid var(--outline-strong);
  box-shadow: var(--shadow-card);
  color: var(--text);
}

.toast-icon {
  font-size: 1.35rem;
  flex-shrink: 0;
}

.toast-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.toast-copy strong {
  font-size: 0.82rem;
  color: var(--primary);
}

.toast-copy small {
  font-size: 0.72rem;
  color: var(--text-dim);
}

.dev-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10010;
  background: rgba(3, 8, 20, 0.75);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.dev-modal-card {
  width: 100%;
  max-width: 480px;
  max-height: 90dvh;
  overflow-y: auto;
  border-radius: 22px;
  background: var(--bg-modal);
  border: 1px solid var(--outline-strong);
  padding: 1.45rem;
  color: var(--text);
  display: flex;
  flex-direction: column;
  gap: 1rem;
  box-shadow: var(--shadow-card);
}

.dev-modal-head {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.dev-avatar {
  width: 46px;
  height: 46px;
  border-radius: 13px;
  background: linear-gradient(135deg, var(--primary), var(--accent));
  color: var(--text-inverse);
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.dev-modal-head h2 {
  font-family: 'Manrope', sans-serif;
  font-size: 1.15rem;
  margin: 0;
}

.dev-modal-head p {
  font-size: 0.78rem;
  color: var(--text-dim);
}

.dev-close {
  margin-left: auto;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  color: var(--text-dim);
  cursor: pointer;
}

.dev-summary {
  font-size: 0.86rem;
  line-height: 1.55;
  color: var(--text-dim);
}

.dev-stack-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.42rem;
}

.dev-stack-pills span {
  padding: 0.25rem 0.62rem;
  border-radius: 999px;
  background: var(--primary-soft);
  border: 1px solid var(--outline-strong);
  color: var(--primary);
  font-size: 0.74rem;
  font-weight: 700;
}

.dev-modal-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  justify-content: flex-end;
}

.dev-btn-primary,
.dev-btn-ghost {
  padding: 0.55rem 1rem;
  border-radius: 11px;
  font-weight: 700;
  font-size: 0.84rem;
  cursor: pointer;
}

.dev-btn-primary {
  background: var(--primary);
  border: none;
  color: var(--text-inverse);
}

.dev-btn-ghost {
  background: var(--bg-card);
  border: 1px solid var(--outline);
  color: var(--text);
}
</style>
