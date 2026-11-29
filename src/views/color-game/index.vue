<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useColorGameStore } from '@/stores/colorGame'
import { copyTextWithFallback } from '@/utils/clipboard'
import { getDailyDateKey } from '@/utils/daily-seed'
import { unlockSecret } from '@/utils/easter-eggs'
import { hasOpenDialog, isEditableEventTarget } from '@/utils/keyboard'
import ColorChannelBars from './components/ColorChannelBars.vue'
import { useColorAudio } from './composables/useColorAudio'
import {
  DAILY_COLOR_ROUNDS,
  MAX_LIFELINES,
  MAX_PALETTE_HISTORY,
  TIME_ATTACK_BONUS_SECONDS,
  TIME_ATTACK_PENALTY_SECONDS,
  TIME_ATTACK_START_SECONDS,
  applyFiftyFifty,
  buildColorRound,
  buildDailyColorRound,
  buildWrongPickFeedback,
  createSwatch,
  describeColorReadingHint,
  formatColorPaletteSummary,
  formatColorSwatch,
  getComboMultiplier,
  getFormatAccuracy,
  getRoundPoints,
  isFunHexEgg,
} from './engine'
import type { ColorFormat, ColorGameMode, ColorSwatch, GridSize } from './types'

const store = useColorGameStore()
const { playCorrect, playWrong, playLifeline, playTimeUp } = useColorAudio()
const todayKey = getDailyDateKey()

const gameMode = ref<ColorGameMode>('classic')
const colorFormat = ref<ColorFormat>('rgb')
const gridSize = ref<GridSize>(6)

const target = ref<ColorSwatch>(createSwatch(109, 221, 255))
const options = ref<ColorSwatch[]>([])
const eliminatedHexes = ref<Record<string, boolean>>({})
const score = ref(0)
const streak = ref(0)
const sessionMaxStreak = ref(0)
const roundsCleared = ref(0)
const dailyRoundNumber = ref(1)
const isDailyOver = ref(false)
const lifelinesLeft = ref(MAX_LIFELINES)
const usedLifelineThisRound = ref(false)

const timeLeft = ref(TIME_ATTACK_START_SECONDS)
const isTimeAttackRunning = ref(false)
const isTimeAttackOver = ref(false)
const timeDeltaHint = ref<string | null>(null)

const statusText = ref('Quan sát thông số màu và chọn ô màu khớp nhất!')
const statusType = ref<'neutral' | 'win' | 'miss'>('neutral')
const isRoundWon = ref(false)

let nextRoundTimer: ReturnType<typeof setTimeout> | null = null
let timeAttackInterval: ReturnType<typeof setInterval> | null = null
let deltaHintTimer: ReturnType<typeof setTimeout> | null = null
let copyTimer: ReturnType<typeof setTimeout> | null = null
let paletteTimer: ReturnType<typeof setTimeout> | null = null

const isCopied = ref(false)
const isCopiedPalette = ref(false)
const isGuideOpen = ref(false)
const solvedSwatches = ref<ColorSwatch[]>([])

const displayCode = computed(() => formatColorSwatch(target.value, colorFormat.value))
const colorReadingHint = computed(() => describeColorReadingHint(target.value, colorFormat.value))

const dailyBestScore = computed(() => store.dailyBestByDate?.[todayKey] ?? 0)

const currentBestScore = computed(() => {
  if (gameMode.value === 'daily_seed') return dailyBestScore.value
  return gameMode.value === 'classic' ? store.bestClassicScore : store.bestTimeAttackScore
})

const activeMultiplier = computed(() => getComboMultiplier(streak.value))

const timeProgressPercent = computed(() =>
  Math.max(0, Math.min(100, (timeLeft.value / TIME_ATTACK_START_SECONDS) * 100)),
)

const formatAccuracies = computed(() => {
  const stats = store.formatStats ?? {
    rgb: { hits: 0, attempts: 0 },
    hex: { hits: 0, attempts: 0 },
    hsl: { hits: 0, attempts: 0 },
  }
  return (['rgb', 'hex', 'hsl'] as const).map((fmt) => ({
    format: fmt,
    label: fmt.toUpperCase(),
    attempts: stats[fmt]?.attempts ?? 0,
    accuracy: getFormatAccuracy(stats[fmt]?.hits ?? 0, stats[fmt]?.attempts ?? 0),
  }))
})

const canUseLifeline = computed(
  () =>
    !isRoundWon.value &&
    !isTimeAttackOver.value &&
    !isDailyOver.value &&
    lifelinesLeft.value > 0 &&
    !usedLifelineThisRound.value,
)

