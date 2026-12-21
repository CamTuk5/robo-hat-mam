import { useEffect, useRef, useState } from 'react'
import levelsData from './data/levels.json'
import { LevelSelectModal } from './components/LevelSelectModal'
import { WinModal } from './components/WinModal'
import { GameEngine } from './logic/GameEngine'
import { Scene3D } from './render/Scene3D'
import { AudioManager } from './systems/AudioManager'
import type { AudioCue } from './systems/AudioManager'
import { SaveManager } from './systems/SaveManager'
import type { SavedProgress } from './systems/SaveManager'
import type {
  CommandType,
  Direction,
  LevelData,
  Position,
  RunSummary,
  StepResult,
  TileType,
} from './types/game'
import './App.css'

const COMMAND_INFO: Record<
  CommandType,
  { label: string; icon: string; style: 'movement' | 'interaction' }
> = {
  FORWARD: { label: 'Tiến', icon: '↑', style: 'movement' },
  TURN_LEFT: { label: 'Trái', icon: '↶', style: 'movement' },
  TURN_RIGHT: { label: 'Phải', icon: '↷', style: 'movement' },
  JUMP: { label: 'Nhảy', icon: '↗', style: 'movement' },
  INTERACT: { label: 'Tương tác', icon: '✦', style: 'interaction' },
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseTile(value: unknown): TileType {
  switch (value) {
    case 'FLOOR':
    case 'WALL':
    case 'PIT':
    case 'CRATE':
    case 'SWITCH':
    case 'GATE':
    case 'COLLECTIBLE':
    case 'GOAL':
      return value
    default:
      throw new Error(`Unsupported tile type: ${String(value)}`)
  }
}

function parseDirection(value: unknown): Direction {
  switch (value) {
    case 'N':
    case 'E':
    case 'S':
    case 'W':
      return value
    default:
      throw new Error(`Unsupported direction: ${String(value)}`)
  }
}

function parseCommand(value: unknown): CommandType {
  switch (value) {
    case 'FORWARD':
    case 'TURN_LEFT':
    case 'TURN_RIGHT':
    case 'JUMP':
    case 'INTERACT':
      return value
    default:
      throw new Error(`Unsupported command: ${String(value)}`)
  }
}

function parsePosition(value: unknown): Position {
  if (!isRecord(value) || typeof value.x !== 'number' || typeof value.y !== 'number') {
    throw new Error('Invalid level position.')
  }
  return { x: value.x, y: value.y }
}

function parseLevel(value: unknown): LevelData {
  if (!isRecord(value)) {
    throw new Error('Invalid level data.')
  }
  if (
    typeof value.id !== 'number' ||
    typeof value.name !== 'string' ||
    typeof value.width !== 'number' ||
    typeof value.height !== 'number' ||
    typeof value.optimalSteps !== 'number' ||
    !Array.isArray(value.tiles) ||
    !Array.isArray(value.allowedCommands) ||
    !isRecord(value.start)
  ) {
    throw new Error('Level data is missing required fields.')
  }

  const start = value.start
  const tileRows: unknown[] = value.tiles
  const allowedCommandValues: unknown[] = value.allowedCommands
  const tiles = tileRows.map((row: unknown) => {
    if (!Array.isArray(row)) {
      throw new Error(`Invalid tile row in level ${value.id}.`)
    }
    const tileValues: unknown[] = row
    return tileValues.map(parseTile)
  })

  return {
    id: value.id,
    name: value.name,
    width: value.width,
    height: value.height,
    tiles,
    start: {
      position: parsePosition(start.position),
      direction: parseDirection(start.direction),
    },
    allowedCommands: allowedCommandValues.map(parseCommand),
    optimalSteps: value.optimalSteps,
  }
}

const levels: LevelData[] = levelsData.map(parseLevel)

function getErrorMessage(result: StepResult): string {
  if (result.events.includes('PIT_FALL')) {
    return 'Ôi! Robot rơi xuống hố. Thử lại nhé!'
  }
  if (result.events.includes('INVALID_JUMP')) {
    return 'Chỉ nhảy khi có hố ngay phía trước!'
  }
  if (result.events.includes('WALL_COLLISION')) {
    return 'Robot vướng vật cản. Hãy sửa chương trình nhé!'
  }
  if (result.events.includes('OUT_OF_COMMANDS')) {
    return 'Hết lệnh trước khi tới đích. Thử thêm thẻ nhé!'
  }
  return 'Có lỗi rồi, thử lại nhé!'
}

function App() {
  const canvasHostRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<Scene3D | null>(null)
  const engineRef = useRef<GameEngine | null>(null)
  const audioRef = useRef<AudioManager | null>(null)
  const saveManagerRef = useRef<SaveManager | null>(null)
  const resultsRef = useRef<StepResult[] | null>(null)
  const resultCursorRef = useRef(0)
  const isRunningRef = useRef(false)
  const playbackIdRef = useRef(0)
  const [selectedLevelId, setSelectedLevelId] = useState(1)
  const [commands, setCommands] = useState<CommandType[]>([])
  const [isRunning, setIsRunning] = useState(false)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [errorIndex, setErrorIndex] = useState<number | null>(null)
  const [executionCount, setExecutionCount] = useState(0)
  const [summary, setSummary] = useState<RunSummary>({
    stars: 0,
    reachedGoal: false,
    collectedAll: false,
    collectiblesCollected: 0,
    collectiblesTotal: 0,
    commandsUsed: 0,
    optimalSteps: 0,
    failed: false,
  })
  const [statusMessage, setStatusMessage] = useState('')
  const [progress, setProgress] = useState<SavedProgress>({
    unlockedLevels: [1],
    bestStars: {},
    isMuted: false,
  })
  const [isMuted, setIsMuted] = useState(false)
  const [isLevelSelectOpen, setIsLevelSelectOpen] = useState(false)
  const [isWinModalOpen, setIsWinModalOpen] = useState(false)
  const [storageNotice, setStorageNotice] = useState('')
  const selectedLevel = levels.find((level) => level.id === selectedLevelId)

  useEffect(() => {
    const host = canvasHostRef.current
    if (!host) {
      return
    }

    const scene = new Scene3D(host)
    sceneRef.current = scene
    const handleResize = (): void => scene.resize()
    window.addEventListener('resize', handleResize)

    return () => {
      playbackIdRef.current += 1
      window.removeEventListener('resize', handleResize)
      scene.dispose()
      sceneRef.current = null
    }
  }, [])

  useEffect(() => {
    const audio = new AudioManager()
    audioRef.current = audio
    try {
      const saveManager = new SaveManager()
      saveManagerRef.current = saveManager
      const savedProgress = saveManager.getProgress()
      setProgress(savedProgress)
      setIsMuted(savedProgress.isMuted)
      audio.setMuted(savedProgress.isMuted)
    } catch (error) {
      console.error('Unable to load saved progress.', error)
      setStorageNotice('Không thể đọc dữ liệu đã lưu trên thiết bị.')
    }

    return () => {
      audio.dispose()
      audioRef.current = null
      saveManagerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!selectedLevel) {
      return
    }
    const engine = new GameEngine(selectedLevel)
    engineRef.current = engine
    resultsRef.current = null
    resultCursorRef.current = 0
    setCommands([])
    setIsRunning(false)
    isRunningRef.current = false
    setActiveIndex(null)
    setErrorIndex(null)
    setExecutionCount(0)
    setSummary(engine.getRunSummary())
    setStatusMessage('')
    setIsLevelSelectOpen(false)
    setIsWinModalOpen(false)
    sceneRef.current?.loadLevel(selectedLevel)
  }, [selectedLevel])

  const showStorageError = (message: string, error: unknown): void => {
    console.error(message, error)
    setStorageNotice('Không lưu được tiến trình. Kiểm tra cài đặt lưu trữ của trình duyệt.')
  }

  const updateSessionProgress = (levelId: number, stars: RunSummary['stars']): void => {
    setProgress((current) => {
      const previousBest = current.bestStars[String(levelId)] ?? 0
      const bestStars =
        stars > previousBest
          ? { ...current.bestStars, [String(levelId)]: stars }
          : current.bestStars
      const unlockedLevels =
        stars > 0 && levelId < levels.length
          ? [...new Set([...current.unlockedLevels, levelId + 1])].sort(
              (left, right) => left - right,
            )
          : current.unlockedLevels
      return { ...current, bestStars, unlockedLevels }
    })
  }

  const playCue = (cue: AudioCue): void => {
    audioRef.current?.play(cue)
  }

  const playStepAudio = (result: StepResult): void => {
    if (result.isError) {
      playCue('error')
      return
    }
    if (result.events.includes('SWITCH_ACTIVATED')) {
      playCue('switch')
    } else if (result.events.includes('COLLECTIBLE_COLLECTED')) {
      playCue('collect')
    } else if (result.events.includes('CRATE_PUSHED')) {
      playCue('push')
    } else if (result.events.includes('JUMPED')) {
      playCue('jump')
    } else if (
      result.events.includes('TURNED_LEFT') ||
      result.events.includes('TURNED_RIGHT')
    ) {
      playCue('turn')
    } else if (result.events.includes('MOVED')) {
      playCue('step')
    }
    if (result.isWin) {
      playCue('win')
    }
  }

  const clearPlayback = (): void => {
    resultsRef.current = null
    resultCursorRef.current = 0
    setActiveIndex(null)
    setErrorIndex(null)
    setExecutionCount(0)
    setStatusMessage('')
  }

  const resetGame = (): void => {
    if (isRunningRef.current || !selectedLevel) {
      return
    }
    clearPlayback()
    engineRef.current?.reset()
    if (engineRef.current) {
      setSummary(engineRef.current.getRunSummary())
    }
    setIsWinModalOpen(false)
    sceneRef.current?.loadLevel(selectedLevel)
  }

  const updateProgram = (nextCommands: CommandType[]): void => {
    if (isRunningRef.current || !selectedLevel) {
      return
    }
    playCue('click')
    setCommands(nextCommands)
    clearPlayback()
    engineRef.current = new GameEngine(selectedLevel)
    setSummary(engineRef.current.getRunSummary())
    sceneRef.current?.loadLevel(selectedLevel)
  }

  const prepareProgram = (): StepResult[] | null => {
    if (!selectedLevel || commands.length === 0) {
      return null
    }
    const engine = new GameEngine(selectedLevel)
    engineRef.current = engine
    sceneRef.current?.loadLevel(selectedLevel)
    const results = engine.runProgram(commands)
    resultsRef.current = results
    resultCursorRef.current = 0
    setSummary({
      stars: 0,
      reachedGoal: false,
      collectedAll: false,
      collectiblesCollected: 0,
      collectiblesTotal: engine.getRunSummary().collectiblesTotal,
      commandsUsed: 0,
      optimalSteps: selectedLevel.optimalSteps,
      failed: false,
    })
    setExecutionCount(0)
    setErrorIndex(null)
    setStatusMessage('')
    return results
  }

  const animateResults = async (
    results: StepResult[],
    startIndex: number,
    endIndex: number,
    level: LevelData,
  ): Promise<void> => {
    if (isRunningRef.current) {
      return
    }
    isRunningRef.current = true
    setIsRunning(true)
    const playbackId = ++playbackIdRef.current
    const scene = sceneRef.current
    const engine = engineRef.current
    let isTerminal = false

    try {
      for (let index = startIndex; index < endIndex; index += 1) {
        const result = results[index]
        if (!result || !scene) {
          break
        }
        playStepAudio(result)
        setActiveIndex(
          result.command !== null && result.commandIndex < commands.length
            ? result.commandIndex
            : null,
        )
        if (result.command !== null) {
          setExecutionCount(result.commandIndex + 1)
        }

        await scene.animateStep(result)
        if (
          playbackId !== playbackIdRef.current ||
          sceneRef.current !== scene
        ) {
          return
        }
        resultCursorRef.current = index + 1

        if (result.isError) {
          const visibleErrorIndex = Math.min(
            result.commandIndex,
            commands.length - 1,
          )
          setErrorIndex(visibleErrorIndex >= 0 ? visibleErrorIndex : null)
          setSummary(engine?.getRunSummary() ?? summary)
          setStatusMessage(getErrorMessage(result))
          scene.loadLevel(level)
          isTerminal = true
          break
        }
        if (result.isWin) {
          const finalSummary = engine?.getRunSummary() ?? summary
          setSummary(finalSummary)
          setStatusMessage('Tới đích rồi! Tuyệt vời!')
          setIsWinModalOpen(true)
          if (finalSummary.reachedGoal && engine) {
            try {
              const savedProgress = saveManagerRef.current?.recordCompletion(
                level.id,
                finalSummary.stars,
                levels.length,
              )
              if (savedProgress) {
                setProgress(savedProgress)
                setStorageNotice('')
              } else {
                updateSessionProgress(level.id, finalSummary.stars)
              }
            } catch (error) {
              showStorageError('Unable to save completed level.', error)
              updateSessionProgress(level.id, finalSummary.stars)
            }
          }
          isTerminal = true
          break
        }
      }

      if (isTerminal) {
        resultsRef.current = null
        resultCursorRef.current = 0
      }
    } finally {
      if (playbackId === playbackIdRef.current) {
        isRunningRef.current = false
        setIsRunning(false)
        setActiveIndex(null)
      }
    }
  }

  const runProgram = (): void => {
    if (isRunningRef.current || !selectedLevel) {
      return
    }
    playCue('click')
    const results = prepareProgram()
    if (results) {
      void animateResults(results, 0, results.length, selectedLevel)
    }
  }

  const runOneStep = (): void => {
    if (isRunningRef.current || !selectedLevel) {
      return
    }
    playCue('click')
    const results = resultsRef.current ?? prepareProgram()
    if (!results) {
      return
    }

    const startIndex = resultCursorRef.current
    if (startIndex >= results.length) {
      return
    }
    let endIndex = Math.min(startIndex + 1, results.length)
    const currentResult = results[startIndex]
    const followingResult = results[endIndex]
    if (
      currentResult?.command !== null &&
      currentResult?.isError === false &&
      currentResult?.isWin === false &&
      followingResult?.command === null
    ) {
      endIndex += 1
    }
    void animateResults(results, startIndex, endIndex, selectedLevel)
  }

  const selectLevel = (levelId: number): void => {
    if (
      isRunningRef.current ||
      !levels.some((level) => level.id === levelId) ||
      !progress.unlockedLevels.includes(levelId)
    ) {
      return
    }
    playCue('click')
    setIsLevelSelectOpen(false)
    setSelectedLevelId(levelId)
  }

  const openLevelSelect = (): void => {
    if (!isRunningRef.current) {
      playCue('click')
      setIsLevelSelectOpen(true)
    }
  }

  const toggleMute = (): void => {
    const nextMuted = !isMuted
    audioRef.current?.setMuted(nextMuted)
    setIsMuted(nextMuted)
    try {
      const savedProgress = saveManagerRef.current?.setMuted(nextMuted)
      if (savedProgress) {
        setProgress(savedProgress)
        setStorageNotice('')
      }
    } catch (error) {
      showStorageError('Unable to save audio preference.', error)
    }
    if (!nextMuted) {
      playCue('click')
    }
  }

  const replayLevel = (): void => {
    setIsWinModalOpen(false)
    resetGame()
  }

  const continueToNextLevel = (): void => {
    setIsWinModalOpen(false)
    selectLevel(selectedLevelId + 1)
  }

  const chooseLevelsAfterWin = (): void => {
    setIsWinModalOpen(false)
    setIsLevelSelectOpen(true)
  }

  const starCount = summary.stars

  return (
    <main className="game-shell">
      <section className="board-panel" aria-label="Sân chơi 3D">
        <div className="scene-host" ref={canvasHostRef} />
        <header className="game-header">
          <div className="level-details">
            <div className="level-title">
              <span className="level-number">MÀN {selectedLevelId}</span>
              <strong>{selectedLevel?.name}</strong>
            </div>
            <div className="level-score" aria-label={`${starCount} sao`}>
              {[1, 2, 3].map((star) => (
                <span
                  key={star}
                  className={star <= starCount ? 'star earned' : 'star'}
                  aria-hidden="true"
                >
                  ★
                </span>
              ))}
            </div>
          </div>
          <div className="header-actions">
            <button
              className="header-button"
              type="button"
              disabled={isRunning}
              onClick={openLevelSelect}
            >
              Chọn màn
            </button>
            <button
              className="sound-button"
              type="button"
              aria-label={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
              aria-pressed={!isMuted}
              onClick={toggleMute}
            >
              <span aria-hidden="true">{isMuted ? '🔇' : '🔊'}</span>
            </button>
          </div>
        </header>
        <div className="board-hint">Kéo để xoay góc nhìn</div>
      </section>

      <section className="controls-panel" aria-label="Bảng điều khiển">
        <div className="program-section">
          <div className="section-heading">
            <h1>Chương trình</h1>
            <span className="command-count">
              {executionCount}/{selectedLevel?.optimalSteps ?? 0}
            </span>
          </div>
          <div className="program-list" aria-label="Các thẻ lệnh đã chọn">
            {commands.length === 0 ? (
              <span className="program-empty">Chạm thẻ bên dưới để bắt đầu</span>
            ) : (
              commands.map((command, index) => (
                <button
                  className={[
                    'program-card',
                    COMMAND_INFO[command].style,
                    activeIndex === index ? 'is-active' : '',
                    errorIndex === index ? 'is-error' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  key={`${command}-${index}`}
                  type="button"
                  title={`Xóa thẻ ${index + 1}: ${COMMAND_INFO[command].label}`}
                  aria-label={`Thẻ ${index + 1}: ${COMMAND_INFO[command].label}. Chạm để xóa.`}
                  disabled={isRunning}
                  onClick={() =>
                    updateProgram(commands.filter((_, cardIndex) => cardIndex !== index))
                  }
                >
                  <span className="program-card-number">{index + 1}</span>
                  <span aria-hidden="true">{COMMAND_INFO[command].icon}</span>
                  <span>{COMMAND_INFO[command].label}</span>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="command-section">
          <div className="section-heading">
            <h2>Thẻ lệnh</h2>
            <span>Chạm để thêm</span>
          </div>
          <div className="command-tray">
            {selectedLevel?.allowedCommands.map((command) => (
              <button
                className={`command-button ${COMMAND_INFO[command].style}`}
                key={command}
                type="button"
                disabled={isRunning}
                onClick={() => updateProgram([...commands, command])}
              >
                <span className="command-icon" aria-hidden="true">
                  {COMMAND_INFO[command].icon}
                </span>
                <span>{COMMAND_INFO[command].label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="control-footer">
          <div
            className={`game-status ${errorIndex !== null ? 'status-error' : ''}`}
            role="status"
            aria-live="polite"
          >
            {storageNotice || statusMessage || 'Sắp xếp thẻ lệnh rồi nhấn Chạy!'}
          </div>
          <div className="action-buttons">
            <button
              className="action-button clear-button"
              type="button"
              disabled={isRunning || commands.length === 0}
              onClick={() => updateProgram([])}
            >
              Xóa hết
            </button>
            <button
              className="action-button reset-button"
              type="button"
              disabled={isRunning}
              onClick={resetGame}
            >
              Đặt lại
            </button>
            <button
              className="action-button step-button"
              type="button"
              disabled={isRunning || commands.length === 0}
              onClick={runOneStep}
            >
              Từng bước
            </button>
            <button
              className="action-button play-button"
              type="button"
              disabled={isRunning || commands.length === 0}
              onClick={runProgram}
            >
              {isRunning ? 'Đang chạy…' : 'Chạy'}
            </button>
          </div>
        </div>
      </section>
      <LevelSelectModal
        isOpen={isLevelSelectOpen}
        isRunning={isRunning}
        selectedLevelId={selectedLevelId}
        levels={levels.map((level) => ({
          id: level.id,
          name: level.name,
          isUnlocked: progress.unlockedLevels.includes(level.id),
          stars: progress.bestStars[String(level.id)] ?? 0,
        }))}
        onClose={() => setIsLevelSelectOpen(false)}
        onSelect={selectLevel}
      />
      <WinModal
        isOpen={isWinModalOpen}
        levelId={selectedLevelId}
        levelName={selectedLevel?.name ?? ''}
        stars={summary.stars}
        commandsUsed={summary.commandsUsed}
        optimalSteps={summary.optimalSteps}
        isLastLevel={selectedLevelId === levels.length}
        onReplay={replayLevel}
        onNextLevel={continueToNextLevel}
        onChooseLevels={chooseLevelsAfterWin}
      />
    </main>
  )
}

export default App
