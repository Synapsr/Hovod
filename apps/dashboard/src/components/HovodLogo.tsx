/**
 * The Hovod mark: a forward-leaning H in a tile, coloured with the theme's
 * logo tokens (never the organization accent), plus the upright wordmark drawn
 * as paths in the surrounding text colour. Use `variant="mark"` below 80 px of
 * available width.
 */

const MARK_PATH = 'M7 6H14L12.1 14H19.1L21 6H28L23.2 26H16.2L18 18H11L9.2 26H2.2Z';

function Mark() {
  return (
    <>
      <rect width="32" height="32" rx="6" fill="var(--hv-logo-tile)" />
      <path d={MARK_PATH} transform="translate(1 0)" fill="var(--hv-logo-mark)" />
    </>
  );
}

export function HovodLogo({
  variant = 'lockup',
  className,
  title = 'Hovod',
}: {
  variant?: 'lockup' | 'mark';
  className?: string;
  /** Accessible name; pass an empty string when a visible label already names it. */
  title?: string;
}) {
  const a11y = title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true as const };

  if (variant === 'mark') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" className={className} {...a11y}>
        <Mark />
      </svg>
    );
  }

  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 130 32" className={className} {...a11y}>
      <Mark />
      <g fill="currentColor" fillRule="evenodd" transform="translate(41 5)">
        <path d="M0 1H5.4V9H13V1H18.4V22H13V13.6H5.4V22H0Z" />
        <path d="M28.7 5.3a8.6 8.6 0 1 0 0 17.2 8.6 8.6 0 1 0 0-17.2m0 4.3c4.8 0 4.8 8.6 0 8.6s-4.8-8.6 0-8.6" />
        <path d="M36.6 5.8H42L45.3 16.8 48.5 5.8H53.8L48 22H42.3Z" />
        <path
          transform="translate(33 0)"
          d="M28.7 5.3a8.6 8.6 0 1 0 0 17.2 8.6 8.6 0 1 0 0-17.2m0 4.3c4.8 0 4.8 8.6 0 8.6s-4.8-8.6 0-8.6"
        />
        <path d="M84 0H89V22H84V20.1C80 25 71.8 22.2 71.8 14S80 3 84 7.7ZM80.5 9.6c4.9 0 4.9 8.6 0 8.6s-4.9-8.6 0-8.6" />
      </g>
    </svg>
  );
}
