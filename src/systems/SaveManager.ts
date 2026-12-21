export interface SavedProgress {
  unlockedLevels: number[]
  bestStars: Record<string, 0 | 1 | 2 | 3>
  isMuted: boolean
}

const STORAGE_KEY = 'robo-hat-mam-progress'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function cloneProgress(progress: SavedProgress): SavedProgress {
  return {
    unlockedLevels: [...progress.unlockedLevels],
    bestStars: { ...progress.bestStars },
    isMuted: progress.isMuted,
  }
}

function parseStars(value: unknown): 0 | 1 | 2 | 3 {
  if (value === 0 || value === 1 || value === 2 || value === 3) {
    return value
  }
  throw new Error('Saved progress contains an invalid star count.')
}

export class SaveManager {
  private readonly storage: Storage
  private progress: SavedProgress

  constructor(storage?: Storage) {
    if (storage) {
      this.storage = storage
    } else {
      try {
        this.storage = window.localStorage
      } catch (error) {
        throw new Error('Progress storage is unavailable.', { cause: error })
      }
    }
    this.progress = this.load()
  }

  getProgress(): SavedProgress {
    return cloneProgress(this.progress)
  }

  isLevelUnlocked(levelId: number): boolean {
    return this.progress.unlockedLevels.includes(levelId)
  }

  getBestStars(levelId: number): 0 | 1 | 2 | 3 {
    return this.progress.bestStars[String(levelId)] ?? 0
  }

  isMuted(): boolean {
    return this.progress.isMuted
  }

  setMuted(isMuted: boolean): SavedProgress {
    const next = { ...this.progress, isMuted }
    this.persist(next)
    this.progress = next
    return this.getProgress()
  }

  recordCompletion(
    levelId: number,
    stars: 0 | 1 | 2 | 3,
    totalLevels: number,
  ): SavedProgress {
    if (
      !Number.isInteger(levelId) ||
      levelId < 1 ||
      !Number.isInteger(totalLevels) ||
      totalLevels < levelId
    ) {
      throw new Error('Level id and total level count must be valid.')
    }

    const bestStars = { ...this.progress.bestStars }
    const previousBest = bestStars[String(levelId)] ?? 0
    if (stars > previousBest) {
      bestStars[String(levelId)] = stars
    }

    const unlockedLevels = [...this.progress.unlockedLevels]
    if (
      stars > 0 &&
      levelId < totalLevels &&
      !unlockedLevels.includes(levelId + 1)
    ) {
      unlockedLevels.push(levelId + 1)
      unlockedLevels.sort((left, right) => left - right)
    }

    const next = { ...this.progress, bestStars, unlockedLevels }
    this.persist(next)
    this.progress = next
    return this.getProgress()
  }

  private load(): SavedProgress {
    const serialized = this.storage.getItem(STORAGE_KEY)
    if (serialized === null) {
      return { unlockedLevels: [1], bestStars: {}, isMuted: false }
    }

    let value: unknown
    try {
      value = JSON.parse(serialized) as unknown
    } catch (error) {
      throw new Error('Saved progress could not be parsed.', { cause: error })
    }

    if (
      !isRecord(value) ||
      !Array.isArray(value.unlockedLevels) ||
      !isRecord(value.bestStars) ||
      typeof value.isMuted !== 'boolean'
    ) {
      throw new Error('Saved progress has an invalid format.')
    }

    const unlockedValues: unknown[] = value.unlockedLevels
    const unlockedLevels = unlockedValues.map((levelId) => {
      if (!Number.isInteger(levelId) || typeof levelId !== 'number' || levelId < 1) {
        throw new Error('Saved progress contains an invalid unlocked level.')
      }
      return levelId
    })
    const bestStars: SavedProgress['bestStars'] = {}
    for (const [levelId, starValue] of Object.entries(value.bestStars)) {
      bestStars[levelId] = parseStars(starValue)
    }

    return {
      unlockedLevels: [...new Set([1, ...unlockedLevels])].sort(
        (left, right) => left - right,
      ),
      bestStars,
      isMuted: value.isMuted,
    }
  }

  private persist(progress: SavedProgress): void {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(progress))
  }
}
