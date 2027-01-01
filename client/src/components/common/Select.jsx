export default function Select({ label, id, error, options = [], className = '', ...props }) {
  return (
    <div className="field">
      {label && <label htmlFor={id}>{label}</label>}
      <div className="inp">
        <select id={id} className={className} {...props}>
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <span className="chev">
          <svg width="11" height="7" viewBox="0 0 11 7" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M1 1.4 5.5 5.6 10 1.4" />
          </svg>
        </span>
      </div>
      {error && <p className="mono" style={{ color: 'var(--accent)', marginTop: 6 }}>{error}</p>}
    </div>
  );
}
