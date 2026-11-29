<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { useCoTuongStore } from '@/stores/coTuong'
import { useDevMode } from '@/composables/useHomeSettings'
import { copyTextWithFallback } from '@/utils/clipboard'
import { unlockSecret } from '@/utils/easter-eggs'
import ChessHistoryPanel from './components/ChessHistoryPanel.vue'
import XiangqiBoard from './components/XiangqiBoard.vue'
import { useCoTuongAudio } from './composables/useCoTuongAudio'
import { PIECE_CHARS, XIANGQI_PUZZLES, cloneBoardState } from './constants'
import {
  applyMove,
  evaluateMatchAdvantage,
  exportMoveNotationText,
  findBestMove,
  findBestMoveWithTelemetry,
  formatNotation,
  getGameStatus,
  getLegalMovesForPiece,
  getOppositeSide,
  getPieceAt,
  isLoneSoldierWin,
  isRepetition,
  isSamePosition,
  replayHistory,
  type BotSearchTelemetry,
} from './engine'
import type {
  BotDifficulty,
  GameMode,
  MoveRecord,
  Piece,
  Position,
  Side,
  TimeControlMinutes,
} from './types'

const store = useCoTuongStore()
const { playSound } = useCoTuongAudio()
const { devMode } = useDevMode()

const selectedPiece = ref<Piece | null>(null)
const legalMoves = ref<Position[]>([])
const hintMove = ref<{ from: Position; to: Position; notation: string } | null>(null)
const isBotThinking = ref(false)
const manualFlipped = ref(false)
const isVictoryModalOpen = ref(false)
const copiedNotation = ref(false)
const replayStepIndex = ref<number | null>(null)
const lastBotTelemetry = ref<BotSearchTelemetry | null>(null)
const isLoneSoldierVictory = ref(false)
let hoaKeyBuffer = ''

// Cờ Thế (Endgame Puzzles)
const activePuzzleIndex = ref(0)
const showPuzzleHint = ref(false)

// Đồng hồ cờ & Đầu hàng
const redTimeSec = ref(0)
const blackTimeSec = ref(0)
const timedOutSide = ref<Side | null>(null)
const resignedSide = ref<Side | null>(null)
const isResignConfirmOpen = ref(false)

let botTimer: ReturnType<typeof setTimeout> | null = null
let botWorker: Worker | null = null
let activeBotRequestId = 0
let gameOverSoundTimer: ReturnType<typeof setTimeout> | null = null
let copyNotationTimer: ReturnType<typeof setTimeout> | null = null
let clockInterval: ReturnType<typeof setInterval> | null = null

async function copyMoveNotation() {
  const text = exportMoveNotationText(store.moveHistory)
  if (!text) return
  copiedNotation.value = true
  if (copyNotationTimer) clearTimeout(copyNotationTimer)
  copyNotationTimer = setTimeout(() => {
    copiedNotation.value = false
  }, 2000)

  await copyTextWithFallback(text)
}

function handleChessKeydown(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
  const activeDialogs = document.querySelectorAll('[role="dialog"]')
  const hasExternalDialog = Array.from(activeDialogs).some(
    (el) => !el.classList.contains('victory-dialog'),
  )
  if (hasExternalDialog) return

  if (e.key === 'Escape') {
    if (isVictoryModalOpen.value) {
      isVictoryModalOpen.value = false
      e.preventDefault()
    } else if (selectedPiece.value) {
      selectedPiece.value = null
      legalMoves.value = []
      e.preventDefault()
    }
    return
  }

  const lower = e.key.toLowerCase()
  if (/^[a-z]$/.test(lower)) {
    hoaKeyBuffer = (hoaKeyBuffer + lower).slice(-3)
    if (hoaKeyBuffer === 'hoa' && store.gameMode === 'vs_bot' && !isGameOver.value) {
      hoaKeyBuffer = ''
      unlockSecret('chess_hoa_plea')
      const humanScore = evaluateMatchAdvantage(
        store.boardState,
        store.currentPlayer,
        store.gameStatus,
      ).score
      const humanWinning = store.humanSide === 'red' ? humanScore > 80 : humanScore < -80
      window.dispatchEvent(
        new CustomEvent('vibe:secret-effect', {
          detail: {
            type: 'toast',
            icon: '🕊️',
            title: 'AI Cờ Tướng phản hồi lời xin hòa:',
            subtitle: humanWinning
              ? 'Xin hòa luôn nha cao thủ, còn nước còn tát 😅'
              : 'Đang lép vế mà đòi hòa à? Đánh tiếp đi bạn ơi! 😏',
          },
        }),
      )
      return
    }
  }

  if (lower === 'h') {
    e.preventDefault()
    requestHint()
  } else if (lower === 'u') {
    e.preventDefault()
    handleUndo()
  } else if (lower === 'f') {
    e.preventDefault()
    manualFlipped.value = !manualFlipped.value
  }
}

const activePuzzle = computed(() => XIANGQI_PUZZLES[activePuzzleIndex.value] ?? XIANGQI_PUZZLES[0])
const isReplayingHistory = computed(() => replayStepIndex.value !== null)

const displayedBoardState = computed(() => {
  if (replayStepIndex.value === null) return store.boardState
  const baseBoard = store.gameMode === 'puzzle' ? activePuzzle.value.boardState : undefined
  return replayHistory(store.moveHistory.slice(0, replayStepIndex.value), baseBoard)
})

const isGameOver = computed(
  () =>
    store.gameStatus === 'checkmate' ||
    store.gameStatus === 'stalemate' ||
    store.gameStatus === 'draw' ||
    timedOutSide.value !== null ||
    resignedSide.value !== null,
)

const canUndo = computed(
  () =>
    store.moveHistory.length > 0 &&
    !isBotThinking.value &&
    !(isGameOver.value && store.gameMode !== 'puzzle'),
)

const isBoardFlipped = computed(() => {
  if (store.gameMode === 'puzzle') return manualFlipped.value
  const autoFlip = store.gameMode === 'vs_bot' && store.humanSide === 'black'
  return manualFlipped.value ? !autoFlip : autoFlip
})

const lastMove = computed(() => {
  const index =
    replayStepIndex.value === null ? store.moveHistory.length - 1 : replayStepIndex.value - 1
  if (index < 0) return null
  const latest = store.moveHistory[index]
  return latest ? { from: latest.from, to: latest.to } : null
})

