<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useIntervalFn } from '@vueuse/core'
import { useNeonTypingStore } from '@/stores/neonTyping'
import { copyTextWithFallback } from '@/utils/clipboard'
import { getDailyDateKey } from '@/utils/daily-seed'
import { unlockSecret } from '@/utils/easter-eggs'
import { hasOpenDialog } from '@/utils/keyboard'
import TypingHistoryChart from './components/TypingHistoryChart.vue'
import { useTypingAudio } from './composables/useTypingAudio'
import {
  WORD_PACK_LIST,
  calculateAccuracy,
  calculateTypingRank,
  calculateWPM,
  computeAverageWpm,
  createDailyWords,
  createInitialState,
  formatTypingSummaryText,
  getRandomWords,
} from './engine'
import type { GameState, TypingMode, WordPackId } from './types'

type DurationOption = 15 | 30 | 60

const MAX_HEARTS = 3

const store = useNeonTypingStore()
const { playKeyClick, playWordComplete, playError, playGameOver } = useTypingAudio()
const todayKey = getDailyDateKey()

const typingMode = ref<TypingMode>('timed')
const selectedDuration = ref<DurationOption>(30)
const state = ref<GameState>(createInitialState(40, store.preferredPack, 30))
const inputRef = ref<HTMLInputElement | null>(null)
const timerRef = ref<number>(30)
const elapsedSuddenDeathSec = ref<number>(0)
const heartsLeft = ref<number>(MAX_HEARTS)
const combo = ref(0)
const maxCombo = ref(0)
const recentResults = ref<Array<{ word: string; ok: boolean }>>([])
const isShaking = ref(false)
const copiedResult = ref(false)
const isOverdriveX2 = ref(false)

let shakeTimer: ReturnType<typeof setTimeout> | null = null
let shakeRafId: number | null = null
let copyResultTimer: ReturnType<typeof setTimeout> | null = null

const dailyBestWpm = computed(() => store.dailyBestByDate?.[todayKey] ?? 0)

const { pause, resume } = useIntervalFn(
  () => {
    if (typingMode.value !== 'sudden_death') {
      if (timerRef.value > 0) {
        timerRef.value -= 1
        state.value.timeLeft = timerRef.value
      }
      if (timerRef.value <= 0) {
        finishGame()
      }
    } else {
      elapsedSuddenDeathSec.value += 1
    }
  },
  1000,
  { immediate: false },
)

const currentWord = computed(() => state.value.words[state.value.currentIndex] ?? '')
const upcomingWords = computed(() =>
  state.value.words.slice(state.value.currentIndex + 1, state.value.currentIndex + 6),
)

const activeElapsedSeconds = computed(() =>
  typingMode.value === 'sudden_death'
    ? elapsedSuddenDeathSec.value
    : Math.max(0, (typingMode.value === 'daily_seed' ? 30 : selectedDuration.value) - timerRef.value),
)

const wpmRealtime = computed(() =>
  calculateWPM(state.value.score.correctCount, Math.max(1, activeElapsedSeconds.value)),
)

const liveAccuracy = computed(() =>
  calculateAccuracy(state.value.score.correctCount, state.value.score.totalTyped),
)

const finalRank = computed(() =>
  calculateTypingRank(state.value.score.wpm, state.value.score.accuracy),
)

const progressPercent = computed(() => {
  if (typingMode.value === 'sudden_death') {
    return (heartsLeft.value / MAX_HEARTS) * 100
  }
  const totalSec = typingMode.value === 'daily_seed' ? 30 : selectedDuration.value
  return Math.max(0, Math.min(100, (timerRef.value / totalSec) * 100))
})

const inputProgressPercent = computed(() => {
  const len = currentWord.value.length
  if (len === 0) return 0
  return Math.min(100, (state.value.inputValue.trim().length / len) * 100)
})

const characterStates = computed(() => {
  const target = currentWord.value
  const typed = state.value.inputValue
  return target.split('').map((ch, idx) => {
    if (idx >= typed.length) return { char: ch, status: 'pending' as const }
    return {
      char: ch,
      status: typed[idx] === ch ? ('correct' as const) : ('wrong' as const),
    }
  })
})

const extraTypedChars = computed(() => {
  const typed = state.value.inputValue.trim()
  if (typed.length <= currentWord.value.length) return ''
  return typed.slice(currentWord.value.length)
})

