const paths: Record<string, string> = {
  play: 'M7.5 5.2v13.6a.6.6 0 0 0 .9.5l11-6.8a.6.6 0 0 0 0-1L8.4 4.7a.6.6 0 0 0-.9.5z',
  pause: 'M8 5v14 M16 5v14',
  reset: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3 M4.5 4.5v4h4',
  lap: 'M6 21V4 M6 4.5h10.5l-2.2 4 2.2 4H6',
  skip: 'M6 5.5l9 6.5-9 6.5z M18 5v14',
  fullscreen: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',
  exitFullscreen: 'M9 4v5H4 M15 4v5h5 M9 20v-5H4 M15 20v-5h5',
  mini: 'M3.5 6.5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z M12.5 12h5v4.5h-5z',
  expand: 'M14 4h6v6 M10 20H4v-6 M20 4l-6.5 6.5 M4 20l6.5-6.5',
  pin: 'M12 16.5V21 M9 3.5h6l-.8 5.5 3.3 3.2v1.8H6.5v-1.8L9.8 9z',
  settings: 'M4 6.5h8 M16 6.5h4 M4 12h3 M11 12h9 M4 17.5h10 M18 17.5h2 M14 4.5v4 M9 10v4 M16 15.5v4',
  stats: 'M5 20v-8 M12 20V5 M19 20v-5',
  close: 'M6.5 6.5l11 11 M17.5 6.5l-11 11',
  focus: 'M12 5C6.5 5 3 12 3 12s3.5 7 9 7 9-7 9-7-3.5-7-9-7z M12 9.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6z',
  moon: 'M19.5 14.2A7.8 7.8 0 1 1 9.8 4.5a6.2 6.2 0 0 0 9.7 9.7z',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  keyboard: 'M3.5 7.5a1.5 1.5 0 0 1 1.5-1.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z M7 10h.01 M10.5 10h.01 M14 10h.01 M17 10h.01 M8 14h8',
  trash: 'M4.5 7h15 M10 11v6 M14 11v6 M6.5 7l.8 12.2a1 1 0 0 0 1 .8h7.4a1 1 0 0 0 1-.8L17.5 7 M9.5 7V4.5h5V7',
  volume: 'M4 9.5v5h3.5L12 18V6L7.5 9.5z M15.5 9a4 4 0 0 1 0 6',
  check: 'M5 12.5l4.2 4.2L19 7',
  notes: 'M6 4.5h12v15H6z M9 9h6 M9 12.5h6 M9 16h3.5',
  chevronDown: 'M6.5 9.5l5.5 5.5 5.5-5.5',
};

export type IconName = keyof typeof paths;

export function Icon({ name, title }: { name: IconName; title?: string }) {
  const filled = name === 'play';
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={filled ? 0 : 1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title && <title>{title}</title>}
      <path d={paths[name]} />
    </svg>
  );
}
