'use client';

const variantStyles = {
  default: 'bg-surface-tertiary text-text-primary hover:bg-surface-tertiary/80',
  active: 'bg-accent-blue text-white',
  danger: 'bg-accent-red text-white',
} as const;

interface IconButtonProps {
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  variant?: keyof typeof variantStyles;
  badge?: number;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}

export function IconButton({
  icon: Icon,
  label,
  variant = 'default',
  badge,
  onClick,
  disabled = false,
  className = '',
}: IconButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`relative min-w-11 min-h-11 flex items-center justify-center rounded-lg transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed ${variantStyles[variant]} ${className}`}
    >
      <Icon size={20} />
      {badge != null && badge > 0 && (
        <span className="absolute -top-1 -right-1 bg-accent-red text-white text-xs min-w-5 h-5 rounded-full flex items-center justify-center px-1">
          {badge}
        </span>
      )}
    </button>
  );
}