function resetGame(autoFocus = true) {
  pause()
  if (typingMode.value === 'daily_seed') {
    const seededWords = createDailyWords(todayKey, store.preferredPack, 80)
    state.value = createInitialState(80, store.preferredPack, 30, seededWords)
    timerRef.value = 30
  } else {
    state.value = createInitialState(40, store.preferredPack, selectedDuration.value)
    timerRef.value = selectedDuration.value
  }
  elapsedSuddenDeathSec.value = 0
  heartsLeft.value = MAX_HEARTS
  combo.value = 0
  maxCombo.value = 0
  recentResults.value = []
  isOverdriveX2.value = false
  if (autoFocus) {
    void nextTick(() => inputRef.value?.focus())
  }
}

function setMode(mode: TypingMode) {
  if (typingMode.value === mode) return
  typingMode.value = mode
  resetGame(true)
}

function setDuration(seconds: DurationOption) {
  typingMode.value = 'timed'
  selectedDuration.value = seconds
  resetGame(true)
}

function selectPack(pack: WordPackId) {
  store.setPack(pack)
  resetGame(true)
}

function triggerInputShake() {
  isShaking.value = false
  if (shakeTimer) clearTimeout(shakeTimer)
  if (shakeRafId !== null) {
    cancelAnimationFrame(shakeRafId)
    shakeRafId = null
  }
  shakeRafId = requestAnimationFrame(() => {
    shakeRafId = null
    isShaking.value = true
    shakeTimer = setTimeout(() => {
      isShaking.value = false
    }, 320)
  })
}

function handleInput(e: Event) {
  if (state.value.isFinished) return

  const val = (e.target as HTMLInputElement).value

  // Tự động bắt đầu đếm giờ ngay khi người dùng gõ ký tự đầu tiên
  if (!state.value.isActive && val.trim().length > 0) {
    state.value.isActive = true
    resume()
  }

  // Easter egg: gõ bí danh tác giả để bật Neon Overdrive x2 WPM
  if (val.trim().toLowerCase() === 'truongdinhanh') {
    isOverdriveX2.value = true
    state.value.inputValue = ''
    unlockSecret('typing_author_code')
    playWordComplete(store.soundEnabled, 8)
    window.dispatchEvent(
      new CustomEvent('vibe:secret-effect', {
        detail: {
          type: 'toast',
          icon: '⚡',
          title: 'Neon Overdrive x2 Kích Hoạt!',
          subtitle: 'Bí danh truongdinhanh — nhân đôi WPM ván này!',
        },
      }),
    )
    return
  }

  if (!val.endsWith(' ')) {
    playKeyClick(store.soundEnabled)
    return
  }

  const typed = val.trim()
  if (typed.length === 0) {
    state.value.inputValue = ''
    return
  }

  const isCorrect = typed === currentWord.value
  if (isCorrect) {
    state.value.score.correctCount += 1
    combo.value += 1
    if (combo.value > maxCombo.value) {
      maxCombo.value = combo.value
    }
    playWordComplete(store.soundEnabled, combo.value)
  } else {
    combo.value = 0
    triggerInputShake()
    playError(store.soundEnabled)
    if (typingMode.value === 'sudden_death') {
      heartsLeft.value = Math.max(0, heartsLeft.value - 1)
    }
  }

  recentResults.value = [...recentResults.value.slice(-7), { word: currentWord.value, ok: isCorrect }]
  state.value.score.totalTyped += 1
  state.value.score.accuracy = calculateAccuracy(
    state.value.score.correctCount,
    state.value.score.totalTyped,
  )
  state.value.currentIndex += 1
  state.value.inputValue = ''

  if (typingMode.value === 'sudden_death' && heartsLeft.value <= 0) {
    finishGame()
    return
  }

  if (state.value.currentIndex + 10 >= state.value.words.length) {
    if (typingMode.value === 'daily_seed') {
      const roundIdx = Math.floor(state.value.words.length / 40)
      state.value.words.push(...createDailyWords(`${todayKey}-ext${roundIdx}`, store.preferredPack, 40))
    } else {
      state.value.words.push(...getRandomWords(20, store.preferredPack))
    }
  }
}

