<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useHomeSettings } from '@/composables/useHomeSettings'
import { useDailyChallengeStore } from '@/stores/useDailyChallengeStore'
import { usePagesStore } from '@/stores/usePagesStore'
import { readCrossAppProgress, type CrossAppProgressSummary } from '@/utils/daily-challenge'
import {
  SECRET_CATALOG,
  readSecretsState,
  type SecretsPersistState,
} from '@/utils/easter-eggs'
import { ALL_ENDINGS } from '@/views/ngare/data/endings'
import { OOP_FLASHCARDS } from '@/views/oop-flashcards/data'

const { userName, userRole } = useHomeSettings()
const challengeStore = useDailyChallengeStore()
const pagesStore = usePagesStore()

const progress = ref<CrossAppProgressSummary>(
  typeof localStorage !== 'undefined'
    ? readCrossAppProgress(localStorage)
    : {
        chessWins: 0,
        chessPuzzlesSolved: 0,
        ngareEndingsUnlocked: 0,
        ngareRunsRecorded: 0,
        oopMasteredCount: 0,
        oopBestQuiz: 0,
        typingBestWpm: 0,
        colorBestStreak: 0,
        oracleReadings: 0,
        pianoMelodies: 0,
        farmHarvests: 0,
        saigonAchievements: 0,
        activeAppsCount: 0,
      },
)

const secretsState = ref<SecretsPersistState>(readSecretsState())
const exportMessage = ref('')
let exportTimer: ReturnType<typeof setTimeout> | null = null

const unlockedSet = computed(() => new Set(secretsState.value.unlockedIds))
const unlockedSecretsCount = computed(() => secretsState.value.unlockedIds.length)

const appMilestoneCards = computed(() => {
  const s = progress.value
  return [
    { icon: '♟️', app: 'Cờ Tướng Master', stat: `${s.chessWins} thắng · ${s.chessPuzzlesSolved}/10 thế`, route: '/co-tuong' },
    { icon: '🧭', app: 'Ngã Rẽ Cuộc Đời', stat: `${s.ngareEndingsUnlocked}/${ALL_ENDINGS.length} kết cục · ${s.ngareRunsRecorded} đời`, route: '/ngare' },
    { icon: '🎴', app: 'OOP Flashcards', stat: `${s.oopMasteredCount}/${OOP_FLASHCARDS.length} thẻ · Quiz ${s.oopBestQuiz}%`, route: '/oop-flashcards' },
    { icon: '⌨️', app: 'Neon Typing', stat: `Kỷ lục ${s.typingBestWpm} WPM`, route: '/neon-typing' },
    { icon: '🎨', app: 'Color Game', stat: `Chuỗi cao nhất ${s.colorBestStreak}`, route: '/color-game' },
    { icon: '🔮', app: 'Oracle Tarot', stat: `${s.oracleReadings} lần trải bài`, route: '/oracle-tarot' },
    { icon: '🎹', app: 'Mini Piano', stat: `${s.pianoMelodies} giai điệu đã lưu`, route: '/mini-piano' },
    { icon: '🌾', app: 'Nông Trại Anime', stat: `${s.farmHarvests} nông sản thu hoạch`, route: '/anime-farm' },
    { icon: '🎲', app: 'Cờ Tỷ Phú Sài Gòn', stat: `${s.saigonAchievements} thành tựu`, route: '/saigon-tycoon' },
  ]
})

function refreshAll() {
  if (typeof localStorage !== 'undefined') {
    progress.value = readCrossAppProgress(localStorage)
  }
  secretsState.value = readSecretsState()
}

function drawCuratorCardPng(): string | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 540
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const bgGrad = ctx.createLinearGradient(0, 0, 960, 540)
  bgGrad.addColorStop(0, '#060e20')
  bgGrad.addColorStop(1, '#121d35')
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, 960, 540)

  const borderGrad = ctx.createLinearGradient(24, 24, 936, 516)
  borderGrad.addColorStop(0, '#6dddff')
  borderGrad.addColorStop(1, '#d277ff')
  ctx.strokeStyle = borderGrad
  ctx.lineWidth = 3
  ctx.strokeRect(24, 24, 912, 492)

  ctx.fillStyle = '#6dddff'
  ctx.font = 'bold 20px sans-serif'
  ctx.fillText('VIBE PLATFORM · DIGITAL CURATOR CARD', 54, 72)

  ctx.fillStyle = '#eef2ff'
  ctx.font = 'bold 40px sans-serif'
  ctx.fillText(userName.value || 'Quản trị viên', 54, 132)

  ctx.fillStyle = '#9aa5c4'
  ctx.font = '22px sans-serif'
  ctx.fillText(userRole.value || 'Nhà phát triển', 54, 168)

  const kpis = [
    { label: 'TỔNG XP', value: `${challengeStore.totalXp} XP` },
    { label: 'CHUỖI NGÀY', value: `${challengeStore.streakDays} ngày` },
    { label: 'BÍ MẬT ĐÃ MỞ', value: `${unlockedSecretsCount.value}/${SECRET_CATALOG.length}` },
    { label: 'CỜ TƯỚNG', value: `${progress.value.chessWins} thắng` },
    { label: 'KỶ LỤC GÕ PHÍM', value: `${progress.value.typingBestWpm} WPM` },
    { label: 'THU HOẠCH FARM', value: `${progress.value.farmHarvests} cây` },
  ]

  kpis.forEach((item, idx) => {
    const col = idx % 3
    const row = Math.floor(idx / 3)
    const x = 54 + col * 288
    const y = 216 + row * 116

    ctx.fillStyle = '#0b162e'
    ctx.fillRect(x, y, 266, 94)
    ctx.strokeStyle = 'rgba(109, 221, 255, 0.35)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(x, y, 266, 94)

    ctx.fillStyle = '#9aa5c4'
    ctx.font = 'bold 14px sans-serif'
    ctx.fillText(item.label, x + 18, y + 32)

    ctx.fillStyle = '#6dddff'
    ctx.font = 'bold 28px sans-serif'
    ctx.fillText(item.value, x + 18, y + 72)
  })

  ctx.fillStyle = '#9aa5c4'
  ctx.font = '16px sans-serif'
  ctx.fillText(
    `Xuất từ Vibe Platform (${pagesStore.pages.length || 10} mini-apps) · ${new Date().toISOString().slice(0, 10)}`,
    54,
    492,
  )

  return canvas.toDataURL('image/png')
}

