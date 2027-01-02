import "./homepage-features.css";

import { Github } from "lucide-react";

import owl from "@/assets/mentor-mark.webp";

/*
 * Six pictures in the home page's own style: white rounded shapes, the four
 * brand dots and dashed connectors. The dashed route enters and leaves every
 * scene at the same height, so the pictures read as one journey.
 */

const NAVY = "#172033";
const BLUE = "#4285f4";
const RED = "#ea4335";
const YELLOW = "#fbbc04";
const GREEN = "#34a853";
const PURPLE = "#7f5fe0";
const LINE = "#b9c6d8";

function Bars({ d, color = LINE, width = 6 }: { d: string; color?: string; width?: number }) {
  return <path d={d} stroke={color} strokeWidth={width} strokeLinecap="round" />;
}

function UnderstandScene() {
  return (
    <>
      <g className="scene-back">
        <rect x="96" y="28" width="132" height="164" rx="14" fill="#fff" />
        <Bars d="M116 54h44" color={BLUE} width={9} />
        <Bars d="M116 80h88M116 100h70M116 120h88M116 140h52M116 160h76" />
      </g>
      <g className="scene-front">
        <path d="m252 152 34 34" stroke={NAVY} strokeWidth="18" strokeLinecap="round" />
        <circle cx="218" cy="116" r="50" fill="#fff" stroke={NAVY} strokeWidth="11" />
        {/* What the lens finds: the idea inside the page */}
        <path d="M218 88a23 23 0 0 0-12 42.600v6.400h24v-6.400A23 23 0 0 0 218 88Z" fill={YELLOW} />
        <Bars d="M209 146h18" color={NAVY} width={6} />
      </g>
      <circle cx="70" cy="70" r="11" fill={RED} />
      <circle cx="296" cy="56" r="9" fill={GREEN} />
    </>
  );
}

function BuildScene() {
  return (
    <>
      <g className="scene-back">
        <rect x="70" y="26" width="196" height="142" rx="14" fill={NAVY} />
        <circle cx="90" cy="46" r="5" fill={RED} />
        <circle cx="106" cy="46" r="5" fill={YELLOW} />
        <circle cx="122" cy="46" r="5" fill={GREEN} />
        <Bars d="M92 74h34" color="#9cc3ff" width={7} />
        <Bars d="M140 74h62" color="#e8eefb" width={7} />
        <Bars d="M108 96h48" color="#8fdba8" width={7} />
        <Bars d="M170 96h58" color="#e8eefb" width={7} />
        <Bars d="M108 118h26" color="#fdd663" width={7} />
        <Bars d="M92 140h50" color="#9cc3ff" width={7} />
      </g>
      <g className="scene-front">
        <rect x="172" y="126" width="126" height="54" rx="14" fill="#1769df" />
        <text x="228" y="160" textAnchor="middle" className="scene-label" fill="#fff">
          Build
        </text>
        <path
          d="m268 146 10 46 11-15 18-1Z"
          fill="#fff"
          stroke={NAVY}
          strokeWidth="6"
          strokeLinejoin="round"
        />
      </g>
      <circle cx="300" cy="62" r="11" fill={BLUE} />
      <circle cx="44" cy="112" r="8" fill={YELLOW} />
    </>
  );
}

function DocumentScene() {
  return (
    <>
      <g className="scene-back">
        <rect
          x="92"
          y="40"
          width="112"
          height="148"
          rx="12"
          fill="#fff"
          transform="rotate(-12 148 114)"
        />
        <rect
          x="156"
          y="40"
          width="112"
          height="148"
          rx="12"
          fill="#fff"
          transform="rotate(12 212 114)"
        />
      </g>
      <g className="scene-front">
        <rect x="120" y="24" width="120" height="164" rx="12" fill="#fff" />
        <rect x="120.500" y="24.500" width="119" height="163" rx="11.500" stroke="#e3d9b8" />
        <Bars d="M138 50h58" color={NAVY} width={9} />
        <Bars d="M138 74h84M138 92h84M138 110h52" />
        <path d="M140 164v-22M158 164v-34M176 164v-14" stroke={BLUE} strokeWidth="11" />
        <Bars d="M198 138h24M198 156h24" />
      </g>
      <g className="scene-front">
        <path d="m300 62 20 14-52 74-24 13 4-27Z" fill={RED} />
        <path d="m248 136-4 27 24-13Z" fill={NAVY} />
      </g>
      <circle cx="54" cy="76" r="10" fill={GREEN} />
    </>
  );
}

function PresentScene() {
  return (
    <>
      <g className="scene-back">
        <path
          d="m148 158-26 42M212 158l26 42"
          stroke={NAVY}
          strokeWidth="9"
          strokeLinecap="round"
        />
        <rect x="74" y="34" width="212" height="132" rx="10" fill="#fff" />
        <rect x="62" y="22" width="236" height="18" rx="9" fill={NAVY} />
      </g>
      <g className="scene-front">
        <path d="M108 146v-30" stroke={BLUE} strokeWidth="20" />
        <path d="M140 146V94" stroke={GREEN} strokeWidth="20" />
        <path d="M172 146v-40" stroke={YELLOW} strokeWidth="20" />
        <path d="M204 146V68" stroke={RED} strokeWidth="20" />
        <Bars d="M234 74h30M234 94h30M234 114h18" />
      </g>
      <circle cx="322" cy="96" r="11" fill={YELLOW} />
      <circle cx="40" cy="116" r="9" fill={BLUE} />
    </>
  );
}