function finishGame() {
  pause()
  state.value.isActive = false
  state.value.isFinished = true
  const spent =
    typingMode.value === 'sudden_death'
      ? Math.max(1, elapsedSuddenDeathSec.value)
      : typingMode.value === 'daily_seed'
        ? 30
        : selectedDuration.value
  const baseWpm = calculateWPM(state.value.score.correctCount, spent)
  state.value.score.wpm = isOverdriveX2.value ? baseWpm * 2 : baseWpm
  state.value.score.accuracy = calculateAccuracy(
    state.value.score.correctCount,
    state.value.score.totalTyped,
  )

  if (typingMode.value === 'daily_seed') {
    store.recordDailyResult(
      state.value.score.wpm,
      state.value.score.accuracy,
      store.preferredPack,
      todayKey,
    )
  } else if (typingMode.value === 'timed') {
    store.recordTimedResult(
      state.value.score.wpm,
      state.value.score.accuracy,
      store.preferredPack,
    )
  } else {
    store.recordSuddenDeathResult(
      state.value.score.correctCount,
      state.value.score.wpm,
      state.value.score.accuracy,
      store.preferredPack,
    )
  }

  playGameOver(store.soundEnabled)
}

const averageWpm = computed(() => computeAverageWpm(store.history ?? []))
const maxHistoryWpm = computed(() =>
  Math.max(40, ...(store.history ?? []).map((item) => item.wpm)),
)

function handleGlobalKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && !hasOpenDialog()) {
    e.preventDefault()
    resetGame(true)
  }
}

onMounted(() => {
  resetGame(true)
  window.addEventListener('keydown', handleGlobalKeydown)
})

onUnmounted(() => {
  pause()
  window.removeEventListener('keydown', handleGlobalKeydown)
  if (shakeTimer) clearTimeout(shakeTimer)
  if (shakeRafId !== null) cancelAnimationFrame(shakeRafId)
  if (copyResultTimer) clearTimeout(copyResultTimer)
})

async function copyTypingResult() {
  const summary = formatTypingSummaryText({
    mode: typingMode.value,
    wpm: state.value.score.wpm,
    accuracy: state.value.score.accuracy,
    rank: finalRank.value,
    maxCombo: maxCombo.value,
    pack: store.preferredPack,
    durationSeconds: selectedDuration.value,
    elapsedSeconds: elapsedSuddenDeathSec.value,
    dateKey: todayKey,
  })
  const ok = await copyTextWithFallback(summary)
  if (!ok) return
  copiedResult.value = true
  if (copyResultTimer) clearTimeout(copyResultTimer)
  copyResultTimer = setTimeout(() => {
    copiedResult.value = false
  }, 2200)
}
</script>