function clearTimers() {
  if (nextRoundTimer) {
    clearTimeout(nextRoundTimer)
    nextRoundTimer = null
  }
  if (timeAttackInterval) {
    clearInterval(timeAttackInterval)
    timeAttackInterval = null
  }
  if (deltaHintTimer) {
    clearTimeout(deltaHintTimer)
    deltaHintTimer = null
  }
  if (copyTimer) {
    clearTimeout(copyTimer)
    copyTimer = null
  }
  if (paletteTimer) {
    clearTimeout(paletteTimer)
    paletteTimer = null
  }
}

async function copyTargetCode() {
  isCopied.value = true
  if (copyTimer) clearTimeout(copyTimer)
  copyTimer = setTimeout(() => {
    isCopied.value = false
  }, 1600)
  await copyTextWithFallback(displayCode.value)
}

async function copySolvedPalette() {
  const text = formatColorPaletteSummary(solvedSwatches.value, score.value, gameMode.value)
  if (!text) return
  const ok = await copyTextWithFallback(text)
  if (!ok) return
  isCopiedPalette.value = true
  if (paletteTimer) clearTimeout(paletteTimer)
  paletteTimer = setTimeout(() => {
    isCopiedPalette.value = false
  }, 1800)
}

function flashTimeDelta(label: string) {
  timeDeltaHint.value = label
  if (deltaHintTimer) clearTimeout(deltaHintTimer)
  deltaHintTimer = setTimeout(() => {
    timeDeltaHint.value = null
  }, 900)
}

function startTimeAttackTicker() {
  if (timeAttackInterval) return
  isTimeAttackRunning.value = true
  timeAttackInterval = setInterval(() => {
    timeLeft.value = Math.max(0, timeLeft.value - 1)
    if (timeLeft.value <= 0) {
      finishTimeAttack()
    }
  }, 1000)
}

function finishTimeAttack() {
  clearTimers()
  isTimeAttackRunning.value = false
  isTimeAttackOver.value = true
  store.recordTimeAttack(score.value, sessionMaxStreak.value)
  playTimeUp(store.soundEnabled)
}

function startNewRound() {
  if (nextRoundTimer) {
    clearTimeout(nextRoundTimer)
    nextRoundTimer = null
  }
  const round =
    gameMode.value === 'daily_seed'
      ? buildDailyColorRound(todayKey, dailyRoundNumber.value, gridSize.value)
      : buildColorRound(gridSize.value)
  target.value = round.target
  options.value = round.options
  eliminatedHexes.value = {}
  usedLifelineThisRound.value = false
  isRoundWon.value = false
  isCopied.value = false
  statusType.value = 'neutral'
  statusText.value =
    gameMode.value === 'daily_seed'
      ? `Thử thách Hôm Nay · Câu ${dailyRoundNumber.value}/${DAILY_COLOR_ROUNDS} (Phím 1–9)`
      : 'Chọn ô màu khớp với mã bên trên (hoặc nhấn phím 1–9)!'
}

function resetSession() {
  clearTimers()
  score.value = 0
  streak.value = 0
  sessionMaxStreak.value = 0
  roundsCleared.value = 0
  dailyRoundNumber.value = 1
  isDailyOver.value = false
  lifelinesLeft.value = MAX_LIFELINES
  timeLeft.value = TIME_ATTACK_START_SECONDS
  isTimeAttackRunning.value = false
  isTimeAttackOver.value = false
  timeDeltaHint.value = null
  solvedSwatches.value = []
  isCopiedPalette.value = false
  startNewRound()
}

function setMode(mode: ColorGameMode) {
  if (gameMode.value === mode) return
  gameMode.value = mode
  resetSession()
}

function setGridSize(size: GridSize) {
  gridSize.value = size
  startNewRound()
}

function useLifeline() {
  if (!canUseLifeline.value) return
  eliminatedHexes.value = applyFiftyFifty(
    options.value,
    target.value.hex,
    eliminatedHexes.value,
  )
  lifelinesLeft.value -= 1
  usedLifelineThisRound.value = true
  statusType.value = 'neutral'
  statusText.value = '🪄 Đã loại bỏ 50% ô màu sai!'
  playLifeline(store.soundEnabled)
}