function ShareScene() {
  return (
    <>
      <g className="scene-back">
        <rect
          x="108"
          y="26"
          width="66"
          height="92"
          rx="9"
          fill="#fff"
          transform="rotate(-8 141 72)"
        />
        <Bars d="m118 54 34-5M121 72l34-5" color={GREEN} />
        <rect x="160" y="20" width="66" height="96" rx="9" fill="#fff" />
        <Bars d="M174 44h38M174 60h38" color={BLUE} />
      </g>
      <g>
        <path
          d="M76 82a12 12 0 0 1 12-12h42l16 16h100a12 12 0 0 1 12 12v78a12 12 0 0 1-12 12H88a12 12 0 0 1-12-12Z"
          fill={YELLOW}
        />
        <rect x="76" y="104" width="182" height="84" rx="12" fill="#fdd663" />
      </g>
      <g className="scene-front">
        <circle cx="262" cy="142" r="42" fill={NAVY} />
        <Github x={238} y={118} width={48} height={48} color="#fff" strokeWidth={1.75} />
      </g>
      <circle cx="292" cy="56" r="10" fill={RED} />
      <circle cx="46" cy="96" r="8" fill={PURPLE} />
    </>
  );
}

function VivaScene() {
  return (
    <>
      <g className="scene-back">
        <circle cx="124" cy="112" r="76" fill="#fff" />
        <image href={owl} x="30" y="13" width="188" height="188" />
      </g>
      <g className="scene-front">
        <path
          d="M226 26h72a14 14 0 0 1 14 14v36a14 14 0 0 1-14 14h-66l-20 17V40a14 14 0 0 1 14-14Z"
          fill={BLUE}
        />
        <Bars d="M234 50h56M234 68h36" color="#fff" width={7} />
      </g>
      <g className="scene-front">
        <path
          d="M226 122h70a14 14 0 0 1 14 14v52l-20-14h-64a14 14 0 0 1-14-14v-24a14 14 0 0 1 14-14Z"
          fill="#fff"
        />
        <path
          d="m244 149 12 12 24-25"
          stroke={GREEN}
          strokeWidth="10"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <circle cx="36" cy="48" r="10" fill={YELLOW} />
    </>
  );
}

const SCENES = {
  understand: UnderstandScene,
  build: BuildScene,
  document: DocumentScene,
  present: PresentScene,
  share: ShareScene,
  viva: VivaScene,
};

type SceneId = keyof typeof SCENES;

/** One picture on its coloured ground; also used by the pricing page. */
export function FeatureArt({ id }: { id: SceneId }) {
  const Scene = SCENES[id];
  return (
    <svg
      className={`feature-art feature-art--${id}`}
      viewBox="-110 -10 580 240"
      fill="none"
      aria-hidden="true"
    >
      <path className="feature__route" d="M-110 176c97-34 193 26 290 0s193-26 290 0" />
      <Scene />
    </svg>
  );
}

const FEATURES: { id: SceneId; title: string; text: string }[] = [
  {
    id: "understand",
    title: "Understand the project",
    text: "Get the problem statement, tech stack and methodology in plain words.",
  },
  {
    id: "build",
    title: "Build the code",
    text: "Click Build to get the files for each step, with the code explained.",
  },
  {
    id: "document",
    title: "Write the documents",
    text: "Get reports and papers drafted, then export to Word, PDF or LaTeX.",
  },
  {
    id: "present",
    title: "Plan the presentation",
    text: "Get a slide-by-slide outline drawn from the work in your project.",
  },
  {
    id: "share",
    title: "Put it on GitHub",
    text: "Download organised folders with a README, ready for your repository.",
  },
  {
    id: "viva",
    title: "Prepare for the viva",
    text: "Practise questions on your own project and get every answer scored.",
  },
];

export function HomepageFeatures() {
  return (
    <section
      id="features"
      className="landing-section homepage-features relative isolate overflow-hidden px-5 py-14 text-[#111111] sm:px-8"
      aria-labelledby="features-heading"
    >
      <div className="landing-section__content mx-auto max-w-[90rem]">
        <div className="landing-scroll-reveal">
          <h2
            id="features-heading"
            className="text-balance font-display text-2xl font-semibold leading-tight tracking-[-.05em] sm:text-[2rem]"
          >
            One place to build, write up and defend your project
          </h2>
          <p className="mt-2 text-sm leading-6 text-[#52525b] sm:text-base">
            Code, reports, slides, GitHub and viva practice, all for the same project.
          </p>
        </div>
        <ol className="homepage-features__grid">
          {FEATURES.map(({ id, title, text }) => (
            <li key={id} className="feature landing-scroll-reveal">
              <FeatureArt id={id} />
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