<template>
  <div class="typing-page">
    <div class="typing-shell">
      <header class="top-nav">
        <RouterLink
          to="/"
          class="back-btn"
        >
          ← Về Launcher
        </RouterLink>

        <div class="title-block">
          <h1>⌨️ Neon Speed Typist</h1>
          <p>5 bộ từ vựng (gồm Tiếng Việt có dấu) · Biểu đồ WPM 10 ván · Nhấn <kbd>Esc</kbd> làm mới</p>
        </div>

        <button
          type="button"
          class="sound-btn"
          :class="{ muted: !store.soundEnabled }"
          @click="store.toggleSound()"
        >
          {{ store.soundEnabled ? '🔊 Phím cơ' : '🔇 Tắt âm' }}
        </button>
      </header>

      <!-- Thanh chọn Chế độ & Bộ từ vựng -->
      <section class="config-strip">
        <div
          class="segmented"
          role="group"
          aria-label="Chọn chế độ chơi"
        >
          <button
            type="button"
            :class="{ active: typingMode === 'timed' }"
            @click="setMode('timed')"
          >
            ⏱️ Tính giờ
          </button>
          <button
            type="button"
            :class="{ active: typingMode === 'daily_seed' }"
            @click="setMode('daily_seed')"
          >
            📅 Daily Seed
          </button>
          <button
            type="button"
            :class="{ active: typingMode === 'sudden_death' }"
            @click="setMode('sudden_death')"
          >
            💀 Sudden Death
          </button>
        </div>

        <div
          v-if="typingMode === 'timed'"
          class="segmented"
          role="group"
          aria-label="Chọn thời lượng"
        >
          <button
            v-for="sec in ([15, 30, 60] as const)"
            :key="sec"
            type="button"
            :class="{ active: selectedDuration === sec }"
            @click="setDuration(sec)"
          >
            {{ sec }}s
          </button>
        </div>

        <div
          class="pack-pills"
          role="group"
          aria-label="Chọn bộ từ vựng"
        >
          <button
            v-for="pack in WORD_PACK_LIST"
            :key="pack.id"
            type="button"
            :class="{ active: store.preferredPack === pack.id }"
            @click="selectPack(pack.id)"
          >
            {{ pack.icon }} {{ pack.label }}
          </button>
        </div>
      </section>

      <!-- Thanh Telemetry 5 chỉ số -->
      <section class="stats-bar glass-card">
        <div class="stat-cell">
          <span class="label">{{ typingMode === 'sudden_death' ? 'SINH MẠNG' : 'THỜI GIAN' }}</span>
          <strong
            v-if="typingMode !== 'sudden_death'"
            class="val"
            :class="{ danger: timerRef <= 10 && state.isActive }"
          >
            {{ timerRef }}s
          </strong>
          <strong
            v-else
            class="val hearts"
            :class="{ danger: heartsLeft === 1 }"
          >
            {{ '❤️'.repeat(heartsLeft) }}{{ '🖤'.repeat(MAX_HEARTS - heartsLeft) }}
          </strong>
        </div>
        <div class="stat-cell featured">
          <span class="label">WPM</span>
          <strong class="val neon">
            {{ state.isFinished ? state.score.wpm : state.isActive ? wpmRealtime : 0 }}
          </strong>
        </div>
        <div class="stat-cell">
          <span class="label">CHÍNH XÁC</span>
          <strong class="val">{{ liveAccuracy }}%</strong>
        </div>
        <div class="stat-cell">
          <span class="label">COMBO</span>
          <strong class="val combo">{{ combo }} 🔥</strong>
        </div>
        <div class="stat-cell">
          <span class="label">
            {{ typingMode === 'daily_seed' ? 'DAILY PB' : typingMode === 'timed' ? 'KỶ LỤC' : 'KỶ LỤC TỪ' }}
          </span>
          <strong class="val accent">
            {{ typingMode === 'daily_seed' ? dailyBestWpm : typingMode === 'timed' ? store.bestWpm : store.bestSuddenDeathWords }}
          </strong>
        </div>
      </section>

      <!-- Thanh tiến trình thời gian / sinh mạng -->
      <div class="time-track">
        <div
          class="time-fill"
          :class="{
            danger:
              (typingMode !== 'sudden_death' && timerRef <= 10 && state.isActive) ||
              (typingMode === 'sudden_death' && heartsLeft <= 1),
          }"
          :style="{ width: `${progressPercent}%` }"
        />
      </div>

      <!-- Khu vực chơi chính -->
      <main
        v-if="!state.isFinished"
        class="arena-card glass-card"
      >
        <div
          v-if="recentResults.length > 0"
          class="recent-strip"
        >
          <span
            v-for="(item, idx) in recentResults"
            :key="`${item.word}-${idx}`"
            class="recent-word"
            :class="item.ok ? 'ok' : 'bad'"
          >
            {{ item.word }}
          </span>
        </div>

        <div class="target-stage">
          <div
            class="target-word"
            aria-live="polite"
          >
            <span
              v-for="(c, idx) in characterStates"
              :key="idx"
              class="char"
              :class="c.status"
            >{{ c.char }}</span>
            <span
              v-if="extraTypedChars"
              class="char wrong extra"
            >{{ extraTypedChars }}</span>
          </div>

          <div class="upcoming-row">
            <span
              v-for="(w, idx) in upcomingWords"
              :key="`${w}-${idx}`"
              class="upcoming-word"
            >{{ w }}</span>
          </div>
        </div>

        <div
          class="input-wrap"
          :class="{ shake: isShaking }"
        >
          <input
            ref="inputRef"
            v-model="state.inputValue"
            type="text"
            placeholder="Gõ từ ở trên rồi nhấn Space..."
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            @input="handleInput"
          >
          <div
            class="input-glow-bar"
            :style="{ width: `${inputProgressPercent}%` }"
          />
        </div>

        <div class="arena-footer">
          <span class="hint-text">
            Mẹo: Nhấn <kbd>Space</kbd> để chốt từng từ ·
            <strong v-if="typingMode === 'sudden_death'">Sai 3 từ sẽ kết thúc · Đã sống sót {{ elapsedSuddenDeathSec }}s</strong>
            <strong v-else>{{ state.isActive ? 'Đang chạy ⚡' : 'Chờ gõ phím đầu tiên' }}</strong>
          </span>
          <button
            type="button"
            class="restart-ghost"
            @click="resetGame(true)"
          >
            🔄 Làm mới
          </button>
        </div>
      </main>

      <!-- Kết quả cuối ván với Hạng S+ đến C -->
      <section
        v-else
        class="result-card glass-card"
      >
        <div class="result-badge">
          {{
            typingMode === 'daily_seed'
              ? `📅 HOÀN THÀNH DAILY SEED ${todayKey} · PB ${dailyBestWpm} WPM`
              : typingMode === 'timed'
                ? `⚡ HOÀN THÀNH THỬ THÁCH ${selectedDuration}S`
                : `💀 SUDDEN DEATH · SỐNG SÓT ${elapsedSuddenDeathSec}S`
          }}
        </div>

        <div class="result-headline">
          <div
            class="rank-emblem"
            :class="`rank-${finalRank.replace('+', 'plus').toLowerCase()}`"
          >
            <span>RANK</span>
            <strong>{{ finalRank }}</strong>
          </div>
          <h2 class="result-wpm">
            {{ state.score.wpm }} <span>WPM</span>
            <small
              v-if="isOverdriveX2"
              class="overdrive-tag"
            >⚡ x2 OVERDRIVE</small>
          </h2>
        </div>

        <div class="result-grid">
          <div class="res-box">
            <span>Độ chính xác</span>
            <strong>{{ state.score.accuracy }}%</strong>
          </div>
          <div class="res-box">
            <span>Từ đúng / Tổng</span>
            <strong>{{ state.score.correctCount }} / {{ state.score.totalTyped }}</strong>
          </div>
          <div class="res-box">
            <span>Combo cao nhất</span>
            <strong class="combo">{{ maxCombo }} 🔥</strong>
          </div>
          <div class="res-box">
            <span>Kỷ lục cá nhân (Tổng {{ store.totalGamesPlayed }} ván)</span>
            <strong class="accent">
              {{ store.bestWpm }} WPM · {{ store.bestSuddenDeathWords }} từ SD
            </strong>
          </div>
        </div>

        <div class="result-actions">
          <button
            type="button"
            class="cta-retry"
            @click="resetGame(true)"
          >
            ⚡ Thử lại ngay
          </button>
          <button
            type="button"
            class="cta-copy"
            @click="copyTypingResult"
          >
            {{ copiedResult ? '✅ Đã chép kết quả' : '📋 Chép kết quả' }}
          </button>
        </div>
      </section>

      <!-- Biểu đồ lịch sử 10 ván WPM gần nhất -->
      <TypingHistoryChart
        :history="store.history ?? []"
        :average-wpm="averageWpm"
        :max-history-wpm="maxHistoryWpm"
        @clear-history="store.clearHistory()"
      />
    </div>
  </div>
