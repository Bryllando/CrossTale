import { useRef, useState, type ReactNode } from 'react'
import { Bold, Italic, Strikethrough, Heading1, Heading2, Highlighter, Underline, Code, List, ListOrdered, Quote, Pin, Eye, Pencil } from 'lucide-react'
import { Dialog } from './shared'
import { api, message, words, type BookCard } from './model'

export type GlobalNote = {
  id:string
  revision:number
  title:string
  body:string
  status:string
  novel?:string
  priority?:string
  tags?:string
  category?:string
  pinned?:boolean
  created?:number
  updated?:number
}
export const statuses=['To Do','In Progress','Done']
export const levels=['Low','Medium','High','Critical']
export const categories=['World','Story','Character','Writing','Planning','Research']

// Render only the formatting inserted by this toolbar. Raw note text always stays text.
function preview(text:string) {
  return text.split('\n').map((line,index)=>{
    const content:ReactNode[]=line.replace(/^(##? |[-] |> )/,'').split(/(\*\*.+?\*\*|_.+?_|~~.+?~~|\+\+.+?\+\+|==.+?==|`.+?`)/g).map((s,i)=>{
      if(i%2===0)return s
      if(s.startsWith('**'))return <b key={i}>{s.slice(2,-2)}</b>
      if(s.startsWith('~~'))return <s key={i}>{s.slice(2,-2)}</s>
      if(s.startsWith('++'))return <u key={i}>{s.slice(2,-2)}</u>
      if(s.startsWith('=='))return <mark key={i}>{s.slice(2,-2)}</mark>
      if(s.startsWith('`'))return <code key={i}>{s.slice(1,-1)}</code>
      return <i key={i}>{s.slice(1,-1)}</i>
    })
    if(line.startsWith('## '))return <h4 key={index}>{content}</h4>
    if(line.startsWith('# '))return <h3 key={index}>{content}</h3>
    if(line.startsWith('> '))return <blockquote key={index}>{content}</blockquote>
    return <div key={index}>{line.startsWith('- ')?'• ':''}{line?content:<br/>}</div>
  })
}