function handlePick(choice: ColorSwatch) {
  if (isRoundWon.value || isTimeAttackOver.value || isDailyOver.value || eliminatedHexes.value[choice.hex]) return

  if (gameMode.value === 'time_attack' && !isTimeAttackRunning.value) {
    startTimeAttackTicker()
  }

  if (choice.hex === target.value.hex) {
    store.recordAttempt(colorFormat.value, true)
    solvedSwatches.value = [target.value, ...solvedSwatches.value].slice(0, MAX_PALETTE_HISTORY)
    isRoundWon.value = true
    streak.value += 1
    roundsCleared.value += 1
    if (streak.value > sessionMaxStreak.value) {
      sessionMaxStreak.value = streak.value
    }

    const earned = getRoundPoints(gridSize.value, streak.value)
    score.value += earned
    playCorrect(store.soundEnabled, streak.value)

    if (gameMode.value === 'time_attack') {
      timeLeft.value = Math.min(60, timeLeft.value + TIME_ATTACK_BONUS_SECONDS)
      flashTimeDelta(`+${TIME_ATTACK_BONUS_SECONDS}s`)
      store.recordTimeAttack(score.value, sessionMaxStreak.value)
    } else if (gameMode.value === 'daily_seed') {
      store.recordDailyScore(score.value, sessionMaxStreak.value, todayKey)
      if (dailyRoundNumber.value >= DAILY_COLOR_ROUNDS) {
        isDailyOver.value = true
        statusType.value = 'win'
        statusText.value = `🎉 Hoàn thành Daily Seed ${todayKey}: ${score.value} điểm!`
        return
      }
      dailyRoundNumber.value += 1
    } else {
      store.recordClassic(score.value, sessionMaxStreak.value)
    }

    const mult = getComboMultiplier(streak.value)
    if (isFunHexEgg(choice.hex)) {
      unlockSecret('color_hex_pun')
      statusType.value = 'win'
      statusText.value = `🧪 Hex Pun Master! Đoán trúng mã màu hiếm ${choice.hex} (+${earned} điểm)`
    } else {
      statusType.value = 'win'
      statusText.value =
        mult > 1
          ? `Chính xác! +${earned} điểm (Combo x${mult} · Chuỗi ${streak.value} 🔥)`
          : `Chính xác! +${earned} điểm (Chuỗi thắng ${streak.value} 🔥)`
    }

    const delayMs = gameMode.value === 'time_attack' ? 650 : 1000
    nextRoundTimer = setTimeout(startNewRound, delayMs)
  } else {
    store.recordAttempt(colorFormat.value, false)
    eliminatedHexes.value = { ...eliminatedHexes.value, [choice.hex]: true }
    streak.value = 0
    score.value = Math.max(0, score.value - 1)
    playWrong(store.soundEnabled)

    if (gameMode.value === 'time_attack') {
      timeLeft.value = Math.max(0, timeLeft.value - TIME_ATTACK_PENALTY_SECONDS)
      flashTimeDelta(`-${TIME_ATTACK_PENALTY_SECONDS}s`)
      if (timeLeft.value <= 0) {
        finishTimeAttack()
        return
      }
    }

    statusType.value = 'miss'
    statusText.value = buildWrongPickFeedback(choice, target.value, colorFormat.value)
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && isGuideOpen.value) {
    e.preventDefault()
    isGuideOpen.value = false
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (isEditableEventTarget(e.target) || hasOpenDialog()) return

  if (e.key >= '1' && e.key <= '9') {
    const idx = Number(e.key) - 1
    const opt = options.value[idx]
    if (opt) {
      e.preventDefault()
      handlePick(opt)
    }
    return
  }

  const lower = e.key.toLowerCase()
  if (lower === 'h') {
    e.preventDefault()
    useLifeline()
  } else if (lower === 'r') {
    e.preventDefault()
    if (gameMode.value === 'time_attack') resetSession()
    else startNewRound()
  }
}

onMounted(() => {
  startNewRound()
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  clearTimers()
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <div class="color-page">
    <div class="color-shell">
      <header class="top-bar">
        <RouterLink
          class="back-btn"
          to="/"
        >
          ← Về Launcher
        </RouterLink>

        <div class="title-wrap">
          <h1>🎨 Color Studio Reflex</h1>
          <p>RGB · HEX · HSL · Phím tắt <kbd>1–9</kbd>, <kbd>H</kbd> (50:50), <kbd>R</kbd> đổi màu</p>
        </div>

        <div class="header-actions">
          <button
            type="button"
            class="guide-btn"
            @click="isGuideOpen = true"
          >
            ❓ Cách chơi
          </button>
          <button
            type="button"
            class="sound-btn"
            :class="{ muted: !store.soundEnabled }"
            @click="store.toggleSound()"
          >
            {{ store.soundEnabled ? '🔊' : '🔇' }}
          </button>
        </div>
      </header>

      <!-- Thanh chỉ số -->
      <section
        class="metrics-strip"
        :class="{ 'four-cols': gameMode === 'time_attack' }"
      >
        <div class="metric-pill">
          <span>Điểm</span>
          <strong>{{ score }}</strong>
        </div>
        <div
          v-if="gameMode === 'time_attack'"
          class="metric-pill timer"
          :class="{ danger: timeLeft <= 10 && isTimeAttackRunning }"
        >
          <span>Thời gian</span>
          <strong>
            {{ timeLeft }}s
            <em
              v-if="timeDeltaHint"
              class="delta-badge"
            >{{ timeDeltaHint }}</em>
          </strong>
        </div>
        <div
          v-if="gameMode === 'daily_seed'"
          class="metric-pill"
        >
          <span>Tiến độ Daily</span>
          <strong>{{ Math.min(dailyRoundNumber, DAILY_COLOR_ROUNDS) }} / {{ DAILY_COLOR_ROUNDS }}</strong>
        </div>
        <div class="metric-pill streak">
          <span>Streak</span>
          <strong>{{ streak }} 🔥 <em v-if="activeMultiplier > 1">x{{ activeMultiplier }}</em></strong>
        </div>
        <div class="metric-pill best">
          <span>{{ gameMode === 'daily_seed' ? 'Daily PB' : 'Kỷ lục' }}</span>
          <strong>{{ currentBestScore }} 🏆</strong>
        </div>
      </section>

      <!-- Thanh thời gian cho Time Attack -->
      <div
        v-if="gameMode === 'time_attack'"
        class="timer-track"
      >
        <div
          class="timer-fill"
          :class="{ danger: timeLeft <= 10 }"
          :style="{ width: `${timeProgressPercent}%` }"
        />
      </div>

      <!-- Thanh công cụ chế độ, định dạng màu, độ khó -->
      <section class="toolbar-row">
        <div class="segmented">
          <button
            type="button"
            :class="{ active: gameMode === 'classic' }"
            @click="setMode('classic')"
          >
            🎨 Tự do
          </button>
          <button
            type="button"
            :class="{ active: gameMode === 'time_attack' }"
            @click="setMode('time_attack')"
          >
            ⏱️ Time Attack 45s
          </button>
          <button
            type="button"
            :class="{ active: gameMode === 'daily_seed' }"
            @click="setMode('daily_seed')"
          >
            📅 Daily Seed
          </button>
        </div>

        <div class="segmented">
          <button
            type="button"
            :class="{ active: colorFormat === 'rgb' }"
            @click="colorFormat = 'rgb'"
          >
            RGB
          </button>
          <button
            type="button"
            :class="{ active: colorFormat === 'hex' }"
            @click="colorFormat = 'hex'"
          >
            HEX
          </button>
          <button
            type="button"
            :class="{ active: colorFormat === 'hsl' }"
            @click="colorFormat = 'hsl'"
          >
            HSL
          </button>
        </div>

        <div class="segmented">
          <button
            type="button"
            :class="{ active: gridSize === 4 }"
            @click="setGridSize(4)"
          >
            4 ô
          </button>
          <button
            type="button"
            :class="{ active: gridSize === 6 }"
            @click="setGridSize(6)"
          >
            6 ô
          </button>
          <button
            type="button"
            :class="{ active: gridSize === 9 }"
            @click="setGridSize(9)"
          >
            9 ô
          </button>
        </div>
      </section>

      <!-- Màn hình tổng kết Time Attack / Daily Seed -->
      <section
        v-if="isTimeAttackOver || isDailyOver"
        class="studio-card summary-card"
      >
        <div class="summary-badge">
          {{ isDailyOver ? `📅 HOÀN THÀNH DAILY SEED ${todayKey}!` : '⏱️ HẾT GIỜ TIME ATTACK!' }}
        </div>
        <h2 class="summary-score">
          {{ score }} <span>điểm</span>
        </h2>
        <div class="summary-grid">
          <div class="sum-box">
            <span>Số màu đoán đúng</span>
            <strong>{{ roundsCleared }} vòng</strong>
          </div>
          <div class="sum-box">
            <span>Chuỗi cao nhất</span>
            <strong>{{ sessionMaxStreak }} 🔥</strong>
          </div>
          <div class="sum-box">
            <span>{{ isDailyOver ? 'Daily PB hôm nay' : 'Kỷ lục Time Attack' }}</span>
            <strong>{{ isDailyOver ? dailyBestScore : store.bestTimeAttackScore }} 🏆</strong>
          </div>
        </div>
        <button
          type="button"
          class="replay-btn"
          @click="resetSession"
        >
          {{ isDailyOver ? '🔄 Chơi lại Daily Seed' : '⚡ Chơi lại Time Attack' }}
        </button>
      </section>

      <!-- Khu vực chơi chính -->
      <main
        v-else
        class="studio-card"
      >
        <div class="studio-workspace">
          <div class="studio-info-col">
            <div class="code-display">
              <div class="code-header-row">
                <span class="code-eyebrow">
                  MÃ MÀU MỤC TIÊU ({{ colorFormat.toUpperCase() }})
                </span>
                <button
                  type="button"
                  class="copy-code-btn"
                  @click="copyTargetCode"
                >
                  {{ isCopied ? '✅ Đã chép' : '📋 Copy mã' }}
                </button>
              </div>
              <div class="target-code">
                {{ displayCode }}
              </div>

              <div class="format-acc-strip">
                <span
                  v-for="stat in formatAccuracies"
                  :key="stat.format"
                  class="acc-pill"
                  :class="{ active: stat.format === colorFormat }"
                >
                  {{ stat.label }}:
                  <strong>{{ stat.attempts > 0 ? `${stat.accuracy}%` : '—' }}</strong>
                </span>
              </div>

              <ColorChannelBars
                :color-format="colorFormat"
                :target="target"
              />
              <p class="reading-clue">
                {{ colorReadingHint }}
              </p>
            </div>

            <div class="footer-bar">
              <p
                class="status-msg"
                :class="statusType"
              >
                {{ statusText }}
              </p>
              <div class="footer-actions">
                <button
                  type="button"
                  class="lifeline-btn"
                  :disabled="!canUseLifeline"
                  @click="useLifeline"
                >
                  🪄 50:50 ({{ lifelinesLeft }})
                </button>
                <button
                  type="button"
                  class="skip-btn"
                  @click="gameMode === 'time_attack' ? resetSession() : startNewRound()"
                >
                  {{ gameMode === 'time_attack' ? '🔄 Làm mới' : '🔄 Đổi màu' }}
                </button>
              </div>
            </div>

            <div
              v-if="solvedSwatches.length > 0"
              class="palette-strip"
            >
              <div class="palette-strip-left">
                <span class="palette-label">🎨 Đã giải ({{ solvedSwatches.length }}):</span>
                <div class="palette-dots">
                  <span
                    v-for="(sw, idx) in solvedSwatches"
                    :key="`${sw.hex}-${idx}`"
                    class="palette-dot"
                    :style="{ backgroundColor: sw.rgb }"
                    :title="sw.hex"
                  />
                </div>
              </div>
              <button
                type="button"
                class="copy-code-btn"
                @click="copySolvedPalette"
              >
                {{ isCopiedPalette ? '✅ Đã chép' : '📋 Chép bảng màu' }}
              </button>
            </div>
          </div>

          <div class="studio-grid-col">
            <div
              class="color-grid"
              :class="[
                `cols-${gridSize === 4 ? 2 : 3}`,
                { 'is-nine': gridSize === 9 },
              ]"
            >
              <button
                v-for="(item, idx) in options"
                :key="item.hex"
                type="button"
                class="color-tile"
                :class="{
                  eliminated: eliminatedHexes[item.hex] || (isRoundWon && item.hex !== target.hex),
                  winner: isRoundWon && item.hex === target.hex,
                }"
                :style="{ backgroundColor: item.rgb }"
                :aria-label="`Ô màu ${idx + 1} (Phím ${idx + 1})`"
                @click="handlePick(item)"
              >
                <span class="tile-hotkey">{{ idx + 1 }}</span>
                <span
                  v-if="eliminatedHexes[item.hex] || isRoundWon"
                  class="tile-code"
                >
                  {{ isRoundWon && item.hex === target.hex ? '✓ ' : '✕ ' }}{{ formatColorSwatch(item, colorFormat) }}
                </span>
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>

    <div
      v-if="isGuideOpen"
      class="guide-backdrop"
      @click.self="isGuideOpen = false"
    >
      <div
        class="guide-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="color-guide-title"
      >
        <div class="guide-head">
          <h2 id="color-guide-title">
            🎨 Cách đọc mã &amp; suy luận màu
          </h2>
          <button
            type="button"
            class="guide-close"
            aria-label="Đóng hướng dẫn"
            @click="isGuideOpen = false"
          >
            ✕
          </button>
        </div>
        <div class="guide-body">
          <div class="guide-block">
            <strong>1. Luật chơi</strong>
            <p>Xem mã màu mục tiêu + 3 thanh kênh ở cột trái, sau đó chọn ô màu khớp nhất ở lưới bên phải (hoặc bấm phím <kbd>1–9</kbd>).</p>
          </div>
          <div class="guide-block">
            <strong>2. Cách đọc RGB (0–255) &amp; HEX (#RRGGBB)</strong>
            <p>Ba số lần lượt là <b>Đỏ (R) · Lục (G) · Lam (B)</b>. Kênh nào lớn màu nghiêng về phía đó; trộn 2 kênh cao: <em>Đỏ+Lục = Vàng</em>, <em>Đỏ+Lam = Tím</em>, <em>Lục+Lam = Xanh ngọc</em>. Cả 3 cùng cao → sáng/trắng, cùng thấp → tối. (HEX dùng cặp <code>00→FF</code>, chữ càng cao càng mạnh).</p>
          </div>
          <div class="guide-block">
            <strong>3. Cách đọc HSL (H° · S% · L%)</strong>
            <p>Nhìn <b>vạch trắng</b> trên thanh cầu vồng <code>H°</code> để biết đúng tông gốc; <code>S%</code> cao là màu rực (thấp là xám nhạt); <code>L%</code> cao là sáng nhạt, thấp là tối đậm.</p>
          </div>
          <div class="guide-block">
            <strong>4. Mẹo loại trừ (không cần chọn bừa!)</strong>
            <p>Mỗi lần chọn sai, ô đó sẽ hiện mã màu thật và game báo ngay <em>thừa/thiếu kênh nào</em> so với mục tiêu để bạn thu hẹp lựa chọn chính xác hơn, hoặc dùng <kbd>H</kbd> cho gợi ý 50:50.</p>
          </div>
        </div>
        <button
          type="button"
          class="guide-ok-btn"
          @click="isGuideOpen = false"
        >
          Đã hiểu, chơi ngay!
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.color-page {
  min-height: 100dvh;
  width: 100%;
  overflow-x: clip;
  background: var(--bg);
  color: var(--text);
  padding: 0.75rem 1.1rem 1rem;
  font-family: 'Inter', sans-serif;
}

.color-shell {
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-shrink: 0;
}

.back-btn,
.sound-btn,
.guide-btn {
  padding: 0.42rem 0.8rem;
  border-radius: 12px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  color: var(--primary);
  text-decoration: none;
  font-weight: 600;
  font-size: 0.82rem;
  cursor: pointer;
  flex-shrink: 0;
}

.guide-btn {
  color: var(--text);
}

.guide-btn:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.sound-btn.muted {
  color: var(--text-dim);
}

.title-wrap {
  text-align: center;
  flex: 1;
  min-width: 0;
}

.title-wrap h1 {
  font-family: 'Manrope', sans-serif;
  font-size: clamp(1.25rem, 2.5vw, 1.68rem);
  font-weight: 800;
  line-height: 1.15;
}

.title-wrap p {
  font-size: 0.8rem;
  color: var(--text-dim);
}

.metrics-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.55rem;
}

.metrics-strip.four-cols {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.metric-pill {
  padding: 0.42rem 0.7rem;
  border-radius: 13px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  display: flex;
  flex-direction: column;
  align-items: center;
}

.metric-pill span {
  font-size: 0.66rem;
  color: var(--text-dim);
  text-transform: uppercase;
  font-weight: 700;
}

.metric-pill strong {
  font-family: 'Manrope', sans-serif;
  font-size: 1.08rem;
  color: var(--primary);
}

.metric-pill.timer strong {
  color: var(--text);
}

.metric-pill.timer.danger {
  border-color: var(--danger);
}

.metric-pill.timer.danger strong {
  color: var(--danger);
}

.delta-badge {
  font-style: normal;
  font-size: 0.78rem;
  margin-left: 0.3rem;
  color: var(--accent);
}

.metric-pill.streak strong {
  color: var(--warning);
}

.metric-pill.streak em {
  font-style: normal;
  font-size: 0.82rem;
  color: var(--primary);
}

.metric-pill.best strong {
  color: var(--accent);
}

.timer-track {
  height: 6px;
  border-radius: 99px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  overflow: hidden;
}

.timer-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--primary), var(--accent));
  transition: width 0.3s linear;
}

