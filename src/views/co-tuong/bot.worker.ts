import { findBestMoveWithTelemetry, type BotSearchTelemetry } from './engine'
import type { BoardState, BotDifficulty, Side } from './types'

export interface BotWorkerRequest {
  requestId: number
  boardState: BoardState
  aiSide: Side
  difficulty: BotDifficulty
}

export interface BotWorkerResponse {
  requestId: number
  telemetry: BotSearchTelemetry
}

const workerScope = globalThis as unknown as {
  postMessage: (message: BotWorkerResponse) => void
}

globalThis.addEventListener('message', (event: Event) => {
  const msgEvent = event as MessageEvent<BotWorkerRequest>
  const { requestId, boardState, aiSide, difficulty } = msgEvent.data
  const telemetry = findBestMoveWithTelemetry(boardState, aiSide, difficulty)
  workerScope.postMessage({ requestId, telemetry })
})
