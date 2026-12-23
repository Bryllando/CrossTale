import { useState, useEffect, useRef, type ReactNode } from 'react'
import { BookOpen, Check, CheckSquare, ChevronDown, Copy, Pin, Plus, Search, Trash2, Users, X } from 'lucide-react'
import { Dialog } from './shared'
import StudioNav, { type NavProps } from './StudioNav'
import { api, message, uid, type BookCard, type RecordData } from './model'
import FirstWins from './home/FirstWins'
import { useOpening } from './opening'
import {ago} from './home/desk'
import {NoteEditor, statuses, type GlobalNote} from './GlobalNoteEditor'
import './global-notes.css'

type Batch={mode:'remove'|'copy'; items:GlobalNote[]}

function Choice({label,value,change,options,children,format=(s:string)=>s,heading}:{format?:(s:string)=>string;heading?:string;label:string;value:string;change:(s:string)=>void;options:string[];children:ReactNode}){
  const [open,toggle]=useState(false)
  const parent=useRef<HTMLDivElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    if(!open)return
    function outside(e:Event){if(!parent.current?.contains(e.target as Node))toggle(false)}
    document.addEventListener('pointerdown',outside)
    document.addEventListener('focusin',outside)
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',outside)}
  },[open])
  const close=()=>{toggle(false);trigger.current?.focus()}
  return <div ref={parent} className="gn-pop" onKeyDown={e=>{if(e.key==='Escape'&&open){e.stopPropagation();close()}}}>
    <button ref={trigger} className="gn-trigger" title={label} aria-label={label} aria-expanded={open} onClick={()=>toggle(!open)}>{children}</button>
    {open&&<div className="gn-menu">
      <small>{heading||label}</small>
      {options.map(option=><button key={option} aria-pressed={value===option} onClick={()=>{change(option);close()}}>{format(option)}{value===option&&<Check size={16}/>}</button>)}
    </div>}
  </div>
}
export default function GlobalNotes({author,logout,go,community}: NavProps & { community:boolean }) {
  const [notes,set]=useState<GlobalNote[]>()
  const [books,load]=useState<BookCard[]>([])
  const [retry,refresh]=useState(0)
  const [error,fail]=useState('')
  const [alert,warn]=useState('')
  const [busy,wait]=useState(false)
  const [notice,say]=useState('')
  const [filter,choose]=useState('All')
  const [category,selectCategory]=useState('All Notes')
  const [critical,onlyCritical]=useState(false)
  const [expanded,expand]=useState(false)
  const [scope,limit]=useState('All fields')
  const [query,search]=useState('')
  const [selected,select]=useState<string[]>()
  const [editor,edit]=useState<GlobalNote>()
  const [panel,show]=useState<Batch>()
  const searchTrigger=useRef<HTMLButtonElement>(null)
  useOpening(!community&&!notes&&!error?'studio':null)
  useEffect(()=>{
    if(community)return
    let live=true
    Promise.all([api<GlobalNote[]>('studio/notes'),api<BookCard[]>('novels')])
      .then(([items,novels])=>{if(live){set(items.map(n=>({...n,status:n.status==='Idea'?'To Do':n.status==='In progress'?'In Progress':n.status})));load(novels)}})
      .catch(e=>{if(live)fail(message(e))})
    return ()=>{live=false}
  },[retry,community])
  useEffect(()=>{
    if(!notice)return
    const stop=setTimeout(()=>say(''),3800)
    return ()=>clearTimeout(stop)
  },[notice])
  useEffect(()=>{
    if(!selected||panel)return
    function stop(e:KeyboardEvent){if(e.key==='Escape')select(undefined)}
    document.addEventListener('keydown',stop)
    return ()=>document.removeEventListener('keydown',stop)
  },[selected,panel])
  const items=notes||[]
  const term=query.trim().toLowerCase()
  const visible=items.filter(n=>{
    if(filter!=='All'&&n.status!==filter)return false
    if(critical&&n.priority!=='Critical')return false
    if(category==='Unlinked (no novel)'&&books.some(b=>b.id===n.novel))return false
    if(category!=='All Notes'&&category!=='Unlinked (no novel)'&&n.novel!==category)return false
    if(!term)return true
    const text=scope==='Title'?n.title:scope==='Content'?n.body:scope==='Tags'?n.tags||'':[n.title,n.body,n.tags].join(' ')
    return text.toLowerCase().includes(term)
  }).sort((a,b)=>{
    if(!!a.pinned!==!!b.pinned)return Number(!!b.pinned)-Number(!!a.pinned)
    return (b.updated||0)-(a.updated||0)
  })
  const picked=visible.filter(n=>selected?.includes(n.id))
  function reset(){onlyCritical(false);choose('All');selectCategory('All Notes');search('');expand(false)}
  function begin(){say('');edit({id:uid(),revision:0,title:'',body:'',status:statuses[0],priority:'Medium',category:'World',novel:books.find(b=>b.id===category)?.id})}
  function batch(mode:Batch['mode'],records:GlobalNote[]){warn('');say('');show({mode,items:records})}
  async function apply(batch:Batch,novel:FormDataEntryValue|null){
    if(busy)return
    wait(true);warn('')
    try{
      if(batch.mode==='copy'){
        const source=await api<RecordData>('novels/'+novel)
        const copies=batch.items.map(n=>({id:uid(),title:n.title,body:n.body,category:n.category==='Research'?'Research':n.category==='Story'?'Plot':'Note',pinned:!!n.pinned}))
        const document={...source.document,notes:[...source.document.notes,...copies]}
        await api('novels/'+source.id,'PUT',{revision:source.revision,document})
        say('Copied to '+document.title)
      }else{
        // Each deletion checks its own revision. A conflict keeps the remaining items available for review.
        for(const note of batch.items){
          await api('studio/notes/'+note.id+'/'+note.revision,'DELETE')
          set(list=>list?.filter(n=>n.id!==note.id))
          select(ids=>ids?.filter(id=>id!==note.id))
          show(current=>current&&{...current,items:current.items.slice(1)})
        }
        say(batch.items.length===1?'Note deleted':'Notes deleted')
      }
      show(undefined);select(undefined)
    }catch(err){warn(message(err))}finally{wait(false)}
  }
  return <main className={community?'studio-collection':'studio-collection notes-page'}>
    <StudioNav author={author} logout={logout} go={go}/>
    <div className="collection-body">
      {community?<>
        <header className="collection-heading"><h1>Community</h1></header>
        <section className="first-design"><span><Users size={32}/></span>
          <h2>Community is unavailable on this installation</h2>
          <p>Your writing stays on this server. To share your work yourself, export a copy from Designer.</p>
          <button className="ink-action" onClick={()=>go('/designs')}>Open Designer</button>
        </section></>:error?<section className="collection-failure" role="alert">
          <h1>Couldn’t open Global Notes</h1><p>{error}</p>
          <button className="ink-action" onClick={()=>{fail('');refresh(n=>n+1)}}>Retry</button>
        </section>:notes&&<>
        <header className="gn-header">
          <h1>Global Notes</h1>
          <div className="gn-counter">
            <button onClick={reset}><small>Total</small><b>{items.length}</b></button>
            <button aria-pressed={critical} onClick={()=>onlyCritical(!critical)}><small>Critical</small><b>{items.filter(n=>n.priority==='Critical').length}</b></button>
            <button aria-label="Cycle status filter" onClick={()=>choose(statuses[statuses.indexOf(filter)+1]||'All')}><small>{filter==='All'?'To-Do':filter}</small><b>{items.filter(n=>n.status===(filter==='All'?'To Do':filter)).length}</b></button>
          </div>
        </header>
        <div className="gn-bar" inert={!!selected}>
          <div className="gn-filters">
            <Choice label="All Notes" heading="Show notes from" value={category} change={selectCategory} options={['All Notes','Unlinked (no novel)',...books.map(n=>n.id)]} format={s=>books.find(b=>b.id===s)?.title||s}>{books.find(b=>b.id===category)?.title||category}<ChevronDown size={16}/></Choice>
            <Choice label="Status" value={filter} change={choose} options={['All',...statuses]} format={s=>s==='All'?'All Statuses':s==='To Do'?'To-Do':s}>Status: {filter}<ChevronDown size={16}/></Choice>
          </div>
          <div className="gn-tools">
            {expanded?<div className="gn-search" onKeyDown={e=>{if(e.key==='Escape'){search('');expand(false)}}}>
              <select aria-label="Search scope" value={scope} onChange={e=>limit(e.target.value)}>{['All fields','Title','Content','Tags'].map(s=><option key={s}>{s}</option>)}</select>
              <input autoFocus aria-label="Search notes" type="search" placeholder="Search notes…" value={query} onChange={e=>search(e.target.value)}/>
              <button aria-label="Close search" onClick={()=>{expand(false);search('')}}><X size={17}/></button>
            </div>:<button ref={searchTrigger} className="gn-trigger" aria-label="Search notes" title="Search notes" onClick={()=>expand(true)}><Search size={19}/></button>}
            <button className="gn-trigger" title="Select Items" aria-label="Select Items" disabled={!visible.length} onClick={()=>select([])}><CheckSquare size={20}/></button>
          </div>
        </div>
        <div className="gn-grid">
          {visible.map(note=>{
            const checked=selected?.includes(note.id)
            const linked=books.find(b=>b.id===note.novel)
            return <article className={'gn-card'+(checked?' gn-selected':'')} key={note.id}>
              <button className="gn-item" title={note.title} aria-label={note.title} aria-pressed={checked} onClick={()=>{
                if(selected) select(checked?selected.filter(id=>id!==note.id):[...selected,note.id])
                else edit(note)
              }}>
                {note.pinned&&<Pin className="gn-pin" size={16}/>}
                <span className="gn-dot" data-level={note.priority||'Low'}/>
                <strong>{note.title}</strong>
                <small>{note.updated?ago(note.updated).replace('Edited ','Edited - '):'Saved note'}</small>
                <span className="gn-excerpt">{note.body}</span>
                <span className="gn-tagline">{linked&&<BookOpen size={13}/>}<span className="gn-tags">{linked?.title||note.tags}</span></span>
              </button>
              {!selected&&<button className="gn-badge" aria-label={'Change status of '+note.title} title="Cycle status" data-status={note.status} disabled={busy}
                onClick={async()=>{
                  wait(true)
                  try{
                    const updated=await api<GlobalNote>('studio/notes','PUT',{...note,status:statuses[statuses.indexOf(note.status)+1]||statuses[0],updated:Date.now()})
                    set(list=>list?.map(n=>n.id===updated.id?updated:n))
                  }catch(err){say(message(err))}finally{wait(false)}
                }}>{note.status}</button>}
              {!selected&&<div className="gn-card-actions">
                <button aria-label={'Copy '+note.title} title="Copy to a novel" onClick={()=>batch('copy',[note])}><Copy size={16}/></button>
                <button aria-label={'Delete '+note.title} title="Delete note" onClick={()=>batch('remove',[note])}><Trash2 size={16}/></button>
              </div>}
            </article>
          })}
          {!visible.length&&<div className="gn-empty">
            {notes.length?<><p>No matching notes.</p><button onClick={reset}>Clear filters</button></>:<><p>No notes yet.</p><button onClick={begin}><Plus size={16}/>New note</button></>}
          </div>}
        </div>
        {selected?<div className="gn-bulk">
          <span>{picked.length} selected</span>
          <button onClick={()=>select(picked.length===visible.length?[]:visible.map(n=>n.id))}>{picked.length===visible.length?'Clear all':'Select all'}</button>
          <button disabled={!picked.length} onClick={()=>batch('copy',picked)}><Copy size={16}/>Copy to</button>
          <button disabled={!picked.length} onClick={()=>batch('remove',picked)}><Trash2 size={16}/>Delete</button>
          <button aria-label="Cancel selection" onClick={()=>select(undefined)}><X size={16}/></button>
        </div>:<>
          <button className="add-chapter new-design" aria-label="Create New" title="Create New" onClick={begin}><Plus size={34}/></button>
          <FirstWins/>
        </>}
        {notice&&<p className="gn-toast" role="status">{notice}</p>}
      </>}
    </div>
    {editor&&<NoteEditor books={books} initial={editor} close={()=>edit(undefined)} saved={saved=>{set([saved,...items.filter(n=>n.id!==saved.id)]);reset();edit(undefined)}}/>}
    {panel&&<Dialog title={panel.mode==='remove'?'Delete global notes?':'Copy to a novel'} close={()=>{if(!busy)show(undefined)}}>
      <form className="fields" onSubmit={e=>{e.preventDefault();void apply(panel,new FormData(e.currentTarget).get('novel'))}}>
        <p>{panel.items.length===1?panel.items[0].title:panel.items.length+' selected notes'}</p>
        {panel.mode==='copy'?books.length?<label>Novel<select name="novel" disabled={busy}>{books.map(book=><option key={book.id} value={book.id}>{book.title}</option>)}</select></label>:<a href="/novels">Create a novel first</a>:<p>Delete permanently from Global Notes? Copies in novels will stay.</p>}
        {alert&&<p role="alert" className="error">{alert}</p>}
        <div className="actions"><button type="button" disabled={busy} onClick={()=>show(undefined)}>Cancel</button>
        <button className="primary" disabled={busy||(panel.mode==='copy'&&!books.length)}>{panel.mode==='copy'?'Copy':'Delete'}</button></div>
      </form>
    </Dialog>}
  </main>
}
