// Read only passive capabilities. No device discovery, permission prompts or network probes.
const yes = value => value == null ? null : value ? 'Yes' : 'No'
const media = query => matchMedia('(' + query + ')').matches
const choose = (key, values) => values.find(v => media(key + ': ' + v))
const dimensions = (w,h) => w + ' \u00d7 ' + h
const bytes = n => {
  if (!Number.isFinite(n)) return null
  const i = Math.min(4, Math.max(0, Math.floor(Math.log(n || 1)/Math.log(1024))))
  return Number((n/1024**i).toFixed(2)) + ' ' + ['B','KiB','MiB','GiB','TiB'][i]
}
function optional(fn, ms=1400) {
  return new Promise(resolve => {
    const timer=setTimeout(resolve,ms)
    Promise.resolve().then(fn).catch(()=>undefined).then(value=>{
      clearTimeout(timer)
      resolve(value)
    })
  })
}

function frameRate() {
  if (document.hidden) return
  return new Promise(resolve=>{
    const times=[]
    function tick(now) {
      if (document.hidden) return resolve()
      times.push(now)
      if (times.length<15 && now-times[0]<650) return requestAnimationFrame(tick)
      const intervals=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b)
      const median=intervals[Math.floor(intervals.length/2)]
      resolve(intervals.length>=6 && median>0 ? Math.round(1000/median)+' fps' : null)
    }
    requestAnimationFrame(tick)
  })
}

function graphics() {
  const canvas=document.createElement('canvas')
  const gl2=canvas.getContext('webgl2')
  const gl=gl2 || canvas.getContext('webgl')
  if (!gl) return {}
  try {
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    const renderer=gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL || gl.RENDERER) || ''
    const model=renderer.match(/^ANGLE\s*\([^,]+,\s*(.+?)(?:\s+\(0x[\da-f]+\)|\s+Direct3D|,|\)$)/i)
    return {
      name:model?.[1] || renderer, renderer, version:gl2?'2.0':'1.0',
      vendor:gl.getParameter(ext?.UNMASKED_VENDOR_WEBGL || gl.VENDOR),
      texture:gl.getParameter(gl.MAX_TEXTURE_SIZE)+' px',
      samples:gl2?.getParameter(gl.MAX_SAMPLES),
      units:gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS),
      shader:gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
      extensions:gl.getSupportedExtensions()?.sort().join(', ')
    }
  } finally { gl.getExtension('WEBGL_lose_context')?.loseContext() }
}

function system(hints) {
  const ua=navigator.userAgent
  const platform=hints.platform || navigator.userAgentData?.platform ||
    (/Android/.test(ua)?'Android':/iPhone|iPad/.test(ua)?'iOS':/Windows/.test(ua)?'Windows':
      /Macintosh/.test(ua)?'macOS':/CrOS/.test(ua)?'ChromeOS':/Linux/.test(ua)?'Linux':navigator.platform)
  const brand=hints.fullVersionList?.find(b=>/Chrome|Edge|Opera|Brave/.test(b.brand))
  const token=ua.match(/(Edg(?:A|iOS)?|OPR|Firefox|FxiOS)\/([\d.]+)/) ||
    ua.match(/(Chrome|CriOS)\/([\d.]+)/) || ua.match(/(Version)\/([\d.]+).*Safari/)
  const names={Edg:'Edge',EdgA:'Edge',EdgiOS:'Edge',OPR:'Opera',CriOS:'Chrome',FxiOS:'Firefox',Version:'Safari'}
  const browser=brand ? brand.brand+' '+brand.version : token ? (names[token[1]]||token[1])+' '+token[2] : null
  return {platform,browser}
}

