const VARIANTS = {
  accent: 'tag tag--ink',
  muted: 'tag',
  charcoal: 'tag tag--ink',
};

export default function Badge({ children, variant = 'charcoal' }) {
  return <span className={VARIANTS[variant] || VARIANTS.charcoal}>{children}</span>;
}
