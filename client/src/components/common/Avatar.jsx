const SIZES = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-14 w-14 text-base',
  lg: 'h-24 w-24 text-2xl',
};

function initialsOf(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function Avatar({ src, name = '', size = 'md', className = '' }) {
  const sizeClass = SIZES[size] || SIZES.md;

  if (src) {
    return (
      <img
        src={src}
        alt={name ? `${name} profile photo` : 'Profile photo'}
        className={`${sizeClass} shrink-0 rounded-full object-cover ${className}`}
        style={{ border: '1px solid var(--line-2)' }}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={name ? `${name} default profile photo` : 'Default profile photo'}
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full font-display font-extrabold ${className}`}
      style={{ background: 'var(--plum)', color: 'var(--cream)' }}
    >
      {initialsOf(name)}
    </div>
  );
}