export async function collect() {
  const nav=navigator
  const [hints={},storage,persisted,adapter,battery,gl={},rate,video]=await Promise.all([
    optional(()=>nav.userAgentData?.getHighEntropyValues(['architecture','bitness','platformVersion','fullVersionList','model','wow64'])),
    optional(()=>nav.storage?.estimate()), optional(()=>nav.storage?.persisted()),
    optional(()=>nav.gpu?.requestAdapter()), optional(()=>nav.getBattery?.()),
    optional(graphics), optional(frameRate),optional(playback)
  ])
  const {platform,browser}=system(hints)
  const cards=[]
  const rows=obj=>Object.entries(obj).filter(([,v])=>v!=null && v!=='').map(([k,v])=>[k,String(v)])
  function add(kind,name,title,main,extra={}) {
    cards.push({kind,name,title:title || 'Unavailable',rows:rows(main),extra:rows(extra)})
  }
  add('cpu','Processor',nav.hardwareConcurrency && nav.hardwareConcurrency+' logical processors',{
    'Architecture':hints.architecture,'Bitness':hints.bitness && hints.bitness+'-bit',
    'Thread count':'Available to browser'
  },{'32-bit browser on 64-bit Windows':yes(hints.wow64)})
  const heap=performance.memory
  add('ram','Memory',nav.deviceMemory && nav.deviceMemory+' GiB',{
    'Physical RAM':nav.deviceMemory?'Rounded browser estimate':'Hidden by browser',
    'JS heap in use':bytes(heap?.usedJSHeapSize),'JS heap limit':bytes(heap?.jsHeapSizeLimit)
  },{'JS heap allocated':bytes(heap?.totalJSHeapSize),'Scope':'Heap figures are approximate and may include other pages. They exclude most system memory.'})
  const info=adapter?.info
  const limits=adapter?.limits
  add('gpu','Graphics',gl.name || info?.description || info?.vendor,{
    'WebGL':gl.version || 'Unavailable','WebGPU':adapter?'Adapter available':'Unavailable',
    'Architecture':info?.architecture,'Max texture edge':gl.texture
  },{
    'WebGL vendor':gl.vendor,'Renderer':gl.renderer,'Shader language':gl.shader,'Texture units':gl.units,
    'Max samples':gl.samples,'WebGPU vendor':info?.vendor,'Adapter':info?.description,
    'Max buffer':bytes(limits?.maxBufferSize),'Max 2D texture':limits?.maxTextureDimension2D,
    'Workgroup invocations':limits?.maxComputeInvocationsPerWorkgroup,
    'WebGPU features':adapter && [...adapter.features].sort().join(', '),'WebGL extensions':gl.extensions
  })
  add('screen','Display',dimensions(screen.width,screen.height)+' CSS pixels',{
    'Frame rate estimate':rate,'Pixel ratio':devicePixelRatio,'Color depth':screen.colorDepth+' bits',
    'Color gamut':choose('color-gamut',['rec2020','p3','srgb']),'Dynamic range':choose('dynamic-range',['high','standard'])
  },{
    'Available area':dimensions(screen.availWidth,screen.availHeight)+' CSS px',
    'Viewport':dimensions(innerWidth,innerHeight)+' CSS px','Orientation':screen.orientation?.type,
    'Multiple screens':yes(screen.isExtended),'Frame sampling':rate && 'Browser animation frames, limited by power settings and load. This is not the panel refresh rating.'
  })
  add('os','System',platform,{'Browser':browser,'Device model':hints.model,'Platform version hint':hints.platformVersion},
    {'Browser platform':nav.platform,'Mobile mode':yes(nav.userAgentData?.mobile),'Cookies enabled':yes(nav.cookieEnabled)})
  add('storage','Site storage',Number.isFinite(storage?.quota) ? bytes(storage.quota)+' quota' : null,{
    'Estimated usage':bytes(storage?.usage),'Persistent storage':yes(persisted),'Scope':location.hostname
  },{'Estimate':'Browser allowance shared across this origin, not physical disk capacity or free space.',
    ...Object.fromEntries(Object.entries(storage?.usageDetails || {}).map(([k,v])=>[k,bytes(v)]))})
  const net=nav.connection
  add('input','Input',choose('pointer',['fine','coarse','none'])==='fine'?'Precision pointer':nav.maxTouchPoints?'Touch input':'Browser input',{
    'Touch points':nav.maxTouchPoints,'Primary pointer':choose('pointer',['fine','coarse','none']),'Hover available':yes(media('any-hover: hover'))
  })
  add('network','Connection',nav.onLine?'Browser online':'Browser offline',{
    'Estimated class':net?.effectiveType,'Estimated downlink':net?.downlink!=null?net.downlink+' Mbps':null,
    'Estimated latency':net?.rtt!=null?net.rtt+' ms':null,'Data saver':yes(net?.saveData),'Source':'Browser status only'
  })
  if(video && Object.values(video).some(v=>v!=='Unknown')) add('media','Video decoding','4K at 60 fps',video,{
    'Test profile':'3840 x 2160 at 25 Mbps. Predicted playback from browser capabilities, not a live playback test.'
  })
  if(battery) add('battery','Power',Math.round(battery.level*100)+'% reported',{
    'Charging flag':yes(battery.charging),'Source':'Battery API may return defaults on desktops'
  })
  return {time:new Date().toLocaleString(),cards}
}
async function playback() {
  const codecs = {
    'H.264':'video/mp4; codecs="avc1.640033"',
    'HEVC':'video/mp4; codecs="hvc1.1.6.L153.B0"',
    'VP9':'video/webm; codecs="vp09.00.51.08"',
    'AV1':'video/mp4; codecs="av01.0.13M.08"'
  }
  const tests=await Promise.all(Object.entries(codecs).map(async ([name,contentType])=>{
    const result=await optional(()=>navigator.mediaCapabilities.decodingInfo({
      type:'file',video:{contentType,width:3840,height:2160,bitrate:25000000,framerate:60}
    }),900)
    if(!result) return [name,'Unknown']
    if(!result.supported) return [name,'Unsupported']
    const flags=[result.smooth && 'smooth',result.powerEfficient && 'power efficient'].filter(Boolean)
    return [name, flags.join(', ') || 'Supported']
  }))
  return Object.fromEntries(tests)
}
