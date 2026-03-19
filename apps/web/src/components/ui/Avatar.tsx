'use client';

const AVATAR_COLORS = [
  '#ef4444', '#f97316', '#eab308', '#22c55e',
  '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899',
] as const;

function getAvatarColor(name: string): string {
  const hash = [...name].reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

const sizeStyles = {
  sm: 'w-8 h-8 text-sm',
  md: 'w-10 h-10 text-base',
  lg: 'w-16 h-16 text-xl',
} as const;

interface AvatarProps {
  displayName: string;
  size?: keyof typeof sizeStyles;
  className?: string;
}

export function Avatar({ displayName, size = 'md', className = '' }: AvatarProps) {
  const initial = displayName.charAt(0).toUpperCase();
  const color = getAvatarColor(displayName);

  return (
    <div
      className={`rounded-full flex items-center justify-center font-semibold text-white ${sizeStyles[size]} ${className}`}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {initial}
    </div>
  );
}