.timer-fill.danger {
  background: var(--danger);
}

.toolbar-row {
  display: flex;
  justify-content: space-between;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.segmented {
  display: flex;
  gap: 0.3rem;
  padding: 0.25rem;
  border-radius: 12px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
}

.segmented button {
  padding: 0.44rem 0.78rem;
  border-radius: 9px;
  border: none;
  background: transparent;
  color: var(--text-dim);
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  transition: var(--transition-fast);
}

.segmented button.active {
  background: var(--primary);
  color: var(--text-inverse);
}

.studio-card {
  background: var(--bg-card);
  border: 1px solid var(--outline);
  border-radius: 22px;
  padding: 1rem 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  box-shadow: var(--shadow-card);
}

.studio-workspace {
  display: grid;
  grid-template-columns: minmax(290px, 0.92fr) minmax(0, 1.08fr);
  gap: 1rem;
  align-items: stretch;
}

.studio-info-col,
.studio-grid-col {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

.studio-grid-col {
  justify-content: center;
}

.summary-card {
  text-align: center;
  align-items: center;
  padding: 1.65rem 1.35rem;
}

.summary-badge {
  padding: 0.32rem 0.9rem;
  border-radius: 999px;
  background: var(--primary-soft);
  border: 1px solid var(--outline-strong);
  color: var(--primary);
  font-size: 0.75rem;
  font-weight: 800;
}

.summary-score {
  font-family: 'Manrope', sans-serif;
  font-size: clamp(2.8rem, 6vw, 4rem);
  color: var(--primary);
  line-height: 1;
}

.summary-score span {
  font-size: 1.2rem;
  color: var(--text-dim);
}

.summary-grid {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
}

.sum-box {
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  border-radius: 14px;
  padding: 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.sum-box span {
  font-size: 0.75rem;
  color: var(--text-dim);
}

.sum-box strong {
  font-family: 'Manrope', sans-serif;
  font-size: 1.2rem;
}

.replay-btn {
  padding: 0.85rem 1.9rem;
  border-radius: 14px;
  border: none;
  background: linear-gradient(135deg, var(--primary), var(--accent));
  color: var(--text-inverse);
  font-family: 'Manrope', sans-serif;
  font-size: 1rem;
  font-weight: 800;
  cursor: pointer;
}

.code-display {
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  border-radius: 16px;
  padding: 0.9rem 1rem;
  text-align: center;
}

.code-eyebrow {
  font-size: 0.7rem;
  letter-spacing: 1.4px;
  color: var(--text-dim);
  font-weight: 700;
}

.target-code {
  font-family: 'JetBrains Mono', 'Courier New', monospace;
  font-size: clamp(1.25rem, 2.8vw, 1.85rem);
  font-weight: 800;
  color: var(--primary);
  margin: 0.25rem 0 0.65rem;
}

.color-grid {
  display: grid;
  gap: 0.75rem;
}

.color-grid.cols-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.color-grid.cols-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.color-tile {
  height: clamp(118px, 21dvh, 162px);
  border-radius: 16px;
  border: 2px solid var(--outline);
  cursor: pointer;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 0.55rem;
  transition: transform 0.18s ease, opacity 0.2s ease, box-shadow 0.2s ease;
  box-shadow: var(--shadow-card);
}

.color-grid.is-nine .color-tile {
  height: clamp(92px, 16dvh, 122px);
}

.color-tile:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: -2px;
}

.color-tile:hover:not(.eliminated):not(.winner) {
  transform: translateY(-4px) scale(1.02);
  border-color: var(--primary);
}

.color-tile.eliminated {
  opacity: 0.24;
  filter: saturate(0.55);
  transform: scale(0.96);
  cursor: not-allowed;
}

.color-tile.winner {
  border-color: var(--success);
  box-shadow: 0 0 28px var(--primary-glow);
  transform: scale(1.03);
}

.color-tile.winner .tile-code {
  border: 1px solid var(--success);
  color: var(--success);
}

.tile-code {
  padding: 0.22rem 0.6rem;
  border-radius: 8px;
  background: rgba(6, 14, 32, 0.84);
  color: #f8fafc;
  font-family: monospace;
  font-size: 0.74rem;
  font-weight: 700;
}

.footer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.status-msg {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text-dim);
}

.status-msg.win {
  color: var(--success);
}

.status-msg.miss {
  color: var(--danger);
}

.footer-actions {
  display: flex;
  gap: 0.55rem;
}

.lifeline-btn,
.skip-btn {
  padding: 0.58rem 1rem;
  border-radius: 12px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline-strong);
  color: var(--primary);
  font-weight: 700;
  font-size: 0.84rem;
  cursor: pointer;
  transition: var(--transition-fast);
}