const capturedByRed = computed(() =>
  store.moveHistory
    .filter((m) => m.side === 'red' && m.capturedPiece)
    .map((m) => m.capturedPiece as Piece),
)

const capturedByBlack = computed(() =>
  store.moveHistory
    .filter((m) => m.side === 'black' && m.capturedPiece)
    .map((m) => m.capturedPiece as Piece),
)

const matchAdvantage = computed(() =>
  evaluateMatchAdvantage(
    store.boardState,
    store.currentPlayer,
    store.gameStatus,
    timedOutSide.value,
    resignedSide.value,
  ),
)
const redAdvantagePercent = computed(() => matchAdvantage.value.redPercent)
const blackAdvantagePercent = computed(() => matchAdvantage.value.blackPercent)
const evalScoreLabel = computed(() => matchAdvantage.value.label)
const topEvalSide = computed<Side>(() => (isBoardFlipped.value ? 'red' : 'black'))
const bottomEvalSide = computed<Side>(() => (isBoardFlipped.value ? 'black' : 'red'))
const topEvalPercent = computed(() =>
  topEvalSide.value === 'red' ? redAdvantagePercent.value : blackAdvantagePercent.value,
)
const bottomEvalPercent = computed(() => 100 - topEvalPercent.value)
const evalLeadingSide = computed<Side | null>(() => {
  if (Math.abs(matchAdvantage.value.score) < 30) return null
  return matchAdvantage.value.score > 0 ? 'red' : 'black'
})
const shortEvalDelta = computed(() => {
  const abs = Math.abs(matchAdvantage.value.score)
  if (abs >= 100000) return 'WIN'
  if (abs >= 90000) return '#1'
  if (abs < 30) return '0.0'
  return `+${(abs / 100).toFixed(1)}`
})

const hasClock = computed(() => store.gameMode !== 'puzzle' && store.timeControl > 0)

const statusBanner = computed(() => {
  if (timedOutSide.value) {
    return timedOutSide.value === 'red'
      ? '⏱️ Bên Đỏ hết giờ — Bên Đen chiến thắng!'
      : '⏱️ Bên Đen hết giờ — Bên Đỏ chiến thắng!'
  }
  if (resignedSide.value) {
    return resignedSide.value === 'red'
      ? '🏳️ Bên Đỏ đã đầu hàng — Bên Đen chiến thắng!'
      : '🏳️ Bên Đen đã đầu hàng — Bên Đỏ chiến thắng!'
  }
  if (store.gameStatus === 'checkmate') {
    const winner = getOppositeSide(store.currentPlayer)
    if (store.gameMode === 'puzzle') {
      return winner === 'red'
        ? `🎉 Phá giải thành công ${activePuzzle.value.title}!`
        : '💥 Phá thế thất bại! Hãy thử đi lại hoặc chơi lại thế này.'
    }
    return winner === 'red'
      ? '🏆 Bên Đỏ chiếu bí giành chiến thắng!'
      : '🏆 Bên Đen chiếu bí giành chiến thắng!'
  }
  if (store.gameStatus === 'stalemate') {
    const winner = getOppositeSide(store.currentPlayer)
    if (store.gameMode === 'puzzle') {
      return winner === 'red'
        ? `🎉 Phá giải thành công ${activePuzzle.value.title} (Khốn bí)!`
        : '💥 Phá thế thất bại! Hãy thử đi lại hoặc chơi lại thế này.'
    }
    return winner === 'red'
      ? '🏆 Bên Đỏ chiến thắng (Bên Đen khốn bí — hết nước đi)!'
      : '🏆 Bên Đen chiến thắng (Bên Đỏ khốn bí — hết nước đi)!'
  }
  if (store.gameStatus === 'draw') {
    return '🤝 Hòa cờ do lặp nước liên tiếp!'
  }
  if (store.gameStatus === 'check') {
    return store.currentPlayer === 'red'
      ? '⚠️ Bên Đỏ đang bị CHIẾU TƯỚNG!'
      : '⚠️ Bên Đen đang bị CHIẾU TƯỚNG!'
  }
  if (isBotThinking.value) {
    return '🤖 Máy đang tính toán nước đi...'
  }
  if (store.gameMode === 'puzzle') {
    return `🧩 ${activePuzzle.value.title} — Lượt Bên Đỏ chiếu bí!`
  }
  return store.currentPlayer === 'red' ? '🔴 Lượt đi của Bên Đỏ' : '⚫ Lượt đi của Bên Đen'
})

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds)
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function stopClock() {
  if (clockInterval) {
    clearInterval(clockInterval)
    clockInterval = null
  }
}

function resetClocks() {
  stopClock()
  const initialSec = store.timeControl * 60
  redTimeSec.value = initialSec
  blackTimeSec.value = initialSec
  timedOutSide.value = null
  resignedSide.value = null
}

function startClockIfNeeded() {
  if (!hasClock.value || isGameOver.value || store.moveHistory.length === 0) {
    stopClock()
    return
  }
  if (clockInterval) return
  clockInterval = setInterval(() => {
    if (isGameOver.value || !hasClock.value) {
      stopClock()
      return
    }
    if (store.currentPlayer === 'red') {
      redTimeSec.value = Math.max(0, redTimeSec.value - 1)
      if (redTimeSec.value <= 0) {
        handleTimeout('red')
      }
    } else {
      blackTimeSec.value = Math.max(0, blackTimeSec.value - 1)
      if (blackTimeSec.value <= 0) {
        handleTimeout('black')
      }
    }
  }, 1000)
}

function recordMatchOutcomeOnce(outcome: 'win' | 'loss' | 'draw') {
  if (store.matchResultRecorded) return
  store.matchResultRecorded = true
  store.recordResult(outcome)
}

function handleTimeout(loser: Side) {
  clearTimers()
  timedOutSide.value = loser
  isVictoryModalOpen.value = true
  if (store.gameMode === 'vs_bot') {
    recordMatchOutcomeOnce(loser === store.humanSide ? 'loss' : 'win')
  }
  playSound('gameover', store.soundEnabled)
}

function terminateBotWorker() {
  activeBotRequestId += 1
  if (botWorker) {
    botWorker.terminate()
    botWorker = null
  }
}

