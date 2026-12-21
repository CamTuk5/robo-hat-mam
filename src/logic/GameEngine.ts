import type {
  CommandType,
  Direction,
  GameEvent,
  GameState,
  LevelData,
  Position,
  RunSummary,
  StepResult,
  TileType,
} from '../types/game'

const DIRECTIONS: Direction[] = ['N', 'E', 'S', 'W']
const DELTAS: Record<Direction, Position> = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 },
}

function cloneTiles(tiles: TileType[][]): TileType[][] {
  return tiles.map((row) => [...row])
}

function cloneState(state: GameState): GameState {
  return {
    ...state,
    tiles: cloneTiles(state.tiles),
    position: { ...state.position },
  }
}

function cloneLevel(level: LevelData): LevelData {
  return {
    ...level,
    tiles: cloneTiles(level.tiles),
    start: {
      position: { ...level.start.position },
      direction: level.start.direction,
    },
    allowedCommands: [...level.allowedCommands],
  }
}

export class GameEngine {
  private readonly level: LevelData
  private readonly initialState: GameState
  private state: GameState
  private summary: RunSummary

  constructor(level: LevelData) {
    this.level = cloneLevel(level)
    this.validateLevel()
    this.initialState = this.createInitialState()
    this.state = cloneState(this.initialState)
    this.summary = this.createEmptySummary()
  }

  getState(): GameState {
    return cloneState(this.state)
  }

  getRunSummary(): RunSummary {
    return { ...this.summary }
  }

  reset(): void {
    this.state = cloneState(this.initialState)
    this.summary = this.createEmptySummary()
  }

  runProgram(commands: CommandType[]): StepResult[] {
    this.state = cloneState(this.initialState)
    const results: StepResult[] = []
    let commandsUsed = 0
    let failed = false

    for (let commandIndex = 0; commandIndex < commands.length; commandIndex += 1) {
      if (this.state.isWon) {
        break
      }

      const command = commands[commandIndex]
      if (command === undefined) {
        break
      }

      commandsUsed += 1
      const events = this.execute(command)
      const isError = this.state.isFailed
      failed = isError
      results.push(this.createStepResult(commandIndex, command, events))

      if (isError || this.state.isWon) {
        break
      }
    }

    if (!this.state.isWon && !failed) {
      failed = true
      this.state.isFailed = true
      results.push(
        this.createStepResult(commands.length, null, ['OUT_OF_COMMANDS'], true),
      )
    }

    const finalResult = results[results.length - 1]
    const finalState = finalResult?.state ?? this.getState()
    const reachedGoal = finalState.isWon
    const collectiblesTotal = this.countInitialCollectibles()
    const collectiblesCollected = finalState.collectiblesCollected
    const collectedAll = collectiblesCollected === collectiblesTotal
    const hasTwoStars = reachedGoal && collectedAll

    let stars: RunSummary['stars'] = 0
    if (reachedGoal) {
      stars = 1
      if (hasTwoStars) {
        stars = 2
        if (commandsUsed <= this.level.optimalSteps) {
          stars = 3
        }
      }
    }

    this.summary = {
      stars,
      reachedGoal,
      collectedAll,
      collectiblesCollected,
      collectiblesTotal,
      commandsUsed,
      optimalSteps: this.level.optimalSteps,
      failed,
    }

    if (failed) {
      this.state = cloneState(this.initialState)
    }

    return results
  }

  private execute(command: CommandType): GameEvent[] {
    const events: GameEvent[] = []

    switch (command) {
      case 'FORWARD':
        this.moveForward(events)
        break
      case 'TURN_LEFT':
        this.turn(-1)
        events.push('TURNED_LEFT')
        break
      case 'TURN_RIGHT':
        this.turn(1)
        events.push('TURNED_RIGHT')
        break
      case 'JUMP':
        this.jump(events)
        break
      case 'INTERACT':
        this.interact(events)
        break
    }

    return events
  }

  private moveForward(events: GameEvent[]): void {
    const target = this.positionInDirection(1)
    const tile = this.getTile(target)

    if (tile === null || this.isBlocked(tile)) {
      this.state.isFailed = true
      events.push('WALL_COLLISION')
      return
    }
    if (tile === 'PIT') {
      this.state.isFailed = true
      events.push('PIT_FALL')
      return
    }

    this.state.position = target
    events.push('MOVED')
    this.collectIfPresent(events)
    this.checkGoal(events)
  }

  private jump(events: GameEvent[]): void {
    const pit = this.getTile(this.positionInDirection(1))
    if (pit !== 'PIT') {
      this.state.isFailed = true
      events.push('INVALID_JUMP')
      return
    }

    const landing = this.positionInDirection(2)
    const landingTile = this.getTile(landing)
    if (landingTile === null || this.isBlocked(landingTile)) {
      this.state.isFailed = true
      events.push('WALL_COLLISION')
      return
    }
    if (landingTile === 'PIT') {
      this.state.isFailed = true
      events.push('PIT_FALL')
      return
    }

    this.state.position = landing
    events.push('JUMPED')
    this.collectIfPresent(events)
    this.checkGoal(events)
  }

