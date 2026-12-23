import { useId, type CSSProperties } from 'react'

const stations = [
  [230, 550, 'Your desk', 230, 505, 'above'],
  [344, 632, 'Author', 344, 649, 'below'],
  [471, 641, 'Writer', 471, 658, 'below'],
  [581, 568, 'Method', 598, 573, 'start'],
  [471, 486, 'Stage', 490, 463, 'start'],
  [353, 414, 'Genre', 330, 417, 'end'],
  [453, 322, 'Needs', 472, 290, 'start'],
  [590, 377, 'Found us', 600, 407, 'start'],
  [672, 240, 'Chapter one', 650, 244, 'end'],
] as const
// Project the labels and the compact camera onto the same SVG coordinates.
const left = (x: number) => ((x - 44) / 1310) * 100 + '%'
const top = (y: number) => ((y - 13) / 818) * 100 + '%'
const legs = [
  'M230 550 Q282 621 344 632',
  'M344 632 Q414 661 471 641',
  'M471 641 Q561 618 581 568',
  'M581 568 Q550 507 471 486',
  'M471 486 Q389 460 353 414',
  'M353 414 Q370 353 453 322',
  'M453 322 Q519 318 590 377',
  'M590 377 Q662 352 672 240',
]
const coast =
  'M154 529 C124 458 147 393 182 355 C216 318 271 310 300 279 C330 246 333 202 369 174 C440 118 539 117 608 131 C681 145 748 177 769 257 C788 313 746 359 756 420 C777 527 735 580 680 627 C632 665 570 684 501 712 C437 738 347 736 301 715 C262 697 254 652 223 632 C179 606 168 583 154 529 Z'
