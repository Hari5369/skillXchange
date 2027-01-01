import { Link } from 'react-router-dom';

const VARIANTS = {
  primary: 'pill pill--solid',
  outline: 'pill pill--ghost',
  ghost: 'pill pill--ghost',
  cream: 'pill pill--cream',
};

export default function Button({
  children,
  variant = 'primary',
  loading = false,
  disabled = false,
  to,
  className = '',
  ...props
}) {
  const classes = `${VARIANTS[variant] || VARIANTS.primary} ${className}`;

  if (to) {
    return (
      <Link to={to} className={classes} {...props}>
        {children}
      </Link>
    );
  }

  return (
    <button
      disabled={disabled || loading}
      className={classes}
      style={{ opacity: disabled || loading ? 0.5 : undefined, cursor: disabled || loading ? 'not-allowed' : undefined }}
      {...props}
    >
      {loading ? 'Please wait...' : children}
    </button>
  );
}
