export default function SkillTag({ tag, onRemove }) {
  return (
    <span className="chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <span>{tag}</span>
      {onRemove && (
        <button type="button" onClick={() => onRemove(tag)} aria-label={`Remove ${tag}`}>
          ×
        </button>
      )}
    </span>
  );
}