</template>

<style scoped>
.typing-page {
  min-height: 100dvh;
  width: 100%;
  overflow-x: clip;
  background: var(--bg);
  color: var(--text);
  padding: 0.75rem 1.1rem 1rem;
  display: flex;
  justify-content: center;
  font-family: 'Inter', sans-serif;
}

.typing-shell {
  width: 100%;
  max-width: 960px;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.top-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.back-btn,
.sound-btn {
  padding: 0.44rem 0.85rem;
  border-radius: 12px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  color: var(--primary);
  text-decoration: none;
  font-weight: 600;
  font-size: 0.84rem;
  cursor: pointer;
  flex-shrink: 0;
}

.sound-btn.muted {
  color: var(--text-dim);
}

.title-block {
  text-align: center;
  flex: 1;
  min-width: 0;
}

.title-block h1 {
  font-family: 'Manrope', sans-serif;
  font-size: clamp(1.25rem, 2.5vw, 1.7rem);
  font-weight: 800;
  line-height: 1.15;
}

.title-block p {
  font-size: 0.78rem;
  color: var(--text-dim);
}

.config-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.segmented,
.pack-pills {
  display: flex;
  gap: 0.25rem;
  padding: 0.25rem;
  border-radius: 12px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  flex-wrap: wrap;
}

.segmented button,
.pack-pills button {
  padding: 0.4rem 0.72rem;
  border-radius: 9px;
  border: none;
  background: transparent;
  color: var(--text-dim);
  font-weight: 700;
  font-size: 0.8rem;
  cursor: pointer;
  transition: var(--transition-fast);
}

.segmented button.active,
.pack-pills button.active {
  background: var(--primary);
  color: var(--text-inverse);
}

.stats-bar {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.6rem;
  padding: 0.72rem 1rem;
}

.stat-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.15rem;
}

