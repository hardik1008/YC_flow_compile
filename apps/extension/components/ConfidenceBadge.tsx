type ConfidenceBadgeProps = {
  confidence: number;
  explanation: string;
};

/**
 * §24.5 — percentage plus a short explanation. Deliberately monochrome: a
 * confidence number is information, not a verdict.
 */
export const ConfidenceBadge = ({
  confidence,
  explanation
}: ConfidenceBadgeProps) => {
  const percent = Math.round(confidence * 100);
  return (
    <div className="confidence">
      <div className="confidence-row">
        <span className="confidence-value">{percent}%</span>
        <span className="confidence-label">confidence</span>
      </div>
      <div
        className="confidence-track"
        role="img"
        aria-label={`${percent} percent confidence`}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <p className="muted-line">{explanation}</p>
    </div>
  );
};
