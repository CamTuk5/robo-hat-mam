import { useEffect } from 'react'

export interface LevelSelectItem {
  id: number
  name: string
  isUnlocked: boolean
  stars: 0 | 1 | 2 | 3
}

interface LevelSelectModalProps {
  isOpen: boolean
  isRunning: boolean
  levels: LevelSelectItem[]
  selectedLevelId: number
  onClose: () => void
  onSelect: (levelId: number) => void
}

export function LevelSelectModal({
  isOpen,
  isRunning,
  levels,
  selectedLevelId,
  onClose,
  onSelect,
}: LevelSelectModalProps) {
  useEffect(() => {
    if (!isOpen) {
      return
    }
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !isRunning) {
        onClose()
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [isOpen, isRunning, onClose])

  if (!isOpen) {
    return null
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isRunning) {
          onClose()
        }
      }}
    >
      <section
        className="modal-panel level-select-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="level-select-title"
      >
        <header className="modal-header">
          <div>
            <p className="modal-eyebrow">CHỌN THỬ THÁCH</p>
            <h2 id="level-select-title">Các màn chơi</h2>
          </div>
          <button
            className="modal-close"
            type="button"
            aria-label="Đóng chọn màn"
            disabled={isRunning}
            onClick={onClose}
          >
            ×
          </button>
        </header>
        <div className="level-grid">
          {levels.map((level) => (
            <button
              className={[
                'level-option',
                level.id === selectedLevelId ? 'is-selected' : '',
                !level.isUnlocked ? 'is-locked' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              key={level.id}
              type="button"
              disabled={!level.isUnlocked || isRunning}
              aria-label={
                level.isUnlocked
                  ? `Màn ${level.id}, ${level.stars} sao`
                  : `Màn ${level.id}, đã khóa`
              }
              onClick={() => onSelect(level.id)}
            >
              <span className="level-option-number">
                {level.isUnlocked ? level.id : '🔒'}
              </span>
              <span className="level-option-name">{level.name}</span>
              <span
                className="level-option-stars"
                aria-label={`${level.stars} sao`}
              >
                {[1, 2, 3].map((star) => (
                  <span
                    className={star <= level.stars ? 'earned' : ''}
                    key={star}
                    aria-hidden="true"
                  >
                    ★
                  </span>
                ))}
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