const islands = [
  'M819 191 C830 174 863 177 871 188 C875 204 840 207 819 191 Z',
  'M681 752 C691 733 744 728 760 743 C774 761 717 772 681 752 Z',
]
const ripples = [
  [96, 315],
  [118, 335],
  [95, 595],
  [115, 617],
  [430, 779],
  [863, 650],
  [963, 775],
  [1254, 773],
  [1123, 71],
  [896, 115],
] as const
export default function AtlasMap({
  step,
  values = [],
}: {
  step: number
  values?: string[]
}) {
  const id = useId().replace(/:/g, '')
  const [x, y, current] = stations[step]
  return (
    <div className="atlas-drawing">
      <svg
        className="atlas-map"
        style={{ '--pin-x': left(x), '--pin-y': top(y - 16) } as CSSProperties}
        viewBox="44 13 1310 818"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <pattern
            id={id + 'grid'}
            x="44"
            y="13"
            width="109.3"
            height="109.2"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M0 109V0H109"
              fill="none"
              stroke="#e8cca2"
              strokeWidth="1"
              opacity=".65"
            />
          </pattern>
          <g id={id + 'tree'} stroke="#cb8b4b" strokeWidth="1" fill="none">
            <path d="M0 0l-5.8 12h11.6ZM0 12v5" />
          </g>
        </defs>
        <rect
          x="44"
          y="13"
          width="1310"
          height="818"
          fill={'url(#' + id + 'grid)'}
        />
        <g className="atlas-frame" fill="none" stroke="#bd782e">
          <rect
            x="62"
            y="31"
            width="1274"
            height="783"
            rx="6"
            strokeWidth="1.15"
          />
          <rect
            x="74"
            y="43"
            width="1250"
            height="759"
            rx="4"
            stroke="#e5bd88"
          />
          {Array.from({ length: 24 }, (_, i) => (
            <path
              key={i}
              d={'M' + (74 + i * 54.6) + ' 34v6 M' + (74 + i * 54.6) + ' 805v6'}
            />
          ))}
          {Array.from({ length: 14 }, (_, i) => (
            <path
              key={i}
              d={
                'M65 ' + (49 + i * 54.6) + 'h6 M1327 ' + (40 + i * 54.6) + 'h6'
              }
            />
          ))}
        </g>
        <g strokeLinejoin="round" fill="#fff8ed">
          <path d={coast} stroke="#efe2c8" strokeWidth="43" />
          <path d={coast} stroke="#ecddbf" strokeWidth="26" />
          <path d={coast} stroke="#e7d4b4" strokeWidth="10" />
          <path d={coast} stroke="#b96e21" strokeWidth="1.4" />
          {islands.map((d) => (
            <g key={d}>
              <path d={d} stroke="#eadcc0" strokeWidth="12" />
              <path d={d} stroke="#bf782d" strokeWidth="1.25" />
            </g>
          ))}
          <ellipse
            cx="413"
            cy="556"
            rx="23.5"
            ry="12.5"
            fill="#faecd1"
            stroke="#c57828"
          />
        </g>
        <g
          stroke="#c57b28"
          strokeWidth="1.25"
          fill="none"
          strokeLinecap="round"
        >
          <path d="M504 209l14-22 12 19m-13-2 4-7 M529 218l14-22 13 22m-13-9 3-5 M555 207l13-22 13 22m-13-4 4-7 M580 220l14-21 13 21m-14-4 4-7" />
          <path
            d="M246 470q11-15 22 0m3 9q11-15 22 0m4-11q11-15 22 0"
            opacity=".72"
          />
          {ripples.map(([a, b]) => (
            <path
              key={a}
              d={'M' + a + ' ' + b + 'q4-3 9 0t9 0'}
              strokeWidth="1"
              opacity=".8"
            />
          ))}
          {[
            [645, 474],
            [666, 487],
            [686, 471],
            [659, 507],
            [683, 518],
          ].map(([a, b]) => (
            <use key={a} href={'#' + id + 'tree'} x={a} y={b} />
          ))}
        </g>
        <g
          className="atlas-frame"
          transform="translate(171 732)"
          stroke="#be772c"
        >
          <circle r="38.5" fill="#faecd1" />
          <circle r="28" fill="none" strokeDasharray="2 4" />
          <text
            y="-44"
            textAnchor="middle"
            fill="#81532c"
            stroke="none"
            fontFamily="Georgia,serif"
            fontSize="14"
          >
            N
          </text>
          {[0, 90, 180, 270].map((r) => (
            <g key={r} transform={'rotate(' + r + ')'}>
              <path d="M0-36 7-6 0 0Z" fill="#8c592c" />
              <path d="M0-36 -7-6 0 0Z" fill="#fff9ed" />
            </g>
          ))}
        </g>
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {legs.map((d, i) => (
            <g key={d}>
              <path
                d={d}
                stroke="#bb792e"
                strokeWidth="1.8"
                strokeDasharray=".15 8"
              />
              <path
                className="atlas-ink-line"
                d={d}
                stroke="#915a27"
                strokeWidth="3"
                pathLength="1"
                strokeDasharray="1"
                strokeDashoffset={i < step ? 0 : 1}
              />
            </g>
          ))}
        </g>
        <image
          className="atlas-desk"
          href="/art/writing-desk.webp"
          x="196"
          y="516"
          width="68"
          height="68"
        />
        {stations.map(([cx, cy, label], i) => (
          <g key={label}>
            {i === 8 ? (
              <path
                className="atlas-cross"
                d={'M' + (cx - 8) + ' ' + (cy - 8) + 'l16 16m0-16-16 16'}
                fill="none"
                stroke={i === step ? '#8c5828' : '#ba782d'}
                strokeWidth="3.3"
                strokeLinecap="round"
              />
            ) : (
              (i > 0 || step === 0) && (
                <circle
                  className="atlas-dot"
                  cx={cx}
                  cy={cy}
                  r={i === step ? 8 : 6.5}
                  fill={i < step ? '#9a622d' : '#fff8ed'}
                  stroke={i <= step ? '#8c5828' : '#c27827'}
                  strokeWidth="1.5"
                />
              )
            )}
          </g>
        ))}
        <g
          className="atlas-marker"
          style={{ transform: 'translate(' + x + 'px,' + y + 'px)' }}
        >
          <circle
            className="atlas-pulse"
            r="9"
            vectorEffect="non-scaling-stroke"
            fill="none"
            stroke="#956332"
            opacity=".55"
            strokeWidth="2"
          />
          <path
            d="M0 0C-3-7-11-15-11-23a11 11 0 1 1 22 0C11-15 3-6 0 0Z"
            fill="#8d5a2a"
            stroke="#fff3d9"
            strokeWidth=".85"
          />
          <circle cy="-23" r="4" fill="#fffaed" />
        </g>
      </svg>
      <ol className="atlas-stops" aria-label="Your route so far">
        {stations.map(([, , label, tx, ty, anchor], i) => (
          <li
            key={label}
            className={'atlas-station station-' + anchor}
            aria-current={i === step ? 'step' : undefined}
            style={{ left: left(tx), top: top(ty) }}
          >
            <span>{label}</span>
            {values[i] && <i key={values[i]}>{values[i]}</i>}
          </li>
        ))}
      </ol>
      <p className="atlas-here" aria-hidden="true">
        <span>{current}</span>
        {values[step] && <i key={values[step]}>{values[step]}</i>}
      </p>
    </div>
  )
}