function handleExportPng() {
  const dataUrl = drawCuratorCardPng()
  if (!dataUrl) {
    exportMessage.value = '⚠️ Trình duyệt hiện tại không hỗ trợ xuất ảnh Canvas.'
    return
  }
  const anchor = document.createElement('a')
  anchor.href = dataUrl
  anchor.download = `vibe-curator-card-${new Date().toISOString().slice(0, 10)}.png`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()

  exportMessage.value = '✅ Đã tải xuống thẻ hồ sơ PNG!'
  if (exportTimer) clearTimeout(exportTimer)
  exportTimer = setTimeout(() => {
    exportMessage.value = ''
  }, 3000)
}

onMounted(() => {
  challengeStore.hydrateSafely()
  if (pagesStore.pages.length === 0) {
    void pagesStore.loadPages()
  }
  refreshAll()
  window.addEventListener('vibe:secret-unlocked', refreshAll)
})

onUnmounted(() => {
  window.removeEventListener('vibe:secret-unlocked', refreshAll)
  if (exportTimer) clearTimeout(exportTimer)
})
</script>

<template>
  <main class="ach-page">
    <div class="ach-shell">
      <header class="ach-topbar">
        <RouterLink
          to="/"
          class="back-btn"
        >
          ← Về Launcher
        </RouterLink>

        <div class="title-block">
          <h1>🏆 Hồ Sơ &amp; Kho Bí Mật Vibe</h1>
          <p>Tổng hợp thành tích liên ứng dụng và {{ SECRET_CATALOG.length }} Easter Eggs ẩn</p>
        </div>

        <button
          type="button"
          class="export-btn"
          @click="handleExportPng"
        >
          📸 Xuất thẻ PNG
        </button>
      </header>

      <p
        v-if="exportMessage"
        class="export-status"
        role="status"
      >
        {{ exportMessage }}
      </p>

      <section class="profile-hero">
        <div class="profile-left">
          <div class="profile-avatar">
            {{ userName.substring(0, 2).toUpperCase() }}
          </div>
          <div class="profile-copy">
            <strong>{{ userName }}</strong>
            <small>{{ userRole }}</small>
          </div>
        </div>

        <div class="profile-kpis">
          <div class="kpi-pill">
            <span>Tổng XP</span>
            <strong>✨ {{ challengeStore.totalXp }}</strong>
          </div>
          <div class="kpi-pill">
            <span>Chuỗi ngày</span>
            <strong>🔥 {{ challengeStore.streakDays }}</strong>
          </div>
          <div class="kpi-pill">
            <span>App đã chơi</span>
            <strong>📦 {{ progress.activeAppsCount }}/9</strong>
          </div>
          <div class="kpi-pill">
            <span>Bí mật đã mở</span>
            <strong>🥚 {{ unlockedSecretsCount }}/{{ SECRET_CATALOG.length }}</strong>
          </div>
        </div>
      </section>

      <section class="section-block">
        <h2>📊 Thành tích từng Mini-App</h2>
        <div class="apps-grid">
          <RouterLink
            v-for="item in appMilestoneCards"
            :key="item.route"
            :to="item.route"
            class="app-stat-card"
          >
            <span class="as-icon">{{ item.icon }}</span>
            <div class="as-copy">
              <strong>{{ item.app }}</strong>
              <small>{{ item.stat }}</small>
            </div>
            <span class="as-go">→</span>
          </RouterLink>
        </div>
      </section>

      <section class="section-block">
        <h2>🥚 Săn Easter Eggs ({{ unlockedSecretsCount }}/{{ SECRET_CATALOG.length }})</h2>
        <div class="secrets-grid">
          <article
            v-for="egg in SECRET_CATALOG"
            :key="egg.id"
            class="secret-card"
            :class="{ unlocked: unlockedSet.has(egg.id) }"
          >
            <span class="egg-icon">{{ unlockedSet.has(egg.id) ? egg.icon : '🔒' }}</span>
            <div class="egg-copy">
              <div class="egg-head">
                <strong>{{ unlockedSet.has(egg.id) ? egg.title : 'Bí mật chưa mở khóa' }}</strong>
                <span class="egg-app">{{ egg.appName }}</span>
              </div>
              <p>{{ egg.hint }}</p>
            </div>
          </article>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.ach-page {
  min-height: 100dvh;
  width: 100%;
  overflow-x: clip;
  background: var(--bg);
  color: var(--text);
  padding: 1rem 1.25rem 2.5rem;
  font-family: 'Inter', sans-serif;
}

