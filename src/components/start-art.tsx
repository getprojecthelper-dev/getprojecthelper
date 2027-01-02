/** Small pictures of what each way to start looks like. Decorative: the card text says it all. */

const frame = { viewBox: "0 0 240 132", "aria-hidden": true, focusable: false } as const;

/** Writing an idea down. */
export function IdeaArt() {
  return (
    <svg {...frame}>
      <rect x="42" y="26" width="118" height="84" rx="10" fill="#fff" stroke="#a8c7fa" />
      <path d="M58 48h62M58 64h80" stroke="#9db4d6" strokeWidth="6" strokeLinecap="round" />
      <path d="M58 80h36" stroke="#1a73e8" strokeWidth="6" strokeLinecap="round" />
      <g className="start-art__move">
        <path d="m102 86 5-15 37-37 10 10-37 37z" fill="#1a73e8" />
        <path d="m102 86 5-15 10 10z" fill="#fbd9b0" />
        <path d="m137 41 7-7 10 10-7 7z" fill="#0b57d0" />
      </g>
      <circle cx="184" cy="48" r="21" fill="#fbbc04" />
      <path d="M176 66h16v9a5 5 0 0 1-5 5h-6a5 5 0 0 1-5-5z" fill="#5f6b7a" />
      <path
        d="m177 47 7 7 7-7M184 54v12"
        stroke="#fff"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M184 12v7M215 48h7M207 25l5-5M161 25l-5-5"
        stroke="#f29900"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Choosing one of several suggested projects. */
export function SuggestArt() {
  return (
    <svg {...frame}>
      <g transform="rotate(-9 72 76)">
        <rect x="38" y="34" width="66" height="78" rx="9" fill="#fff" stroke="#a8dab5" />
        <rect x="47" y="43" width="48" height="30" rx="5" fill="#d2e3fc" />
        <path d="M50 85h40M50 97h26" stroke="#b6c3cf" strokeWidth="5" strokeLinecap="round" />
      </g>
      <g transform="rotate(9 168 76)">
        <rect x="136" y="34" width="66" height="78" rx="9" fill="#fff" stroke="#a8dab5" />
        <rect x="145" y="43" width="48" height="30" rx="5" fill="#feefc3" />
        <path d="M148 85h40M148 97h26" stroke="#b6c3cf" strokeWidth="5" strokeLinecap="round" />
      </g>
      <g className="start-art__move">
        <rect
          x="82"
          y="18"
          width="76"
          height="92"
          rx="10"
          fill="#fff"
          stroke="#1e8e3e"
          strokeWidth="2.5"
        />
        <rect x="92" y="28" width="56" height="38" rx="6" fill="#ceead6" />
        <path
          d="M102 58V48M114 58V38M126 58V44M138 58V34"
          stroke="#1e8e3e"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path d="M95 79h50M95 92h32" stroke="#9aa8b5" strokeWidth="5" strokeLinecap="round" />
        <circle cx="156" cy="21" r="13" fill="#1e8e3e" />
        <path
          d="m150 21 4 4 8-8"
          stroke="#fff"
          strokeWidth="3.5"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

/** Turning the skills in a job advert into a project. */
export function JobArt() {
  return (
    <svg {...frame}>
      <rect x="30" y="18" width="84" height="98" rx="10" fill="#fff" stroke="#f3d37a" />
      <path
        d="M58 38v-4a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v4"
        stroke="#7a4f00"
        strokeWidth="3.5"
        fill="none"
      />
      <rect x="49" y="37" width="34" height="23" rx="4" fill="#b06000" />
      <path d="M49 47h34" stroke="#fff" strokeWidth="2.5" />
      <path d="M44 74h56M44 102h34" stroke="#c3cad3" strokeWidth="5" strokeLinecap="round" />
      <path d="M44 88h42" stroke="#fbbc04" strokeWidth="9" strokeLinecap="round" />
      <path
        d="M122 68h20m-7-7 7 7-7 7"
        stroke="#7a4f00"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g className="start-art__move">
        <rect
          x="150"
          y="30"
          width="62"
          height="74"
          rx="10"
          fill="#fff"
          stroke="#1a73e8"
          strokeWidth="2.5"
        />
        {[46, 66, 86].map((y) => (
          <g key={y}>
            <circle cx="165" cy={y} r="6.5" fill="#1a73e8" />
            <path
              d={`m162 ${y} 2 2 4-4`}
              stroke="#fff"
              strokeWidth="2"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d={`M179 ${y}h22`} stroke="#a8c7fa" strokeWidth="5" strokeLinecap="round" />
          </g>
        ))}
      </g>
    </svg>
  );
}

/** A finished project in a box, with a padlock while the store is closed. */
export function ReadyArt({ locked }: { locked: boolean }) {
  return (
    <svg viewBox="0 0 88 64" aria-hidden="true" focusable="false">
      <rect
        x="24"
        y="5"
        width="36"
        height="30"
        rx="4"
        fill="#fff"
        stroke="#a8c7fa"
        strokeWidth="1.5"
      />
      <path d="M31 14h22M31 21h14" stroke="#9db4d6" strokeWidth="3" strokeLinecap="round" />
      <path d="M12 27h60l-5 29a3 3 0 0 1-3 3H20a3 3 0 0 1-3-3z" fill="#8ab4f8" />
      <path d="M8 24h68v9H8z" fill="#669df6" />
      <circle
        cx="68"
        cy="48"
        r="13"
        fill={locked ? "#5f6b7a" : "#1e8e3e"}
        stroke="#fff"
        strokeWidth="2.5"
      />
      {locked ? (
        <>
          <rect x="62.5" y="46.5" width="11" height="8" rx="1.5" fill="#fff" />
          <path
            d="M64.800 46v-2a3.200 3.200 0 0 1 6.400 0v2"
            stroke="#fff"
            strokeWidth="2"
            fill="none"
          />
        </>
      ) : (
        <path
          d="m62 48 4 4 8-8"
          stroke="#fff"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