function clearTimers() {
  if (botTimer) {
    clearTimeout(botTimer)
    botTimer = null
  }
  terminateBotWorker()
  if (gameOverSoundTimer) {
    clearTimeout(gameOverSoundTimer)
    gameOverSoundTimer = null
  }
  stopClock()
  isBotThinking.value = false
}

function isHumanTurn(): boolean {
  if (store.gameMode === 'puzzle') return store.currentPlayer === 'red'
  if (store.gameMode === 'vs_bot') return store.currentPlayer === store.humanSide
  return true
}

function executeMove(piece: Piece, to: Position) {
  if (isGameOver.value) return
  const from = { ...piece.position }
  const capturedPiece = getPieceAt(store.boardState, to)
  const nextBoard = applyMove(store.boardState, piece, to)

  const record: MoveRecord = {
    moveNumber: Math.floor(store.moveHistory.length / 2) + 1,
    side: store.currentPlayer,
    from,
    to: { ...to },
    piece: { ...piece, position: from },
    capturedPiece,
    notation: formatNotation(piece, from, to),
  }

  const nextPlayer = getOppositeSide(store.currentPlayer)
  const updatedHistory = [...store.moveHistory, record]
  let nextStatus = getGameStatus(nextPlayer, nextBoard)

  if (nextStatus === 'ongoing' && isRepetition(updatedHistory)) {
    nextStatus = 'draw'
  }

  store.boardState = nextBoard
  store.moveHistory = updatedHistory
  store.currentPlayer = nextPlayer
  store.gameStatus = nextStatus
  selectedPiece.value = null
  legalMoves.value = []
  hintMove.value = null

  if (nextStatus === 'check' || nextStatus === 'checkmate') {
    playSound('check', store.soundEnabled)
  } else if (capturedPiece) {
    playSound('capture', store.soundEnabled)
  } else {
    playSound('move', store.soundEnabled)
  }

  if (nextStatus === 'checkmate' || nextStatus === 'stalemate' || nextStatus === 'draw') {
    stopClock()
    isVictoryModalOpen.value = true
    const isDecisive = nextStatus === 'checkmate' || nextStatus === 'stalemate'
    if (store.gameMode === 'vs_bot') {
      if (isDecisive) {
        const winner = getOppositeSide(nextPlayer)
        const didHumanWin = winner === store.humanSide
        recordMatchOutcomeOnce(didHumanWin ? 'win' : 'loss')
        if (
          didHumanWin &&
          store.botDifficulty === 'hard' &&
          isLoneSoldierWin(nextBoard, winner)
        ) {
          isLoneSoldierVictory.value = true
          unlockSecret('chess_lone_soldier')
        }
      } else {
        recordMatchOutcomeOnce('draw')
      }
    } else if (store.gameMode === 'puzzle' && isDecisive) {
      const winner = getOppositeSide(nextPlayer)
      if (winner === 'red') {
        store.markPuzzleSolved(activePuzzle.value.id)
      }
    }
    gameOverSoundTimer = setTimeout(() => {
      playSound('gameover', store.soundEnabled)
    }, 350)
  } else {
    startClockIfNeeded()
  }
}

function requestHint() {
  if (isGameOver.value || isBotThinking.value || !isHumanTurn()) return
  const searchLevel: BotDifficulty = store.gameMode === 'puzzle' ? 'hard' : 'medium'
  const suggested = findBestMove(store.boardState, store.currentPlayer, searchLevel)
  if (!suggested) return

  hintMove.value = {
    from: { ...suggested.piece.position },
    to: { ...suggested.to },
    notation: formatNotation(suggested.piece, suggested.piece.position, suggested.to),
  }
  selectedPiece.value = suggested.piece
  legalMoves.value = getLegalMovesForPiece(suggested.piece, store.boardState)
}

function handleSquareClick(pos: Position) {
  if (isReplayingHistory.value || isGameOver.value || isBotThinking.value || !isHumanTurn()) return

  if (selectedPiece.value) {
    const canMoveTo = legalMoves.value.some((m) => isSamePosition(m, pos))
    if (canMoveTo) {
      executeMove(selectedPiece.value, pos)
      return
    }
  }

  const clickedPiece = getPieceAt(store.boardState, pos)
  if (clickedPiece && clickedPiece.side === store.currentPlayer) {
    selectedPiece.value = clickedPiece
    legalMoves.value = getLegalMovesForPiece(clickedPiece, store.boardState)
  } else {
    selectedPiece.value = null
    legalMoves.value = []
  }
}

function loadPuzzle(index: number) {
  clearTimers()
  const safeIndex = Math.max(0, Math.min(XIANGQI_PUZZLES.length - 1, index))
  activePuzzleIndex.value = safeIndex
  const puzzle = XIANGQI_PUZZLES[safeIndex]
  store.boardState = cloneBoardState(puzzle.boardState)
  store.currentPlayer = 'red'
  store.moveHistory = []
  store.gameStatus = 'ongoing'
  selectedPiece.value = null
  legalMoves.value = []
  hintMove.value = null
  showPuzzleHint.value = false
  manualFlipped.value = false
  isVictoryModalOpen.value = false
  timedOutSide.value = null
  resignedSide.value = null
  replayStepIndex.value = null
  isLoneSoldierVictory.value = false
  lastBotTelemetry.value = null
}

function handleNextPuzzle() {
  const nextIndex = (activePuzzleIndex.value + 1) % XIANGQI_PUZZLES.length
  loadPuzzle(nextIndex)
}

function handleNewGame() {
  clearTimers()
  selectedPiece.value = null
  legalMoves.value = []
  hintMove.value = null
  isVictoryModalOpen.value = false
  replayStepIndex.value = null
  isLoneSoldierVictory.value = false
  lastBotTelemetry.value = null
  if (store.gameMode === 'puzzle') {
    loadPuzzle(activePuzzleIndex.value)
    return
  }
  store.resetMatch()
  resetClocks()
}

function handleResign() {
  if (isGameOver.value || store.gameMode === 'puzzle') return
  isResignConfirmOpen.value = true
}

function confirmResign() {
  if (isGameOver.value || store.gameMode === 'puzzle') return
  isResignConfirmOpen.value = false
  clearTimers()
  const loser: Side = store.gameMode === 'vs_bot' ? store.humanSide : store.currentPlayer
  resignedSide.value = loser
  isVictoryModalOpen.value = true
  if (store.gameMode === 'vs_bot') {
    recordMatchOutcomeOnce('loss')
  }
  playSound('gameover', store.soundEnabled)
}