.stat-cell .label {
  font-size: 0.64rem;
  letter-spacing: 1px;
  color: var(--text-dim);
  font-weight: 700;
  white-space: nowrap;
}

.stat-cell .val {
  font-family: 'Manrope', sans-serif;
  font-size: 1.32rem;
  font-weight: 800;
}

.val.hearts {
  font-size: 1.15rem;
  letter-spacing: 2px;
}

.val.neon {
  color: var(--primary);
  text-shadow: 0 0 18px var(--primary-glow);
}

.val.combo,
.combo {
  color: var(--warning);
}

.val.accent,
.accent {
  color: var(--accent);
}

.val.danger {
  color: var(--danger);
  animation: pulseWarn 0.8s infinite;
}

@keyframes pulseWarn {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}

.time-track {
  height: 6px;
  border-radius: 99px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  overflow: hidden;
}

.time-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--primary), var(--accent));
  transition: width 0.3s linear;
}

.time-fill.danger {
  background: var(--danger);
}

.arena-card {
  padding: 1.45rem 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.05rem;
}

.recent-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem;
}

.recent-word {
  padding: 0.18rem 0.55rem;
  border-radius: 8px;
  font-size: 0.78rem;
  font-weight: 600;
}

.recent-word.ok {
  background: rgba(52, 211, 153, 0.14);
  color: var(--success);
}

.recent-word.bad {
  background: var(--danger-bg);
  color: var(--danger);
  text-decoration: line-through;
}

.target-stage {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}

.target-word {
  font-family: 'JetBrains Mono', 'Manrope', monospace;
  font-size: clamp(2rem, 5vw, 3.2rem);
  font-weight: 800;
  letter-spacing: 0.04em;
  padding: 0.65rem 1.4rem;
  border-radius: 18px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline-strong);
  box-shadow: 0 0 28px var(--primary-soft);
}

.char.pending {
  color: var(--text-dim);
}

.char.correct {
  color: var(--success);
  text-shadow: 0 0 12px rgba(52, 211, 153, 0.45);
}

.char.wrong {
  color: var(--danger);
  text-decoration: underline;
}

.upcoming-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.8rem;
}

.upcoming-word {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.95rem;
  color: var(--text-muted);
}

.input-wrap {
  position: relative;
  width: 100%;
  overflow: hidden;
  border-radius: 14px;
}

.input-wrap.shake {
  animation: inputShake 0.3s ease;
}

@keyframes inputShake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-7px); }
  75% { transform: translateX(7px); }
}

.input-wrap input {
  width: 100%;
  padding: 1.05rem 1.25rem;
  background: var(--bg-input);
  border: 1.5px solid var(--outline);
  border-radius: 14px;
  color: var(--text);
  font-size: 1.15rem;
  font-family: 'JetBrains Mono', monospace;
  text-align: center;
  outline: none;
  transition: var(--transition-fast);
}

.input-wrap input:focus {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--primary-soft);
}

.input-glow-bar {
  position: absolute;
  bottom: 0;
  left: 0;
  height: 3px;
  background: linear-gradient(90deg, var(--primary), var(--accent));
  transition: width 0.12s ease;
}

.arena-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.hint-text {
  font-size: 0.84rem;
  color: var(--text-dim);
}

.hint-text kbd {
  padding: 0.14rem 0.45rem;
  border-radius: 6px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  color: var(--text);
  font-size: 0.76rem;
}

