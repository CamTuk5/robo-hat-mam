interface WinModalProps {
  isOpen: boolean
  levelId: number
  levelName: string
  stars: 0 | 1 | 2 | 3
  commandsUsed: number
  optimalSteps: number
  isLastLevel: boolean
  onReplay: () => void
  onNextLevel: () => void
  onChooseLevels: () => void
}

export function WinModal({
  isOpen,
  levelId,
  levelName,
  stars,
  commandsUsed,
  optimalSteps,
  isLastLevel,
  onReplay,
  onNextLevel,
  onChooseLevels,
}: WinModalProps) {
  if (!isOpen) {
    return null
  }

  return (
    <div className="modal-backdrop win-backdrop">
      <section
        className="modal-panel win-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="win-modal-title"
      >
        <div className="win-sparkle" aria-hidden="true">
          ✦
        </div>
        <p className="modal-eyebrow">
          {isLastLevel ? 'CHIẾN THẮNG RỰC RỠ' : `HOÀN THÀNH MÀN ${levelId}`}
        </p>
        <h2 id="win-modal-title">{isLastLevel ? 'Tuyệt vời!' : levelName}</h2>
        <p className="win-caption">
          {isLastLevel
            ? 'Bạn đã hoàn thành toàn bộ trò chơi!'
            : 'Robo Hạt Mầm đã tới đích!'}
        </p>
        <div className="win-stars" aria-label={`${stars} sao`}>
          {[1, 2, 3].map((star) => (
            <span
              className={star <= stars ? 'earned' : 'unearned'}
              key={star}
              aria-hidden="true"
            >
              ★
            </span>
          ))}
        </div>
        <div className="score-comparison">
          <span>Số thẻ đã dùng</span>
          <strong>
            {commandsUsed} <span>/</span> {optimalSteps}
          </strong>
          <span>Tối ưu</span>
        </div>
        <div className="win-actions">
          <button
            className="modal-action modal-secondary"
            type="button"
            onClick={onReplay}
          >
            Chơi lại
          </button>
          {isLastLevel ? (
            <button
              className="modal-action modal-primary"
              type="button"
              onClick={onChooseLevels}
            >
              Chọn màn
            </button>
          ) : (
            <button
              className="modal-action modal-primary"
              type="button"
              onClick={onNextLevel}
            >
              Màn tiếp theo <span aria-hidden="true">→</span>
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