function handleUndo() {
  if (!canUndo.value) return
  clearTimers()

  const isBotGame = store.gameMode === 'vs_bot' || store.gameMode === 'puzzle'
  const playerSide: Side = store.gameMode === 'puzzle' ? 'red' : store.humanSide
  const stepsBack =
    isBotGame && store.currentPlayer === playerSide && store.moveHistory.length >= 2 ? 2 : 1

  const nextHistory = store.moveHistory.slice(0, Math.max(0, store.moveHistory.length - stepsBack))
  const baseBoard = store.gameMode === 'puzzle' ? activePuzzle.value.boardState : undefined
  const nextBoard = replayHistory(nextHistory, baseBoard)
  const lastRecord = nextHistory[nextHistory.length - 1]
  const nextPlayer: Side = lastRecord ? getOppositeSide(lastRecord.side) : 'red'

  store.moveHistory = nextHistory
  store.boardState = nextBoard
  store.currentPlayer = nextPlayer
  store.gameStatus = getGameStatus(nextPlayer, nextBoard)
  selectedPiece.value = null
  legalMoves.value = []
  hintMove.value = null
  isVictoryModalOpen.value = false
  timedOutSide.value = null
  resignedSide.value = null
  replayStepIndex.value = null
  isLoneSoldierVictory.value = false
  startClockIfNeeded()
}

function setMode(mode: GameMode) {
  if (store.gameMode === mode) return
  store.gameMode = mode
  if (mode === 'puzzle') {
    loadPuzzle(activePuzzleIndex.value)
  } else {
    handleNewGame()
  }
}

function setHumanSide(side: Side) {
  if (store.humanSide === side) return
  store.humanSide = side
  manualFlipped.value = false
  handleNewGame()
}

function setDifficulty(level: BotDifficulty) {
  store.botDifficulty = level
}

function setTimeControl(minutes: TimeControlMinutes) {
  if (store.timeControl === minutes) return
  store.timeControl = minutes
  handleNewGame()
}

// Tự động cho Bot suy nghĩ khi tới lượt máy (vs_bot hoặc puzzle)
watch(
  () =>
    [
      store.currentPlayer,
      store.gameMode,
      store.humanSide,
      store.gameStatus,
      timedOutSide.value,
      resignedSide.value,
    ] as const,
  ([currentPlayer, mode, humanSide, status, timedOut, resigned]) => {
    if (botTimer) {
      clearTimeout(botTimer)
      botTimer = null
    }
    terminateBotWorker()
    if (timedOut !== null || resigned !== null) {
      isBotThinking.value = false
      return
    }

    const activeStatus = status === 'ongoing' || status === 'check'
    const shouldBotPlay =
      activeStatus &&
      ((mode === 'vs_bot' && currentPlayer !== humanSide) ||
        (mode === 'puzzle' && currentPlayer === 'black'))

    if (!shouldBotPlay) {
      isBotThinking.value = false
      return
    }

    const aiDifficulty: BotDifficulty = mode === 'puzzle' ? 'hard' : store.botDifficulty
    const requestId = activeBotRequestId
    isBotThinking.value = true
    botTimer = setTimeout(() => {
      if (requestId !== activeBotRequestId) return

      const applyTelemetryResult = (telemetry: BotSearchTelemetry) => {
        if (requestId !== activeBotRequestId) return
        lastBotTelemetry.value = telemetry
        isBotThinking.value = false
        if (telemetry.move) {
          executeMove(telemetry.move.piece, telemetry.move.to)
        }
      }

      if (typeof Worker !== 'undefined') {
        try {
          const worker = new Worker(new URL('./bot.worker.ts', import.meta.url), {
            type: 'module',
          })
          botWorker = worker
          worker.onmessage = (
            event: MessageEvent<{ requestId: number; telemetry: BotSearchTelemetry }>,
          ) => {
            if (event.data.requestId !== requestId) return
            worker.terminate()
            if (botWorker === worker) botWorker = null
            applyTelemetryResult(event.data.telemetry)
          }
          worker.onerror = () => {
            worker.terminate()
            if (botWorker === worker) botWorker = null
            if (requestId !== activeBotRequestId) return
            applyTelemetryResult(
              findBestMoveWithTelemetry(store.boardState, currentPlayer, aiDifficulty),
            )
          }
          worker.postMessage({
            requestId,
            boardState: cloneBoardState(store.boardState),
            aiSide: currentPlayer,
            difficulty: aiDifficulty,
          })
          return
        } catch {
          botWorker = null
        }
      }

      applyTelemetryResult(
        findBestMoveWithTelemetry(store.boardState, currentPlayer, aiDifficulty),
      )
    }, 360)
  },
  { immediate: true },
)

onMounted(() => {
  if (store.gameMode === 'puzzle') {
    loadPuzzle(activePuzzleIndex.value)
  } else {
    resetClocks()
  }
  window.addEventListener('keydown', handleChessKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleChessKeydown)
  clearTimers()
  if (copyNotationTimer) {
    clearTimeout(copyNotationTimer)
    copyNotationTimer = null
  }
})
</script>

