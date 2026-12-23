import { PenLine } from 'lucide-react'
import type { Author } from '../model'
import type { PrintAuthor } from '../designs/AuthorDetails'
import type { Bookplate, Edition, Plan } from './types'
import { Landscape, Seal } from './Engraving'
import catalog from './plans.json'

export type SharedPlate = Omit<Bookplate, 'theme'> & { plan: Plan }
export default function BookplateView({
  author,
  edition,
  edit,
  data,
}: {
  author?: Author
  edition: {
    style: Omit<Bookplate, 'theme'>
    plan: Plan
    mode?: Edition['mode']
  }
  edit?: () => void
  data: Pick<PrintAuthor, 'photo' | 'penName'>
}) {
  const { style, plan } = edition
  return (
    <div className={'ed-banner ' + style.banner}>
      <Landscape scene={style.banner} />
      <div className={'ed-avatar ' + style.frame}>
        {data.photo ? (
          <img src={data.photo} alt="" />
        ) : (
          (data.penName || author?.name || 'Author').slice(0, 1).toUpperCase()
        )}
      </div>
      <div className="ed-byline">
        <p className="ed-kicker">{style.title}</p>
        <h2>
          {data.penName || author?.name || 'Author'}
          {plan !== 'wanderer' && <Seal plan={plan} />}
        </h2>
        <span>
          {catalog[plan].name} edition
          {edition.mode === 'preview' && plan !== 'wanderer'
            ? ' · Preview'
            : ''}
        </span>
      </div>
      {edit && (
        <button
          type="button"
          onClick={edit}
          aria-label="Customize profile"
          title="Customize profile"
        >
          <PenLine size={17} />
        </button>
      )}
    </div>
  )
}
