import type { StoreCategory } from "@/lib/premade-filter";

const line = { strokeLinecap: "round", strokeLinejoin: "round", fill: "none" } as const;

function SoftwareArt() {
  return (
    <>
      <rect
        x="62"
        y="34"
        width="196"
        height="132"
        rx="12"
        fill="#fff"
        stroke="#a8c7fa"
        strokeWidth="2"
      />
      <path d="M62 58h196" stroke="#a8c7fa" strokeWidth="2" />
      <circle cx="78" cy="46" r="4" fill="#ea4335" />
      <circle cx="92" cy="46" r="4" fill="#fbbc04" />
      <circle cx="106" cy="46" r="4" fill="#34a853" />
      <rect x="76" y="72" width="40" height="80" rx="6" fill="#e8f0fe" />
      <path d="M130 82h62M130 98h96M130 114h74" stroke="#c3d3ea" strokeWidth="7" {...line} />
      <rect x="130" y="130" width="54" height="20" rx="10" fill="#1a73e8" />
      <circle cx="248" cy="148" r="30" fill="#0b57d0" />
      <path d="m240 138-10 10 10 10m16-20 10 10-10 10" stroke="#fff" strokeWidth="5" {...line} />
    </>
  );
}

function DataArt() {
  return (
    <>
      <rect
        x="62"
        y="30"
        width="196"
        height="140"
        rx="12"
        fill="#fff"
        stroke="#a8dab5"
        strokeWidth="2"
      />
      <path d="M84 62h172M84 92h172M84 122h172" stroke="#e6ece8" strokeWidth="2" />
      <path
        d="M100 150v-34M134 150V96M168 150v-44M202 150V78M236 150V60"
        stroke="#81c995"
        strokeWidth="18"
      />
      <path d="m100 98 34-22 34 12 34-32 34-10" stroke="#137333" strokeWidth="5" {...line} />
      {[
        [100, 98],
        [134, 76],
        [168, 88],
        [202, 56],
        [236, 46],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="6" fill="#fff" stroke="#137333" strokeWidth="4" />
      ))}
      <path d="M80 150h164" stroke="#5f6b7a" strokeWidth="3" {...line} />
    </>
  );
}

function PlanArt() {
  return (
    <>
      <rect
        x="56"
        y="32"
        width="208"
        height="136"
        rx="12"
        fill="#fff"
        stroke="#f3d37a"
        strokeWidth="2"
      />
      {[72, 136, 200].map((x) => (
        <g key={x}>
          <rect x={x} y="48" width="48" height="104" rx="7" fill="#f7f4ec" />
          <path d={`M${x + 9} 60h24`} stroke="#9a8a62" strokeWidth="5" {...line} />
        </g>
      ))}
      <rect x="78" y="72" width="36" height="28" rx="5" fill="#fbbc04" />
      <rect x="78" y="108" width="36" height="28" rx="5" fill="#fde293" />
      <rect x="142" y="72" width="36" height="28" rx="5" fill="#8ab4f8" />
      <rect x="206" y="72" width="36" height="28" rx="5" fill="#81c995" />
      <path d="m217 86 5 5 9-10" stroke="#fff" strokeWidth="4" {...line} />
    </>
  );
}

const ART = { software: SoftwareArt, data_science: DataArt, project_management: PlanArt };

/** A project's own picture, or a drawing of its category when none was uploaded. */
export function StoreThumb({
  domain,
  imageUrl,
}: {
  domain: StoreCategory;
  imageUrl: string | null;
}) {
  const Art = ART[domain] ?? SoftwareArt;
  return (
    <span className={`store-thumb is-${domain}`}>
      {imageUrl ? (
        <>
          {/* The same picture fills the space behind, so posters of any shape show in full. */}
          <img src={imageUrl} alt="" decoding="async" className="store-thumb__fill" />
          <img src={imageUrl} alt="" decoding="async" />
        </>
      ) : (
        <svg viewBox="0 0 320 200" aria-hidden="true" focusable="false">
          <Art />
        </svg>
      )}
    </span>
  );
}