<template>
  <div class="chess-page">
    <div class="chess-shell">
      <header class="chess-header">
        <RouterLink
          to="/"
          class="back-btn"
          @click="clearTimers"
        >
          ← Về Launcher
        </RouterLink>

        <div class="title-block">
          <h1>♟️ Cờ Tướng Master</h1>
          <p>Xiangqi chuẩn luật · AI Minimax Alpha-Beta · Cờ Thế Tàn Cuộc</p>
        </div>

        <div class="header-tools">
          <button
            type="button"
            class="icon-btn"
            :title="store.soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'"
            @click="store.toggleSound()"
          >
            {{ store.soundEnabled ? '🔊' : '🔇' }}
          </button>
          <button
            type="button"
            class="icon-btn"
            title="Xoay bàn cờ"
            @click="manualFlipped = !manualFlipped"
          >
            ⇅ Xoay
          </button>
        </div>
      </header>

      <div
        class="status-banner"
        :class="{
          'is-check': store.gameStatus === 'check' && !isGameOver,
          'is-over': isGameOver,
        }"
      >
        <span>{{ statusBanner }}</span>
        <span class="turn-counter">Nước: {{ store.moveHistory.length }}</span>
      </div>

      <!-- Đồng hồ bấm giờ (khi bật giới hạn thời gian) -->
      <div
        v-if="hasClock"
        class="clock-bar"
      >
        <div
          class="clock-chip red"
          :class="{
            active: !isGameOver && store.currentPlayer === 'red',
            low: redTimeSec <= 30 && redTimeSec > 0,
          }"
        >
          <span class="clock-label">🔴 Đỏ</span>
          <strong class="clock-time">{{ formatClock(redTimeSec) }}</strong>
        </div>
        <span class="clock-vs">⏱️ {{ store.timeControl }} PHÚT</span>
        <div
          class="clock-chip black"
          :class="{
            active: !isGameOver && store.currentPlayer === 'black',
            low: blackTimeSec <= 30 && blackTimeSec > 0,
          }"
        >
          <span class="clock-label">⚫ Đen</span>
          <strong class="clock-time">{{ formatClock(blackTimeSec) }}</strong>
        </div>
      </div>

      <div class="chess-grid">
        <section class="board-column">
          <div class="captured-strip">
            <span class="cap-label">Quân Đen ăn:</span>
            <div class="cap-pieces">
              <span
                v-for="p in capturedByBlack"
                :key="p.id"
                class="cap-chip red"
              >
                {{ PIECE_CHARS[p.side][p.type] }}
              </span>
              <span
                v-if="capturedByBlack.length === 0"
                class="cap-empty"
              >Chưa có</span>
            </div>
          </div>

          <div class="board-stage-row">
            <!-- Thanh Đánh Giá Thế Trận Dọc bên trái bàn cờ (đồng bộ chiều trên/dưới theo bàn cờ) -->
            <div
              class="eval-vertical"
              :title="evalScoreLabel"
              :aria-label="`Đánh giá thế trận: ${evalScoreLabel}. Đỏ ${redAdvantagePercent}%, Đen ${blackAdvantagePercent}%`"
            >
              <div
                class="eval-cap"
                :class="{
                  'is-red': topEvalSide === 'red',
                  'is-black': topEvalSide === 'black',
                  'is-human-side': store.gameMode === 'vs_bot' && store.humanSide === topEvalSide,
                }"
              >
                <span class="eval-dot">{{ topEvalSide === 'red' ? '🔴' : '⚫' }}</span>
                <strong class="eval-pct">{{ topEvalPercent }}%</strong>
                <span
                  v-if="store.gameMode === 'vs_bot' && store.humanSide === topEvalSide"
                  class="eval-you"
                >Bạn</span>
              </div>

              <div class="eval-v-track">
                <div
                  class="eval-v-fill"
                  :class="topEvalSide === 'red' ? 'is-red' : 'is-black'"
                  :style="{ height: `${topEvalPercent}%` }"
                />
                <div
                  class="eval-v-fill"
                  :class="bottomEvalSide === 'red' ? 'is-red' : 'is-black'"
                  :style="{ height: `${bottomEvalPercent}%` }"
                />
              </div>

              <span
                class="eval-delta-badge"
                :class="{
                  'lead-red': evalLeadingSide === 'red',
                  'lead-black': evalLeadingSide === 'black',
                }"
              >
                {{ shortEvalDelta }}
              </span>

              <div
                class="eval-cap"
                :class="{
                  'is-red': bottomEvalSide === 'red',
                  'is-black': bottomEvalSide === 'black',
                  'is-human-side': store.gameMode === 'vs_bot' && store.humanSide === bottomEvalSide,
                }"
              >
                <strong class="eval-pct">{{ bottomEvalPercent }}%</strong>
                <span class="eval-dot">{{ bottomEvalSide === 'red' ? '🔴' : '⚫' }}</span>
                <span
                  v-if="store.gameMode === 'vs_bot' && store.humanSide === bottomEvalSide"
                  class="eval-you"
                >Bạn</span>
              </div>
            </div>

            <div class="board-main-wrap">
              <XiangqiBoard
                :board-state="displayedBoardState"
                :current-player="store.currentPlayer"
                :selected-piece="isReplayingHistory ? null : selectedPiece"
                :legal-moves="isReplayingHistory ? [] : legalMoves"
                :last-move="lastMove"
                :hint-move="isReplayingHistory ? null : hintMove"
                :flipped="isBoardFlipped"
                @square-click="handleSquareClick"
              />
            </div>
          </div>

          <div
            v-if="isReplayingHistory"
            class="hint-banner replay-mode-banner"
          >
            ⏪ Đang xem lại nước <strong>{{ replayStepIndex }}/{{ store.moveHistory.length }}</strong>
            <button
              type="button"
              class="replay-live-link"
              @click="replayStepIndex = null"
            >
              Về hiện tại ⏭
            </button>
          </div>

          <div
            v-if="devMode && lastBotTelemetry"
            class="hint-banner dev-ai-telemetry"
          >
            🛠️ AI Telemetry · Depth {{ lastBotTelemetry.depth }} · {{ lastBotTelemetry.nodesVisited.toLocaleString() }} nodes · {{ lastBotTelemetry.thinkTimeMs }}ms
          </div>

          <div
            v-if="hintMove"
            class="hint-banner"
          >
            💡 Gợi ý AI: <strong>{{ hintMove.notation }}</strong> (đã tô sáng tím trên bàn cờ)
          </div>

          <div class="captured-strip">
            <span class="cap-label">Quân Đỏ ăn:</span>
            <div class="cap-pieces">
              <span
                v-for="p in capturedByRed"
                :key="p.id"
                class="cap-chip black"
              >
                {{ PIECE_CHARS[p.side][p.type] }}
              </span>
              <span
                v-if="capturedByRed.length === 0"
                class="cap-empty"
              >Chưa có</span>
            </div>
          </div>
        </section>

        <aside class="control-column">
          <div class="panel-card">
            <h2>⚙️ Thiết lập ván đấu</h2>

            <div class="setting-group">
              <span class="setting-label">Chế độ chơi</span>
              <div class="segmented">
                <button
                  type="button"
                  :class="{ active: store.gameMode === 'vs_bot' }"
                  @click="setMode('vs_bot')"
                >
                  🤖 Đấu Máy
                </button>
                <button
                  type="button"
                  :class="{ active: store.gameMode === 'pvp_local' }"
                  @click="setMode('pvp_local')"
                >
                  👥 2 Người
                </button>
                <button
                  type="button"
                  :class="{ active: store.gameMode === 'puzzle' }"
                  @click="setMode('puzzle')"
                >
                  🧩 Cờ Thế
                </button>
              </div>
            </div>

            <!-- Danh sách Cờ Thế Tàn Cuộc -->
            <div
              v-if="store.gameMode === 'puzzle'"
              class="puzzle-panel"
            >
              <div class="puzzle-header-row">
                <span class="setting-label">Chọn thế cờ kinh điển</span>
                <span class="puzzle-progress">
                  Đã giải {{ store.solvedPuzzleIds.length }}/{{ XIANGQI_PUZZLES.length }}
                </span>
              </div>

              <div class="puzzle-list">
                <button
                  v-for="(pz, idx) in XIANGQI_PUZZLES"
                  :key="pz.id"
                  type="button"
                  class="puzzle-btn"
                  :class="{
                    active: activePuzzleIndex === idx,
                    solved: store.solvedPuzzleIds.includes(pz.id),
                  }"
                  @click="loadPuzzle(idx)"
                >
                  <span class="pz-name">
                    {{ store.solvedPuzzleIds.includes(pz.id) ? '✅ ' : '♟️ ' }}{{ pz.title }}
                  </span>
                  <span class="pz-diff">{{ pz.difficulty }}</span>
                </button>
              </div>

              <p class="puzzle-desc">
                {{ activePuzzle.description }}
              </p>

              <button
                type="button"
                class="puzzle-clue-btn"
                @click="showPuzzleHint = !showPuzzleHint"
              >
                {{ showPuzzleHint ? '🙈 Ẩn manh mối' : '🔍 Xem manh mối thế cờ' }}
              </button>

              <p
                v-if="showPuzzleHint"
                class="puzzle-clue-box"
              >
                {{ activePuzzle.hint }}
              </p>
            </div>

            <div
              v-if="store.gameMode === 'vs_bot'"
              class="setting-group"
            >
              <span class="setting-label">Độ khó AI</span>
              <div class="segmented">
                <button
                  type="button"
                  :class="{ active: store.botDifficulty === 'easy' }"
                  @click="setDifficulty('easy')"
                >
                  Dễ
                </button>
                <button
                  type="button"
                  :class="{ active: store.botDifficulty === 'medium' }"
                  @click="setDifficulty('medium')"
                >
                  Trung bình
                </button>
                <button
                  type="button"
                  :class="{ active: store.botDifficulty === 'hard' }"
                  @click="setDifficulty('hard')"
                >
                  Khó
                </button>
              </div>
            </div>

            <div
              v-if="store.gameMode === 'vs_bot'"
              class="setting-group"
            >
              <span class="setting-label">Cầm quân</span>
              <div class="segmented">
                <button
                  type="button"
                  :class="{ active: store.humanSide === 'red' }"
                  @click="setHumanSide('red')"
                >
                  🔴 Đỏ (Đi trước)
                </button>
                <button
                  type="button"
                  :class="{ active: store.humanSide === 'black' }"
                  @click="setHumanSide('black')"
                >
                  ⚫ Đen (Đi sau)
                </button>
              </div>
            </div>

            <div
              v-if="store.gameMode !== 'puzzle'"
              class="setting-group"
            >
              <span class="setting-label">Đồng hồ bấm giờ</span>
              <div class="segmented">
                <button
                  type="button"
                  :class="{ active: store.timeControl === 0 }"
                  @click="setTimeControl(0)"
                >
                  ∞ Tự do
                </button>
                <button
                  type="button"
                  :class="{ active: store.timeControl === 5 }"
                  @click="setTimeControl(5)"
                >
                  5 phút
                </button>
                <button
                  type="button"
                  :class="{ active: store.timeControl === 10 }"
                  @click="setTimeControl(10)"
                >
                  10 phút
                </button>
              </div>
            </div>

            <div class="action-buttons three-cols">
              <button
                type="button"
                class="btn-secondary"
                :disabled="isGameOver || isBotThinking || !isHumanTurn()"
                title="AI gợi ý nước đi tối ưu"
                @click="requestHint"
              >
                💡 Gợi ý
              </button>
              <button
                type="button"
                class="btn-secondary"
                :disabled="!canUndo"
                :title="
                  isGameOver && store.gameMode !== 'puzzle'
                    ? 'Ván đã kết thúc — hãy bấm Ván mới hoặc dùng thanh Tua lại nước đi'
                    : 'Đi lại nước vừa đánh'
                "
                @click="handleUndo"
              >
                ↩ Đi lại
              </button>
              <button
                type="button"
                class="btn-primary"
                @click="handleNewGame"
              >
                {{ store.gameMode === 'puzzle' ? '🔄 Thử lại' : '🔄 Ván mới' }}
              </button>
            </div>

            <p class="chess-kbd-hint">
              Phím tắt: <kbd>H</kbd> Gợi ý · <kbd>U</kbd> Đi lại · <kbd>F</kbd> Xoay bàn · <kbd>Esc</kbd> Bỏ chọn
            </p>

            <button
              v-if="store.gameMode !== 'puzzle' && !isGameOver && store.moveHistory.length > 0"
              type="button"
              class="btn-resign"
              @click="handleResign"
            >
              🏳️ Xin thua / Đầu hàng
            </button>
          </div>

          <ChessHistoryPanel
            :show-stats="store.gameMode === 'vs_bot'"
            :stats="store.stats"
            :move-history="store.moveHistory"
            :copied-notation="copiedNotation"
            :replay-step="replayStepIndex"
            @copy-notation="copyMoveNotation"
            @select-step="replayStepIndex = $event"
          />
        </aside>
      </div>
    </div>

    <!-- Modal Kết thúc ván đấu -->
    <div
      v-if="isVictoryModalOpen && isGameOver"
      class="victory-backdrop"
      @click.self="isVictoryModalOpen = false"
    >
      <div
        class="victory-dialog glass-card"
        role="dialog"
        aria-modal="true"
      >
        <div class="victory-trophy">
          {{
            store.gameStatus === 'checkmate' ||
              store.gameStatus === 'stalemate' ||
              timedOutSide ||
              resignedSide
              ? '🏆'
              : '🤝'
          }}
        </div>
        <h2>{{ statusBanner }}</h2>
        <p
          v-if="isLoneSoldierVictory"
          class="secret-award-pill"
        >
          🏅 Danh hiệu ẩn: Tốt Thí Thành Vương!
        </p>
        <p class="victory-meta">
          Tổng cộng <strong>{{ store.moveHistory.length }}</strong> nước đi · Quân Đỏ ăn {{ capturedByRed.length }} · Quân Đen ăn {{ capturedByBlack.length }}
        </p>
        <div class="victory-actions">
          <button
            v-if="store.gameMode === 'puzzle'"
            type="button"
            class="btn-primary"
            @click="handleNextPuzzle"
          >
            🧩 Thế tiếp theo →
          </button>
          <button
            v-else
            type="button"
            class="btn-primary"
            @click="handleNewGame"
          >
            🔄 Chơi ván mới
          </button>
          <button
            type="button"
            class="btn-secondary"
            @click="isVictoryModalOpen = false"
          >
            Xem lại bàn cờ
          </button>
        </div>
      </div>
    </div>

    <ConfirmDialog
      v-model="isResignConfirmOpen"
      title="Xác nhận đầu hàng ván cờ?"
      description="Nếu nhận thua lúc này, đối phương sẽ thắng ván hiện tại ngay lập tức."
      icon="🏳️"
      confirm-label="Xác nhận đầu hàng"
      cancel-label="Đánh tiếp"
      @confirm="confirmResign"
    />
  </div>
