import { memo, useId } from 'react'
import { Feather, Crown, ScrollText } from 'lucide-react'
import catalog from './plans.json'
import type { Plan } from './types'

// Deterministic woodcut scenery, drawn locally at the size of the binding.
export const Landscape = memo(function Landscape({ scene }: { scene: string }) {
  const id = useId()
  const keep = scene === 'towers' || scene === 'night'
  const dragon = scene === 'dragon'
  return (
    <svg
      className="ed-landscape"
      aria-hidden="true"
      viewBox="0 0 400 300"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    >
      <defs>
        <pattern
          id={id + '-shade'}
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(32)"
        >
          <path d="M0 0V5" strokeWidth="1.65" />
        </pattern>
        <g
          id={id + '-tree'}
          fill="var(--cloth)"
          strokeWidth="1.3"
          strokeLinejoin="round"
        >
          <path d="M0 0 -2-28 -15-24 -7-33 -14-32 -5-43 -11-41 -4-54 -8-51 0-78 7-53 4-55 11-41 5-43 14-32 7-33 16-23 2-28 1 0Z" />
          <path d="M0-65V-21M0-50L-5-43M0-38L-10-29M0-36L8-30" />
        </g>
        <g id={id + '-tower'} fill="var(--cloth)">
          <path d="M-10 0V-49H10V0M-12-49L0-84 12-49ZM0-84V-95L15-91 0-88Z" />
          <path d="M-9-46H10M-8-41H9M-3-34V-25M3-34V-25M-8-15H10M0-75L6-49" />
        </g>
      </defs>
      {Array.from({ length: 31 }, (_, i) => (
        <circle
          key={i}
          cx={17 + ((i * 79) % 368)}
          cy={7 + ((i * 37) % 112)}
          r={i % 4 === 0 ? 1.9 : 0.7}
          fill="currentColor"
          stroke="none"
        />
      ))}
      <g
        transform={
          dragon
            ? 'translate(235 95)'
            : keep
              ? 'translate(167 104)'
              : 'translate(203 113)'
        }
      >
        {Array.from({ length: 48 }, (_, i) => (
          <path
            key={i}
            d={'M0-63V-' + (i % 4 === 0 ? 92 : i % 2 === 0 ? 80 : 71)}
            opacity=".58"
            transform={'rotate(' + 7.5 * i + ')'}
          />
        ))}
        <circle r="58" fill="currentColor" strokeWidth="1" />
        <circle r="54" stroke="var(--cloth)" strokeWidth="1" />
        {scene === 'night' && (
          <circle cx="19" cy="-18" r="53" stroke="none" fill="var(--cloth)" />
        )}
      </g>
      <path
        d="M0 163L47 109 63 116 98 91 128 138 152 130 202 168 255 103 278 111 302 80 322 110 337 103 400 168V300H0Z"
        fill="var(--cloth)"
      />
      <path
        d="M10 157L47 109 32 139 57 128 98 91 59 155 115 116 128 138 158 161M236 137L255 103 250 128 302 80 273 136 319 108 307 150 337 103 319 161"
        fill={'url(#' + id + '-shade)'}
      />
      {keep && (
        <g>
          {[
            [167, 169, 0.72],
            [223, 166, 0.91],
            [198, 154, 1.33],
            [150, 190, 0.64],
            [243, 190, 0.63],
          ].map(([x, y, s]) => (
            <use
              key={x}
              href={'#' + id + '-tower'}
              transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'}
            />
          ))}
          <path
            fill="var(--cloth)"
            d="M158 188V139H166V145H176V139H184V145H194V139H203V145H213V139H222V145H231V139H238V194Z"
          />
          <path d="M160 153H237M186 188V172Q198 147 210 172V188M167 163V171M225 163V171" />
        </g>
      )}
      {dragon ? (
        <g transform="translate(0 -6)" fill="var(--cloth)" strokeWidth="2">
          <path d="M126 113Q182 70 218 91Q258 109 276 78L263 77 287 58 277 52 304 55 319 40 313 60 336 71 311 77 298 68Q283 127 218 111Q170 91 126 113Z" />
          <path d="M209 98Q187 41 109 27L70 60Q89 56 105 82Q127 66 154 93Q169 85 201 105L232 91Q240 52 260 20Q214 30 202 65Z" />
          <path d="M110 28L155 92M109 28Q160 36 205 98M109 28L106 81M208 76L259 20M197 102L183 126 194 120M231 104L225 128 239 119" />
        </g>
      ) : (
        <path
          d="M47 66Q62 65 65 76Q71 62 87 63M91 47Q102 45 105 53Q110 42 121 45M291 40Q302 41 306 47Q314 37 327 39"
          strokeWidth="2"
        />
      )}
      <path d="M0 175Q94 127 166 175T400 150V300H0Z" fill="var(--cloth)" />
      <path d="M0 184Q89 137 173 182M0 192Q73 156 160 184M400 166Q300 198 247 189M400 173Q337 193 275 195" />
      <path d="M0 203Q137 188 195 203T400 194V300H0Z" fill="var(--cloth)" />
      <path
        d="M216 203C134 218 312 211 203 238Q102 255 230 299H308Q141 259 234 243C335 211 157 218 216 203Z"
        fill={'url(#' + id + '-shade)'}
      />
      {[-1, 1].map((side) => (
        <g
          key={side}
          transform={side === 1 ? 'translate(400 0) scale(-1 1)' : ''}
        >
          <path d="M0 210Q86 205 161 245L207 300H0Z" fill="var(--cloth)" />
          {Array.from({ length: 11 }, (_, i) => (
            <use
              key={i}
              href={'#' + id + '-tree'}
              transform={
                'translate(' +
                (173 - i * 16) +
                ' ' +
                (248 + (i % 3) * 7) +
                ') scale(' +
                (0.36 + i * 0.102 + (i % 3) * 0.24) +
                ')'
              }
            />
          ))}
          <path d="M0 217Q94 239 174 283L175 300H0Z" fill="var(--cloth)" />
          {Array.from({ length: 7 }, (_, i) => (
            <path
              key={i}
              d={
                'M0 ' +
                (222 + i * 8) +
                'Q67 ' +
                (238 + i * 8) +
                ' 151 ' +
                (277 + i * 4)
              }
              opacity=".68"
            />
          ))}
        </g>
      ))}
      {!keep && !dragon && (
        <g transform="translate(178 230)" fill="var(--cloth)" strokeWidth="1.7">
          <path d="M-14 26Q-10 11-8-7L-2-17Q-6-32 3-35Q11-30 8-19L14-9 22 18 10 17 8 31 4 31 1 18 -2 30 -7 30 -6 19Z" />
          <path d="M17 27L23-23M15-4L21-9M2-15L8 11" />
        </g>
      )}
    </svg>
  )
})

const scenes = { wanderer: 'valley', storyteller: 'towers', legend: 'dragon' }
export const emblems = {
  wanderer: Feather,
  storyteller: ScrollText,
  legend: Crown,
}
export function Binding({ plan }: { plan: Plan }) {
  const Icon = emblems[plan]
  return (
    <div className={'ed-binding ' + plan} aria-hidden="true">
      <div className="ed-board">
        <div className="ed-tooling">
          <span className="ed-floret">
            <Icon size={22} strokeWidth={1.5} />
          </span>
          <strong>{catalog[plan].name}</strong>
          <Landscape scene={scenes[plan]} />
          <small>CrosSTales</small>
        </div>
      </div>
    </div>
  )
}

export function Seal({ plan }: { plan: Plan }) {
  const Icon = emblems[plan]
  return (
    <span
      className={'ed-seal ' + plan}
      aria-label={catalog[plan].name + ' edition'}
      role="img"
      title={catalog[plan].name}
    >
      <Icon aria-hidden="true" strokeWidth={1.7} />
    </span>
  )
}
