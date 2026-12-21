export type TileType =
  | 'FLOOR'
  | 'WALL'
  | 'PIT'
  | 'CRATE'
  | 'SWITCH'
  | 'GATE'
  | 'COLLECTIBLE'
  | 'GOAL'

export type Direction = 'N' | 'E' | 'S' | 'W'

export type CommandType =
  | 'FORWARD'
  | 'TURN_LEFT'
  | 'TURN_RIGHT'
  | 'JUMP'
  | 'INTERACT'

export interface Position {
  x: number
  y: number
}

export interface LevelData {
  id: number
  name: string
  width: number
  height: number
  tiles: TileType[][]
  start: {
    position: Position
    direction: Direction
  }
  allowedCommands: CommandType[]
  optimalSteps: number
}

export type GameEvent =
  | 'MOVED'
  | 'TURNED_LEFT'
  | 'TURNED_RIGHT'
  | 'JUMPED'
  | 'CRATE_PUSHED'
  | 'PIT_FILLED'
  | 'SWITCH_ACTIVATED'
  | 'GATE_OPENED'
  | 'COLLECTIBLE_COLLECTED'
  | 'REACHED_GOAL'
  | 'WALL_COLLISION'
  | 'PIT_FALL'
  | 'INVALID_JUMP'
  | 'OUT_OF_COMMANDS'
  | 'NO_INTERACTION'

export interface GameState {
  tiles: TileType[][]
  position: Position
  direction: Direction
  gateOpen: boolean
  switchActivated: boolean
  collectiblesCollected: number
  collectiblesRemaining: number
  isWon: boolean
  isFailed: boolean
}

export interface StepResult {
  commandIndex: number
  command: CommandType | null
  position: Position
  direction: Direction
  events: GameEvent[]
  isError: boolean
  isWin: boolean
  state: GameState
}

export interface RunSummary {
  stars: 0 | 1 | 2 | 3
  reachedGoal: boolean
  collectedAll: boolean
  collectiblesCollected: number
  collectiblesTotal: number
  commandsUsed: number
  optimalSteps: number
  failed: boolean
}
