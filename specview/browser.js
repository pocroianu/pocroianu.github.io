import {collect} from './readings.js'

const root=document.querySelector('#snapshot')
const initial=root.innerHTML
let current, handle, runtime, mountIsland, id=0

// Blood Web Wire encodes vectors and UTF-8 strings with little-endian lengths.
function encode({time,cards}) {
  const schema=new DataView(new ArrayBuffer(8))
  schema.setBigUint64(0,runtime.ex.bw_call(65535,0n,0,0,0,0,0),true)
  const bytes=[...new Uint8Array(schema.buffer)]
  const encoder=new TextEncoder()
  function count(n) { bytes.push(n&255,(n>>>8)&255,(n>>>16)&255,n>>>24) }
  function string(value) {
    const data=encoder.encode(value)
    count(data.length)
    for(const byte of data) bytes.push(byte)
  }
  string(time)
  count(cards.length)
  for(const card of cards) {
    for(const field of [card.kind,card.name,card.title]) string(field)
    for(const rows of [card.rows,card.extra]) {
      count(rows.length)
      for(const [key,value] of rows) { string(key); string(value) }
    }
  }
  return Uint8Array.from(bytes)
}

function fallback(data) {
  root.innerHTML=initial
  root.querySelector('nav').remove()
  const make=(tag,text)=>{
    const node=document.createElement(tag)
    node.textContent=text
    return node
  }
  const section=make('section','')
  const lines=['Specview - '+data.time,'Browser snapshot. Values may be rounded or hidden.']
  for(const {kind,name,title,rows,extra} of data.cards) {
    const article=make('article','')
    article.className=kind
    const label=make('div',name)
    label.className='label'
    article.append(label,make('h2',title))
    lines.push('',name+' / '+title)
    function list(items) {
      const dl=make('dl','')
      for(const [key,value] of items) {
        dl.append(make('dt',key),make('dd',value))
        lines.push(key+': '+value)
      }
      return dl
    }
    article.append(list(rows))
    if(extra.length) {
      const details=make('details','')
      details.append(make('summary','Technical details'),list(extra))
      article.append(details)
    }
    section.append(article)
  }
  root.querySelector('#panels').append(section)
  root.querySelector('#status').textContent='Browser snapshot at '+data.time
  const notice=root.querySelector('#notice')
  notice.hidden=false
  notice.textContent='Browsers may round or hide readings. Storage figures apply only to this site.'
  const save=root.querySelector('#save')
  save.disabled=false
  save.onclick=()=>{
    const a=make('a','')
    a.href=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}))
    a.download='specview.txt'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
}

function render(data) {
  const open=[...root.querySelectorAll('details[open]')].map(d=>d.parentElement.className)
  if(runtime) {
    try {
      const next=document.createElement('div')
      const instance=mountIsland(next,runtime,++id,'specview',encode(data))
      if(next.querySelectorAll('article').length!==data.cards.length) {
        instance.unmount()
        throw Error('Incomplete report')
      }
      handle?.unmount()
      root.replaceChildren(next)
      handle=instance
    } catch(error) {
      console.warn('Using browser fallback',error)
      runtime=null
    }
  }
  if(!runtime) fallback(data)
  for(const d of root.querySelectorAll('details')) d.open=open.includes(d.parentElement.className)
  const refresh=root.querySelector('#refresh')
  refresh.disabled=false
  refresh.onclick=async()=>{
    refresh.disabled=bench.disabled=true
    refresh.textContent='Reading...'
    try {
      const next=await collect()
      render(next)
      root.querySelector('#refresh').focus({preventScroll:true})
    } catch {
      refresh.disabled=bench.disabled=false
      refresh.textContent='Refresh'
      root.querySelector('#status').textContent='Refresh failed. Showing previous readings.'
    }
  }
  current=data
  bench.disabled=false
  benchStatus.textContent=data.cards.some(c=>c.kind==='speed')?'Results included in the report. Refresh clears them.':'A short CPU, memory and graphics test. Runs only when you start it.'
}

const bench=document.querySelector('#benchmark')
const benchStatus=document.querySelector('#bench-status')
bench.onclick=async()=>{
  bench.disabled=root.querySelector('#refresh').disabled=true
  benchStatus.textContent='Testing browser performance...'
  try {
    const {benchmark}=await import('./performance.js')
    const speed=await benchmark()
    render({...current,cards:[...current.cards.filter(c=>c.kind!=='speed'),speed]})
    root.querySelector('.speed').scrollIntoView({block:'nearest'})
  } catch (error) {
    console.warn(error.message)
    benchStatus.textContent='Could not run tests here. Your snapshot is still available.'
  } finally {
    bench.disabled=root.querySelector('#refresh').disabled=false
  }
}

async function start() {
  const data=collect()
  try {
    const web=await import('./blood-core.js'+new URL(import.meta.url).search)
    mountIsland=web.mountIsland
    ;[runtime]=await Promise.all([web.loadWasmInstance('./specview.wasm?v=6c5bf35'),web.preloadFeatures('host')])
  } catch {
    runtime=null
  }
  render(await data)
}
start().catch(()=>{
  root.querySelector('#status').textContent='Could not read this browser.'
  const button=root.querySelector('#refresh')
  button.disabled=false
  button.onclick=()=>location.reload()
})
