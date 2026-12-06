// Hakku logo: an H whose middle stroke is a yellow tick ("your rights, checked").
export default function HakkuLogo({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="16" fill="#1F4FD8" />
      <rect x="14" y="14" width="8" height="36" rx="4" fill="#FFFFFF" />
      <rect x="42" y="14" width="8" height="36" rx="4" fill="#FFFFFF" />
      <path d="M25.5 33L30 37.5L38.5 28.5" fill="none" stroke="#FFD84A" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
