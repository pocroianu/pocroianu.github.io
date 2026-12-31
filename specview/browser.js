const root = document.querySelector('#snapshot')

function graphics() {
  let gl
  try {
    gl = document.createElement('canvas').getContext('webgl')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    if (info) return gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || ''
  } catch {
    // Privacy settings can disable access to the renderer.
  } finally {
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  return ''
}

// Snapshot fields use Blood Web Wire strings, in declaration order.
function readings(runtime) {
  const renderer = graphics()
  const model = renderer.match(/^ANGLE\s*\([^,]+,\s*(.+?)(?:\s+\(0x[\da-f]+\)|\s+Direct3D|,|\)$)/i)
  const fields = [
    new Date().toLocaleString(),
    navigator.hardwareConcurrency ? navigator.hardwareConcurrency + ' logical processors' : 'Unavailable',
    navigator.deviceMemory ? navigator.deviceMemory + ' GiB' : 'Unavailable',
    model?.[1] || renderer || 'Unavailable', renderer || 'Unavailable',
    screen.width + ' \u00d7 ' + screen.height, String(devicePixelRatio), screen.colorDepth + ' bits'
  ]
  const encoder = new TextEncoder()
  const schema = new DataView(new ArrayBuffer(8))
  schema.setBigUint64(0, runtime.ex.bw_call(65535, 0n, 0, 0, 0, 0, 0), true)
  const bytes = [...new Uint8Array(schema.buffer)]
  for (const value of fields) {
    const data = encoder.encode(value)
    const size = new DataView(new ArrayBuffer(4))
    size.setUint32(0, data.length, true)
    bytes.push(...new Uint8Array(size.buffer), ...data)
  }
  return Uint8Array.from(bytes)
}

async function start() {
  const {loadWasmInstance, mountIsland, preloadFeatures} = await import('./blood-core.js')
  const [runtime] = await Promise.all([loadWasmInstance('./specview.wasm'), preloadFeatures('host')])
  let handle
  let id = 0
  function refresh() {
    const next = document.createElement('div')
    const instance = mountIsland(next, runtime, ++id, 'specview', readings(runtime))
    if (!next.querySelector('#save') || !next.querySelector('.cpu h2')?.textContent) {
      instance.unmount()
      throw Error('Incomplete hardware report')
    }
    handle?.unmount()
    root.replaceChildren(next)
    handle = instance
    next.querySelector('#refresh').addEventListener('click', () => {
      refresh()
      root.querySelector('#refresh').focus({preventScroll:true})
    })
  }
  refresh()
}

start().catch(async error => {
  console.warn('Using the browser fallback', error)
  await import('./client.js')
})