.lifeline-btn {
  border-color: var(--accent-glow);
  color: var(--accent);
}

.lifeline-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.lifeline-btn:not(:disabled):hover {
  background: var(--accent);
  color: var(--text-inverse);
}

.skip-btn:hover {
  background: var(--primary);
  color: var(--text-inverse);
}

@media (max-width: 860px) {
  .studio-workspace {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .color-page {
    padding: 0.85rem 0.75rem 2rem;
  }

  .color-shell {
    gap: 0.65rem;
  }

  .top-bar {
    gap: 0.5rem;
  }

  .title-wrap {
    order: 3;
    flex-basis: 100%;
  }

  .title-wrap h1 {
    font-size: 1.32rem;
  }

  .title-wrap p {
    font-size: 0.74rem;
  }

  .metrics-strip {
    gap: 0.4rem;
  }

  .metric-pill {
    padding: 0.42rem 0.35rem;
    border-radius: 11px;
  }

  .metric-pill span {
    font-size: 0.6rem;
  }

  .metric-pill strong {
    font-size: 0.98rem;
  }

  .toolbar-row {
    gap: 0.45rem;
  }

  .segmented button {
    padding: 0.36rem 0.6rem;
    font-size: 0.75rem;
  }

  .studio-card {
    padding: 0.9rem;
    gap: 0.85rem;
    border-radius: 18px;
  }

  .code-display {
    padding: 0.75rem 0.7rem;
  }

  .target-code {
    font-size: 1.3rem;
    margin: 0.25rem 0 0.65rem;
  }

  .channel-bars {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.45rem;
  }

  .ch-label {
    font-size: 0.68rem;
  }

  .color-grid {
    gap: 0.65rem;
  }

  .color-grid.cols-3 {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .color-tile,
  .color-grid.is-nine .color-tile {
    height: 80px;
    border-radius: 14px;
    padding: 0.4rem;
  }

  .summary-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.code-header-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.copy-code-btn {
  padding: 0.24rem 0.62rem;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  color: var(--text);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: var(--transition-fast);
}

.copy-code-btn:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.format-acc-strip {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.75rem;
}

.acc-pill {
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  font-size: 0.74rem;
  color: var(--text-dim);
}

.acc-pill.active {
  border-color: var(--primary);
  color: var(--text);
}

.color-tile {
  position: relative;
}

.tile-hotkey {
  position: absolute;
  top: 7px;
  left: 8px;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.55);
  color: #fff;
  font-size: 0.7rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(4px);
}

.palette-strip {
  margin-top: 0.75rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--outline);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.palette-strip-left {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.palette-label {
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--text-dim);
}

.palette-dots {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.palette-dot {
  width: 18px;
  height: 18px;
  border-radius: 6px;
  border: 1px solid var(--outline);
  display: inline-block;
}

.reading-clue {
  margin: 0.45rem 0 0;
  padding: 0.4rem 0.65rem;
  border-radius: 10px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  color: var(--text-dim);
  font-size: 0.74rem;
  line-height: 1.35;
}

.guide-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9500;
  background: rgba(3, 8, 20, 0.76);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.guide-modal {
  width: 100%;
  max-width: 540px;
  max-height: 88dvh;
  overflow-y: auto;
  background: var(--bg-modal);
  border: 1px solid var(--outline-strong);
  border-radius: 22px;
  padding: 1.4rem 1.45rem;
  color: var(--text);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.guide-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.guide-head h2 {
  margin: 0;
  font-family: 'Manrope', sans-serif;
  font-size: 1.15rem;
  font-weight: 800;
}

.guide-close {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  border: 1px solid var(--outline);
  background: var(--bg-card);
  color: var(--text-dim);
  cursor: pointer;
}

.guide-body {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.guide-block {
  padding: 0.7rem 0.85rem;
  border-radius: 12px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
}

.guide-block strong {
  display: block;
  font-size: 0.86rem;
  color: var(--primary);
  margin-bottom: 0.25rem;
}

.guide-block p {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.48;
  color: var(--text-dim);
}

.guide-block kbd,
.guide-block code {
  padding: 0.08rem 0.34rem;
  border-radius: 5px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  font-size: 0.74rem;
  color: var(--text);
}

.guide-ok-btn {
  padding: 0.68rem 1rem;
  border-radius: 12px;
  border: none;
  background: var(--primary);
  color: var(--text-inverse);
  font-weight: 800;
  font-size: 0.88rem;
  cursor: pointer;
}
</style>