</template>

<style scoped>
.chess-page {
  --board-w: clamp(460px, min(535px, calc((100dvh - 175px) * 0.95)), 535px);
  min-height: 100dvh;
  overflow-x: clip;
  background: var(--bg);
  color: var(--text);
  padding: 0.35rem 1.25rem;
  font-family: 'Inter', sans-serif;
}

.chess-shell {
  max-width: 1140px;
  min-width: 0;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.chess-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.back-btn,
.icon-btn {
  padding: 0.34rem 0.85rem;
  border-radius: 11px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  color: var(--primary);
  text-decoration: none;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}

.icon-btn {
  color: var(--text);
}

.back-btn:hover,
.icon-btn:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.title-block {
  text-align: center;
  flex: 1;
}

.title-block h1 {
  font-family: 'Manrope', sans-serif;
  font-size: clamp(1.15rem, 1.9vw, 1.45rem);
  font-weight: 800;
  line-height: 1.15;
}

.title-block p {
  color: var(--text-dim);
  font-size: 0.74rem;
  line-height: 1.15;
}

.header-tools {
  display: flex;
  gap: 0.45rem;
}

.status-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.36rem 1rem;
  border-radius: 12px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  font-weight: 700;
  font-size: 0.86rem;
}

.status-banner.is-check {
  background: var(--danger-bg);
  border-color: var(--danger-border);
  color: var(--danger);
}