export function NoteEditor({initial,close,saved,books}:{books:BookCard[];initial:GlobalNote;close:()=>void;saved:(n:GlobalNote)=>void}) {
  const [draft,set]=useState(initial)
  const [busy,wait]=useState(false)
  const [error,warn]=useState('')
  const [view,read]=useState(false)
  const [discard,confirm]=useState(false)
  const field=useRef<HTMLTextAreaElement>(null)
  const dirty=draft!==initial
  function patch(update:Partial<GlobalNote>){
    set(prev=>({...prev,...update}))
  }
  function exit(){if(!busy)dirty?confirm(true):close()}
  function format(mark:string,inline=false) {
    const el=field.current
    if(!el)return
    const start=inline?el.selectionStart:el.value.lastIndexOf('\n',el.selectionStart-1)+1
    const text=el.value.slice(start,el.selectionEnd)
    const replacement=inline?mark+text+mark:text.split('\n').map((line,i)=>(mark==='1. '?i+1+'. ':mark)+line).join('\n')
    if(el.value.length+replacement.length-text.length>100000)return
    el.setRangeText(replacement,start,el.selectionEnd,'end')
    const position=start+mark.length
    if(inline)el.setSelectionRange(position,position+text.length)
    patch({body:el.value})
    el.focus()
  }
  return <>
    <Dialog className="gn-editor" title={initial.revision?'Edit Note':'Create Note'} close={exit}>
      <form onSubmit={async e=>{
        e.preventDefault()
        if(busy)return
        if(!draft.title.trim()){warn('Give your note a title.');return}
        wait(true);warn('')
        try{
          const now=Date.now()
          saved(await api<GlobalNote>('studio/notes','PUT',{...draft,title:draft.title.trim(),created:draft.created??now,updated:now}))
        }catch(err){warn(message(err))}finally{wait(false)}
      }}>
        <fieldset className="gn-layout" disabled={busy}>
          <div className="gn-meta">
            <label>Note title<input autoFocus name="title" aria-label="Title" placeholder="e.g. History of the Northern Kingdom" maxLength={240} required value={draft.title} onChange={e=>patch({title:e.target.value})}/></label>
            <label>Status<select value={draft.status} onChange={e=>patch({status:e.target.value})}>{[...new Set([...statuses,draft.status])].map(s=><option key={s}>{s}</option>)}</select></label>
            <label>Tags<input value={draft.tags||''} placeholder="Add tags…" maxLength={400} onChange={e=>patch({tags:e.target.value})}/></label>
            <div className="gn-pair">
              <label>Category<select value={draft.category||'World'} onChange={e=>patch({category:e.target.value})}>{categories.map(s=><option key={s}>{s}</option>)}</select></label>
              <label>Priority<select value={draft.priority||'Medium'} onChange={e=>patch({priority:e.target.value})}>{levels.map(s=><option key={s}>{s}</option>)}</select></label>
            </div>
            <label>Link novel<select value={draft.novel||''} onChange={e=>patch({novel:e.target.value})}><option value="">None</option>{books.map(b=><option key={b.id} value={b.id}>{b.title}</option>)}</select></label>
            <button type="button" className="gn-pin-action" title={draft.pinned?'Unpin note':'Pin note'} aria-label={draft.pinned?'Unpin note':'Pin note'} aria-pressed={!!draft.pinned} onClick={()=>patch({pinned:!draft.pinned})}><Pin size={18}/></button>
          </div>
          <section className="gn-writing">
            <div role="group" aria-label="Markdown formatting" className="gn-format">
              {([['Heading 1',Heading1,'# ',false],['Heading 2',Heading2,'## ',false],['Bold',Bold,'**',true],['Italic',Italic,'_',true],['Strikethrough',Strikethrough,'~~',true],['Underline',Underline,'++',true],['Highlight',Highlighter,'==',true],['Code',Code,'`',true],['Bulleted list',List,'- ',false],['Numbered list',ListOrdered,'1. ',false],['Quote',Quote,'> ',false]] as const).map(([label,Icon,mark,inline])=><button type="button" title={label} aria-label={label} key={label} disabled={view} onClick={()=>format(mark,inline)}><Icon size={17}/></button>)}
              <button type="button" aria-pressed={view} onClick={()=>read(!view)}>{view?<><Pencil size={15}/>Edit</>:<><Eye size={15}/>Preview</>}</button>
            </div>
            {view?<div className="gn-preview">{preview(draft.body)}</div>:
            <textarea ref={field} aria-label="Note" name="body" placeholder="Write your note here..." maxLength={100000} value={draft.body}
              onChange={e=>patch({body:e.target.value})} onKeyDown={e=>{
                if(!e.ctrlKey&&!e.metaKey)return
                const key=e.key.toLowerCase()
                if(key==='b'||key==='i'){e.preventDefault();format(key==='b'?'**':'_',true)}
                if(key==='s'){e.preventDefault();e.currentTarget.form?.requestSubmit()}
              }}/>}
            <small>{words(draft.body)} words · {draft.body.length.toLocaleString()} / 100,000</small>
          </section>
        </fieldset>
        <footer className="gn-footer">
          {error&&<p role="alert" className="error">{error}</p>}
          <span role="status">{busy?'Saving…':dirty?'Unsaved changes':''}</span>
          <button type="button" disabled={busy} onClick={exit}>Cancel</button>
          <button disabled={busy} className="primary" aria-label="Save note">{initial.revision?'Save note':'Create note'}</button>
        </footer>
      </form>
    </Dialog>
    {discard&&<Dialog title="Discard changes?" close={()=>confirm(false)}>
      <p>Any unsaved changes to this note will be lost.</p>
      <div className="actions"><button onClick={()=>confirm(false)}>Keep editing</button><button className="primary" onClick={close}>Discard</button></div>
    </Dialog>}
  </>
}
