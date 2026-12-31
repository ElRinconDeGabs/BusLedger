const PATHS = {
  plus: "M10 4v12M4 10h12",
  menu: "M3 5h14M3 10h14M3 15h14",
  down: "M5 8l5 5 5-5",
  right: "M8 5l5 5-5 5",
  back: "M12 5l-5 5 5 5",
  search: "M9 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM13.5 13.5L17 17",
  clip: "M15 9l-5.5 5.5a3.2 3.2 0 0 1-4.5-4.5L11 4a2.2 2.2 0 0 1 3 3l-6 6a1 1 0 0 1-1.5-1.5L12 6",
  camera: "M3 7h3l1.500-2h5L14 7h3v9H3zM10 13.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  dots: "M4 10h.01M10 10h.01M16 10h.01",
  money: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM12 8c-.5-1-3.500-1.200-3.500.4S11.500 9.800 11.500 11.600 8.500 13 8 12M10 6v8",
  doc: "M5 3h7l3 3v11H5zM8 9a2 2 0 1 1 2.500 2v1M10 14.5h.01",
  alert: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM10 7v4M10 13.5h.01",
  clock: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM10 6v4l2.500 2",
  check: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM7 10l2 2 4-4",
  bus: "M5 3h10v11H5zM5 9h10M7 14v3M13 14v3M7.500 11.500h.01M12.500 11.500h.01",
  fuel: "M4 17V4h7v13M3 17h9M4 9h7M11 7h2l2 2v5a1.200 1.200 0 0 0 2.400 0V7l-2-2",
  wrench: "M12.500 3a4 4 0 0 0-3.800 5.200L3 14l3 3 5.800-5.700A4 4 0 0 0 17 7.500L14.500 10 11 9l-1-3.500z",
  user: "M10 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 17c0-3.500 2.700-5 6-5s6 1.500 6 5",
  school: "M3 17V8l7-5 7 5v9zM8 17v-4h4v4M10 7.500h.01",
  building: "M4 17V3h8v14M12 8h4v9M2 17h16M7 6h2M7 9h2M7 12h2",
  route: "M5 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM15 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 14h5a3 3 0 0 0 0-6H8",
  tag: "M3 3h7l7 7-7 7-7-7zM7 7h.01",
  calendar: "M3 5h14v12H3zM3 9h14M7 3v4M13 3v4",
  info: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM10 9.500V14M10 6.500h.01",
  lock: "M5 9h10v8H5zM7 9V6.500a3 3 0 0 1 6 0V9",
  download: "M10 3v9M6.500 8.500L10 12l3.500-3.500M4 16h12",
  upload: "M10 13V4M6.500 7.500L10 4l3.500 3.500M4 16h12",
  pencil: "M13 4l3 3-9 9H4v-3z",
  eye: "M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5zM10 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
  eyeOff: "M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5zM3 3l14 14",
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, className = "h-[18px] w-[18px]" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth={name === "dots" ? 2.6 : 1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