.status-banner.is-over {
  border-color: var(--primary);
  box-shadow: 0 0 20px var(--primary-glow);
  color: var(--primary);
}

.turn-counter {
  font-size: 0.8rem;
  color: var(--text-dim);
  white-space: nowrap;
}

.clock-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.clock-chip {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.35rem 0.85rem;
  border-radius: 11px;
  background: var(--bg-card);
  border: 1.5px solid var(--outline);
  min-width: 130px;
  justify-content: space-between;
  transition: var(--transition-fast);
}

.clock-chip.active {
  border-color: var(--primary);
  box-shadow: 0 0 14px var(--primary-glow);
}

.clock-chip.low {
  border-color: var(--danger);
  color: var(--danger);
  animation: clockPulse 0.9s infinite;
}

@keyframes clockPulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}

.clock-label {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--text-dim);
}

.clock-time {
  font-family: 'JetBrains Mono', 'Manrope', monospace;
  font-size: 1.05rem;
  font-weight: 800;
}

.clock-vs {
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 1px;
  color: var(--text-dim);
}

.chess-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.12fr) minmax(350px, 0.88fr);
  gap: 1.25rem;
  align-items: stretch;
}

.board-column {
  display: flex;
  flex-direction: column;
  gap: 0.32rem;
  min-width: 0;
}

.board-stage-row {
  max-width: calc(var(--board-w) + 56px);
  width: 100%;
  margin: 0 auto;
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr);
  gap: 0.55rem;
  align-items: stretch;
}

.board-main-wrap {
  min-width: 0;
  display: flex;
  justify-content: center;
}

.eval-vertical {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem;
  padding: 0.45rem 0.2rem;
  border-radius: 13px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  min-height: 0;
}

.eval-cap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.08rem;
  line-height: 1.05;
  color: var(--text-dim);
}

.eval-cap.is-human-side .eval-pct {
  color: var(--text);
}

.eval-dot {
  font-size: 0.68rem;
}

.eval-pct {
  font-family: 'Manrope', sans-serif;
  font-size: 0.72rem;
  font-weight: 800;
}