  private interact(events: GameEvent[]): void {
    const front = this.positionInDirection(1)
    const frontTile = this.getTile(front)

    if (frontTile === 'CRATE') {
      const destination = this.positionInDirection(2)
      const destinationTile = this.getTile(destination)

      if (destinationTile === 'PIT') {
        this.state.tiles[front.y]![front.x] = 'FLOOR'
        this.state.tiles[destination.y]![destination.x] = 'FLOOR'
        events.push('CRATE_PUSHED', 'PIT_FILLED')
        return
      }

      if (destinationTile !== 'FLOOR') {
        this.state.isFailed = true
        events.push('WALL_COLLISION')
        return
      }

      this.state.tiles[front.y]![front.x] = 'FLOOR'
      this.state.tiles[destination.y]![destination.x] = 'CRATE'
      events.push('CRATE_PUSHED')
      return
    }

    if (
      this.getTile(this.state.position) === 'SWITCH' ||
      frontTile === 'SWITCH'
    ) {
      if (!this.state.switchActivated) {
        this.state.switchActivated = true
        this.state.gateOpen = true
        events.push('SWITCH_ACTIVATED', 'GATE_OPENED')
      } else {
        events.push('NO_INTERACTION')
      }
      return
    }

    events.push('NO_INTERACTION')
  }

  private collectIfPresent(events: GameEvent[]): void {
    const { x, y } = this.state.position
    if (this.state.tiles[y]?.[x] === 'COLLECTIBLE') {
      this.state.tiles[y]![x] = 'FLOOR'
      this.state.collectiblesCollected += 1
      this.state.collectiblesRemaining -= 1
      events.push('COLLECTIBLE_COLLECTED')
    }
  }

  private checkGoal(events: GameEvent[]): void {
    if (this.getTile(this.state.position) === 'GOAL') {
      this.state.isWon = true
      events.push('REACHED_GOAL')
    }
  }

  private turn(amount: -1 | 1): void {
    const currentIndex = DIRECTIONS.indexOf(this.state.direction)
    const nextIndex = (currentIndex + amount + DIRECTIONS.length) % DIRECTIONS.length
    this.state.direction = DIRECTIONS[nextIndex]!
  }

  private positionInDirection(distance: number): Position {
    const delta = DELTAS[this.state.direction]
    return {
      x: this.state.position.x + delta.x * distance,
      y: this.state.position.y + delta.y * distance,
    }
  }

  private getTile(position: Position): TileType | null {
    if (
      position.x < 0 ||
      position.y < 0 ||
      position.x >= this.level.width ||
      position.y >= this.level.height
    ) {
      return null
    }
    return this.state.tiles[position.y]?.[position.x] ?? null
  }

  private isBlocked(tile: TileType): boolean {
    return (
      tile === 'WALL' ||
      tile === 'CRATE' ||
      (tile === 'GATE' && !this.state.gateOpen)
    )
  }

  private createStepResult(
    commandIndex: number,
    command: CommandType | null,
    events: GameEvent[],
    isError = this.state.isFailed,
  ): StepResult {
    const state = cloneState(this.state)
    return {
      commandIndex,
      command,
      position: { ...state.position },
      direction: state.direction,
      events: [...events],
      isError,
      isWin: state.isWon,
      state,
    }
  }

  private createInitialState(): GameState {
    const collectiblesTotal = this.countInitialCollectibles()
    return {
      tiles: cloneTiles(this.level.tiles),
      position: { ...this.level.start.position },
      direction: this.level.start.direction,
      gateOpen: false,
      switchActivated: false,
      collectiblesCollected: 0,
      collectiblesRemaining: collectiblesTotal,
      isWon: false,
      isFailed: false,
    }
  }

  private createEmptySummary(): RunSummary {
    return {
      stars: 0,
      reachedGoal: false,
      collectedAll: this.countInitialCollectibles() === 0,
      collectiblesCollected: 0,
      collectiblesTotal: this.countInitialCollectibles(),
      commandsUsed: 0,
      optimalSteps: this.level.optimalSteps,
      failed: false,
    }
  }

  private countInitialCollectibles(): number {
    return this.level.tiles.reduce(
      (total, row) =>
        total + row.filter((tile) => tile === 'COLLECTIBLE').length,
      0,
    )
  }

  private validateLevel(): void {
    if (
      !Number.isInteger(this.level.width) ||
      !Number.isInteger(this.level.height) ||
      this.level.width <= 0 ||
      this.level.height <= 0
    ) {
      throw new Error('Level dimensions must be positive integers.')
    }
    if (
      this.level.tiles.length !== this.level.height ||
      this.level.tiles.some((row) => row.length !== this.level.width)
    ) {
      throw new Error('Level tile grid does not match its dimensions.')
    }

    const { x, y } = this.level.start.position
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      y < 0 ||
      x >= this.level.width ||
      y >= this.level.height ||
      this.level.tiles[y]?.[x] === undefined ||
      this.level.tiles[y]?.[x] === 'WALL' ||
      this.level.tiles[y]?.[x] === 'PIT' ||
      this.level.tiles[y]?.[x] === 'CRATE' ||
      this.level.tiles[y]?.[x] === 'GATE'
    ) {
      throw new Error('Level start position must be on a walkable tile.')
    }
    if (!this.level.tiles.some((row) => row.includes('GOAL'))) {
      throw new Error('Level must contain a goal tile.')
    }
    if (
      !Number.isInteger(this.level.optimalSteps) ||
      this.level.optimalSteps < 0
    ) {
      throw new Error('Level optimalSteps must be a non-negative integer.')
    }
  }
}