.restart-ghost {
  padding: 0.5rem 0.95rem;
  border-radius: 10px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  color: var(--primary);
  font-weight: 700;
  font-size: 0.84rem;
  cursor: pointer;
}

.result-card {
  padding: 1.25rem 1.4rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.85rem;
}

.result-badge {
  padding: 0.26rem 0.8rem;
  border-radius: 999px;
  background: var(--primary-soft);
  border: 1px solid var(--outline-strong);
  color: var(--primary);
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 1px;
}

.result-headline {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1.1rem;
  flex-wrap: wrap;
}

.rank-emblem {
  width: 64px;
  height: 64px;
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: var(--bg-sidebar);
  border: 2px solid var(--primary);
  box-shadow: 0 0 22px var(--primary-glow);
}

.rank-emblem span {
  font-size: 0.58rem;
  letter-spacing: 1.1px;
  color: var(--text-dim);
  font-weight: 700;
}

.rank-emblem strong {
  font-family: 'Manrope', sans-serif;
  font-size: 1.75rem;
  line-height: 1;
  color: var(--primary);
}

.rank-emblem.rank-splus {
  border-color: var(--warning);
  box-shadow: 0 0 28px rgba(251, 191, 36, 0.45);
}

.rank-emblem.rank-splus strong {
  color: var(--warning);
}

.rank-emblem.rank-s {
  border-color: var(--accent);
}

.rank-emblem.rank-s strong {
  color: var(--accent);
}

.result-wpm {
  font-family: 'Manrope', sans-serif;
  font-size: clamp(2.3rem, 5.5vw, 3.3rem);
  font-weight: 800;
  color: var(--primary);
  line-height: 1;
}

.result-wpm span {
  font-size: 1.05rem;
  color: var(--text-dim);
}

.overdrive-tag {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.72rem;
  letter-spacing: 1px;
  color: var(--accent);
}

.result-grid {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.65rem;
}

.res-box {
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  border-radius: 13px;
  padding: 0.68rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.16rem;
}

.res-box span {
  font-size: 0.74rem;
  color: var(--text-dim);
}

.res-box strong {
  font-family: 'Manrope', sans-serif;
  font-size: 1.05rem;
}

.result-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.65rem;
}

.cta-retry {
  padding: 0.7rem 1.6rem;
  border-radius: 13px;
  border: none;
  background: linear-gradient(135deg, var(--primary), var(--accent));
  color: var(--text-inverse);
  font-family: 'Manrope', sans-serif;
  font-size: 0.94rem;
  font-weight: 800;
  cursor: pointer;
}

.cta-copy {
  padding: 0.7rem 1.2rem;
  border-radius: 13px;
  background: var(--bg-card);
  border: 1px solid var(--outline-strong);
  color: var(--primary);
  font-family: 'Manrope', sans-serif;
  font-size: 0.9rem;
  font-weight: 700;
  cursor: pointer;
}

@media (max-width: 680px) {
  .typing-page {
    padding: 0.85rem 0.75rem 2rem;
  }

  .typing-shell {
    gap: 0.65rem;
  }

  .top-nav {
    gap: 0.5rem;
  }

  .title-block {
    order: 3;
    flex-basis: 100%;
  }

  .title-block h1 {
    font-size: 1.35rem;
  }

  .title-block p {
    font-size: 0.76rem;
  }

  .config-strip {
    gap: 0.45rem;
  }

  .segmented button,
  .pack-pills button {
    padding: 0.34rem 0.58rem;
    font-size: 0.75rem;
  }

  .stats-bar {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.3rem;
    padding: 0.7rem 0.5rem;
  }

  .stat-cell .label {
    font-size: 0.58rem;
    letter-spacing: 0.3px;
  }

  .stat-cell .val {
    font-size: 1.1rem;
  }

  .val.hearts {
    font-size: 0.82rem;
    letter-spacing: 0;
  }

  .arena-card {
    padding: 1rem 0.85rem;
    gap: 0.9rem;
  }

  .target-word {
    font-size: 1.75rem;
    padding: 0.48rem 1rem;
  }

  .upcoming-word {
    font-size: 0.82rem;
  }

  .input-wrap input {
    padding: 0.8rem 0.9rem;
    font-size: 0.96rem;
  }

  .result-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 420px) {
  .result-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