.ach-shell {
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.ach-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.back-btn,
.export-btn {
  padding: 0.48rem 0.92rem;
  border-radius: 12px;
  font-size: 0.84rem;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
  text-decoration: none;
}

.back-btn {
  background: var(--bg-card);
  border: 1px solid var(--outline);
  color: var(--primary);
}

.export-btn {
  background: linear-gradient(135deg, var(--primary), var(--accent));
  border: none;
  color: var(--text-inverse);
}

.title-block {
  flex: 1;
  min-width: 0;
  text-align: center;
}

.title-block h1 {
  font-family: 'Manrope', sans-serif;
  font-size: clamp(1.28rem, 2.6vw, 1.75rem);
  font-weight: 800;
}

.title-block p {
  font-size: 0.8rem;
  color: var(--text-dim);
}

.export-status {
  padding: 0.55rem 0.9rem;
  border-radius: 12px;
  background: var(--primary-soft);
  border: 1px solid var(--outline-strong);
  color: var(--primary);
  font-size: 0.84rem;
  font-weight: 700;
  text-align: center;
}

.profile-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 1.15rem 1.35rem;
  border-radius: 20px;
  background: var(--surface-glass);
  border: 1px solid var(--outline);
  box-shadow: var(--shadow-card);
}

.profile-left {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  min-width: 0;
}

.profile-avatar {
  width: 52px;
  height: 52px;
  border-radius: 15px;
  background: linear-gradient(135deg, var(--primary), var(--accent));
  color: var(--text-inverse);
  font-family: 'Manrope', sans-serif;
  font-weight: 800;
  font-size: 1.2rem;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.profile-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.profile-copy strong {
  font-family: 'Manrope', sans-serif;
  font-size: 1.15rem;
}

.profile-copy small {
  font-size: 0.8rem;
  color: var(--text-dim);
}

.profile-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.65rem;
}

.kpi-pill {
  padding: 0.55rem 0.8rem;
  border-radius: 13px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 105px;
}

.kpi-pill span {
  font-size: 0.68rem;
  color: var(--text-dim);
  text-transform: uppercase;
  font-weight: 700;
}

.kpi-pill strong {
  font-family: 'Manrope', sans-serif;
  font-size: 1rem;
  color: var(--primary);
}

.section-block {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.section-block h2 {
  font-family: 'Manrope', sans-serif;
  font-size: 1rem;
  font-weight: 800;
}

.apps-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.7rem;
}

.app-stat-card {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.8rem 0.95rem;
  border-radius: 15px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  text-decoration: none;
  color: var(--text);
  transition: var(--transition-fast);
  min-width: 0;
}

.app-stat-card:hover {
  border-color: var(--primary);
  transform: translateY(-2px);
}

.as-icon {
  font-size: 1.45rem;
  flex-shrink: 0;
}

.as-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.as-copy strong {
  font-size: 0.88rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.as-copy small {
  font-size: 0.74rem;
  color: var(--text-dim);
}

.as-go {
  color: var(--primary);
  font-weight: 800;
}

.secrets-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.7rem;
}

.secret-card {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  border-radius: 15px;
  background: var(--bg-sidebar);
  border: 1px dashed var(--outline);
  opacity: 0.78;
  min-width: 0;
}

.secret-card.unlocked {
  opacity: 1;
  background: var(--bg-card);
  border-style: solid;
  border-color: var(--outline-strong);
  box-shadow: 0 0 18px var(--primary-soft);
}

.egg-icon {
  font-size: 1.4rem;
  flex-shrink: 0;
}

.egg-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.egg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.egg-head strong {
  font-size: 0.88rem;
  color: var(--text);
}

.secret-card.unlocked .egg-head strong {
  color: var(--primary);
}

.egg-app {
  font-size: 0.68rem;
  padding: 0.12rem 0.48rem;
  border-radius: 999px;
  background: var(--bg-input);
  border: 1px solid var(--outline);
  color: var(--text-dim);
}

.egg-copy p {
  font-size: 0.78rem;
  line-height: 1.42;
  color: var(--text-dim);
}

@media (max-width: 860px) {
  .profile-kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    width: 100%;
  }

  .apps-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .secrets-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 560px) {
  .ach-page {
    padding: 0.8rem 0.75rem 2rem;
  }

  .title-block {
    order: 3;
    flex-basis: 100%;
  }

  .apps-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