.eval-you {
  font-size: 0.58rem;
  font-weight: 800;
  color: var(--primary);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.eval-v-track {
  position: relative;
  flex: 1;
  width: 14px;
  min-height: 120px;
  border-radius: 99px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.eval-v-track::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 1.5px;
  background: rgba(255, 255, 255, 0.45);
  pointer-events: none;
}

.eval-v-fill {
  width: 100%;
  transition: height 0.35s ease;
}

.eval-v-fill.is-red {
  background: linear-gradient(180deg, var(--danger), var(--warning));
}

.eval-v-fill.is-black {
  background: linear-gradient(180deg, var(--property-group-b), var(--primary));
}

.eval-delta-badge {
  font-family: 'JetBrains Mono', 'Manrope', monospace;
  font-size: 0.66rem;
  font-weight: 800;
  padding: 0.14rem 0.25rem;
  border-radius: 6px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  color: var(--text-dim);
  line-height: 1.1;
  text-align: center;
  max-width: 100%;
}

.eval-delta-badge.lead-red {
  color: var(--warning);
  border-color: var(--danger-border);
}

.eval-delta-badge.lead-black {
  color: var(--primary);
  border-color: var(--outline-strong);
}

@media (max-width: 640px) {
  .board-stage-row {
    grid-template-columns: 36px minmax(0, 1fr);
    gap: 0.35rem;
  }

  .eval-vertical {
    padding: 0.3rem 0.1rem;
    gap: 0.25rem;
  }

  .eval-v-track {
    width: 11px;
  }

  .eval-pct {
    font-size: 0.64rem;
  }

  .eval-delta-badge {
    font-size: 0.58rem;
    padding: 0.1rem 0.14rem;
  }
}

.captured-strip {
  max-width: calc(var(--board-w) + 56px);
  width: 100%;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.24rem 0.75rem;
  border-radius: 11px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  min-height: 30px;
}

.cap-label {
  font-size: 0.76rem;
  color: var(--text-dim);
  white-space: nowrap;
}

.cap-pieces {
  display: flex;
  flex-wrap: wrap;
  gap: 0.26rem;
}

.cap-chip {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #f3d6a4;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.8rem;
  font-weight: 800;
}

.cap-chip.red { color: #b91c1c; }
.cap-chip.black { color: #111827; }

.cap-empty {
  font-size: 0.76rem;
  color: var(--text-dim);
  font-style: italic;
}

.control-column {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  max-height: calc(var(--board-w) * 0.97 + 94px);
  min-height: 0;
  min-width: 0;
}

.panel-card {
  background: var(--bg-card);
  border: 1px solid var(--outline);
  border-radius: 16px;
  padding: 0.82rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.panel-card h2 {
  font-family: 'Manrope', sans-serif;
  font-size: 0.96rem;
  font-weight: 800;
}

.setting-group {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
}

.setting-label {
  font-size: 0.76rem;
  color: var(--text-dim);
  font-weight: 600;
  min-width: 88px;
  white-space: nowrap;
}

.segmented {
  flex: 1;
  display: flex;
  gap: 0.28rem;
  background: var(--bg-sidebar);
  padding: 0.2rem;
  border-radius: 11px;
  border: 1px solid var(--outline);
}

.segmented button {
  flex: 1;
  padding: 0.38rem 0.35rem;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--text-dim);
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  transition: var(--transition-fast);
  white-space: nowrap;
}

.segmented button.active {
  background: var(--primary);
  color: var(--text-inverse);
}

.puzzle-panel {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.puzzle-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.puzzle-progress {
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--success);
}

.puzzle-list {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  max-height: 120px;
  overflow-y: auto;
}

.puzzle-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.36rem 0.55rem;
  border-radius: 8px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  color: var(--text);
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  transition: var(--transition-fast);
}

.puzzle-btn.active {
  border-color: var(--primary);
  background: var(--primary-soft);
  color: var(--primary);
}

.puzzle-btn.solved .pz-diff {
  color: var(--success);
}

.pz-diff {
  font-size: 0.66rem;
  color: var(--text-dim);
  white-space: nowrap;
}

.puzzle-desc {
  font-size: 0.74rem;
  line-height: 1.4;
  color: var(--text-dim);
}

.puzzle-clue-btn {
  align-self: flex-start;
  padding: 0.26rem 0.55rem;
  border-radius: 7px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-glow);
  color: var(--accent);
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}

.puzzle-clue-box {
  padding: 0.4rem 0.6rem;
  border-radius: 8px;
  background: var(--bg-sidebar);
  border: 1px dashed var(--accent);
  font-size: 0.74rem;
  line-height: 1.4;
  color: var(--text);
}

.action-buttons {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.4rem;
  margin-top: 0.1rem;
}

.action-buttons.three-cols {
  grid-template-columns: repeat(3, 1fr);
}

.btn-resign {
  width: 100%;
  padding: 0.36rem;
  border-radius: 8px;
  background: var(--danger-bg);
  border: 1px solid var(--danger-border);
  color: var(--danger);
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
}

.hint-banner {
  max-width: calc(var(--board-w) + 56px);
  width: 100%;
  margin: 0 auto;
  padding: 0.42rem 0.8rem;
  border-radius: 12px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-glow);
  color: var(--text);
  font-size: 0.8rem;
  text-align: center;
}

.replay-mode-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  background: var(--primary-soft);
  border-color: var(--outline-strong);
}

.replay-live-link {
  padding: 0.16rem 0.55rem;
  border-radius: 7px;
  background: var(--primary);
  border: none;
  color: var(--text-inverse);
  font-size: 0.74rem;
  font-weight: 800;
  cursor: pointer;
}

.dev-ai-telemetry {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.72rem;
  background: var(--bg-sidebar);
  border-color: var(--outline-strong);
  color: var(--primary);
}

.secret-award-pill {
  padding: 0.36rem 0.85rem;
  border-radius: 999px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-glow);
  color: var(--accent);
  font-size: 0.82rem;
  font-weight: 800;
}

.victory-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9000;
  background: rgba(3, 8, 20, 0.72);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.victory-dialog {
  width: 100%;
  max-width: 430px;
  padding: 2rem 1.6rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.victory-trophy {
  font-size: 3.6rem;
}

.victory-dialog h2 {
  font-family: 'Manrope', sans-serif;
  font-size: 1.35rem;
  color: var(--primary);
}

.victory-meta {
  font-size: 0.88rem;
  color: var(--text-dim);
}

.victory-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.65rem;
  margin-top: 0.5rem;
}

.btn-primary,
.btn-secondary {
  padding: 0.45rem 0.4rem;
  border-radius: 9px;
  font-family: 'Manrope', sans-serif;
  font-weight: 800;
  font-size: 0.78rem;
  cursor: pointer;
  border: 1px solid var(--outline);
}

.btn-primary {
  background: var(--primary);
  border-color: var(--primary);
  color: var(--text-inverse);
}

.btn-secondary {
  background: var(--bg-sidebar);
  color: var(--text);
}

.btn-secondary:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

@media (max-width: 880px) {
  .chess-page {
    padding: 0.45rem 0.65rem 4.5rem;
  }

  .chess-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .control-column {
    max-height: none;
  }

  .title-block {
    order: 3;
    flex-basis: 100%;
  }
}

@media (max-width: 640px) {
  .setting-group {
    flex-direction: column;
    align-items: stretch;
    gap: 0.32rem;
  }

  .setting-label {
    min-width: 0;
  }

  .segmented {
    min-width: 0;
    width: 100%;
  }

  .segmented button {
    min-width: 0;
    padding: 0.36rem 0.25rem;
    font-size: 0.72rem;
    white-space: normal;
  }

  .captured-strip {
    flex-wrap: wrap;
  }
}

.chess-kbd-hint {
  margin-top: 0.1rem;
  font-size: 0.68rem;
  color: var(--text-dim);
  text-align: center;
}

.chess-kbd-hint kbd {
  padding: 0.04rem 0.28rem;
  border-radius: 4px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  font-size: 0.65rem;
  font-family: monospace;
}
</style>
