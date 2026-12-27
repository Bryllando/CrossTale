import { useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Newspaper,
  Search,
  X,
} from 'lucide-react'
import { count } from '../home/desk'
import { arrows } from '../profile/shared'
import { minutes, posts, series, type Article } from './content'
import './guides.css'

const tabs = [
  ['guides', 'Guides', GraduationCap],
  ['blog', 'Blog', Newspaper],
] as const
const length = (article: Article) => minutes(article) + ' min read'
const written = (article: Article) =>
  new Date(article.date).toLocaleDateString('en', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }) +
  ' · ' +
  length(article)

/** Stays mounted once opened, so it comes back where the reader left it. */
export default function Guides({
  open,
  close,
}: {
  open: boolean
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const left = useRef('')
  const [tab, show] = useState<(typeof tabs)[number][0]>('guides')
  const [slug, read] = useState('')
  const [query, search] = useState('')
  useEffect(() => {
    if (!open) return dialog.current?.close()
    dialog.current?.showModal()
    dialog.current?.focus()
  }, [open])
  useEffect(() => {
    if (slug) {
      page.current?.scrollTo(0, 0)
      heading.current?.focus({ preventScroll: true })
    } else if (left.current)
      page.current
        ?.querySelector<HTMLElement>(`[data-slug="${left.current}"]`)
        ?.focus()
    left.current = slug
  }, [slug])
  const group = series.find((s) => s.parts.some((p) => p.slug === slug))
  const at = group ? group.parts.findIndex((p) => p.slug === slug) : -1
  const post = posts.find((p) => p.slug === slug)
  const article = group?.parts[at] ?? post
  const found = series
    .map(({ title, parts }) => ({
      title,
      parts: parts
        .map((part, i) => ({ ...part, number: i + 1 }))
        .filter((p) => p.title.toLowerCase().includes(query.trim().toLowerCase())),
    }))
    .filter((s) => s.parts.length)
  return (
    <dialog
      ref={dialog}
      className="guides"
      aria-label="Guides and blog"
      tabIndex={-1}
      onClose={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="guides-sheet">
        <header>
          <i>
            <GraduationCap size={17} aria-hidden="true" />
          </i>
          <h2>Guides</h2>
          <button aria-label="Close guides" onClick={close}>
            <X size={20} />
          </button>
        </header>
        <div className="guides-page" ref={page}>
          {article ? (
            <article>
              <button className="guides-back" onClick={() => read('')}>
                <ChevronLeft size={16} /> All {post ? 'posts' : 'guides'}
              </button>
              <p className="guides-kicker">
                {post
                  ? post.category
                  : `${group!.title} · Part ${at + 1} of ${group!.parts.length}`}
              </p>
              <h3 ref={heading} tabIndex={-1}>
                {article.title}
              </h3>
              <small>{written(article)}</small>
              {post && <img src={post.image} alt="" />}
              {article.body.map((block, i) =>
                Array.isArray(block) ? (
                  <ol key={i}>
                    {block.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                ) : block.startsWith('## ') ? (
                  <h4 key={i}>{block.slice(3)}</h4>
                ) : (
                  <p key={i}>{block}</p>
                ),
              )}
              {article.faq && (
                <>
                  <h4>Questions</h4>
                  {article.faq.map(([question, answer]) => (
                    <details key={question}>
                      <summary>{question}</summary>
                      <p>{answer}</p>
                    </details>
                  ))}
                </>
              )}
              {group && (
                <nav aria-label="More in this series">
                  {[
                    [at - 1, 'Previous part'],
                    [at + 1, 'Next part'],
                  ].map(([i, label]) => {
                    const part = group.parts[+i]
                    return (
                      part && (
                        <button key={label} onClick={() => read(part.slug)}>
                          <small>{label}</small>
                          {part.title}
                        </button>
                      )
                    )
                  })}
                </nav>
              )}
            </article>
          ) : (
            <>
              <div
                className="guides-tabs"
                role="tablist"
                aria-label="Guides and blog"
                onKeyDown={arrows}
              >
                {tabs.map(([id, label, Icon]) => (
                  <button
                    key={id}
                    role="tab"
                    id={'guides-tab-' + id}
                    aria-controls="guides-list"
                    aria-selected={tab === id}
                    tabIndex={tab === id ? 0 : -1}
                    onClick={() => show(id)}
                  >
                    <Icon size={16} aria-hidden="true" /> {label}
                  </button>
                ))}
              </div>
              <div
                id="guides-list"
                role="tabpanel"
                aria-labelledby={'guides-tab-' + tab}
              >
                {tab === 'guides' ? (
                  <>
                    <label className="guides-search">
                      <Search size={17} aria-hidden="true" />
                      <input
                        type="search"
                        placeholder="Search guides by title"
                        aria-label="Search guides by title"
                        value={query}
                        onChange={(e) => search(e.target.value)}
                      />
                    </label>
                    {found.map(({ title, parts }) => (
                      <section key={title} aria-label={title}>
                        <h3>
                          {title} <small>{count(parts.length, 'part')}</small>
                        </h3>
                        {parts.map((part) => (
                          <button
                            key={part.slug}
                            className="guides-row"
                            data-slug={part.slug}
                            onClick={() => read(part.slug)}
                          >
                            <i>{part.number}</i>
                            <span>
                              <strong>{part.title}</strong>
                              <small>{length(part)}</small>
                            </span>
                            <ChevronRight size={16} aria-hidden="true" />
                          </button>
                        ))}
                      </section>
                    ))}
                    {!found.length && (
                      <p role="status">No guides match your search.</p>
                    )}
                  </>
                ) : (
                  <>
                    <p>The newest posts from the CrosSTales blog.</p>
                    {posts.map((p) => (
                      <button
                        key={p.slug}
                        className="guides-row guides-post"
                        data-slug={p.slug}
                        onClick={() => read(p.slug)}
                      >
                        <img src={p.image} alt="" loading="lazy" />
                        <span>
                          <em>{p.category}</em>
                          <strong>{p.title}</strong>
                          <span>{p.summary}</span>
                          <small>{written(p)}</small>
                        </span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}
