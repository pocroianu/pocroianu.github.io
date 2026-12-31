// Short, user-initiated browser workloads. Throughput includes browser overhead.
function measure(run, duration=220) {
  run()
  const start=performance.now()
  let count=0
  do { run(); count++ } while (performance.now()-start<duration)
  return count*1000/(performance.now()-start)
}

function drawRate() {
  const gl=new OffscreenCanvas(512,512).getContext('webgl2',{antialias:false})
  if (!gl) return null
  try {
    const program=gl.createProgram()
    function add(type,src) {
      const shader=gl.createShader(type)
      gl.shaderSource(shader,'#version 300 es\n'+src)
      gl.compileShader(shader)
      gl.attachShader(program,shader)
    }
    add(gl.VERTEX_SHADER,'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}')
    add(gl.FRAGMENT_SHADER,'precision highp float; uniform float t; out vec4 pixel; void main(){vec2 p=gl_FragCoord.xy/512.;for(int i=0;i<12;i++){p=sin(p.yx*3.+t)+p*.25;}pixel=vec4(p*.5+.5,0.,1.);}')
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) return null
    gl.useProgram(program)
    const t=gl.getUniformLocation(program,'t')
    const pixel=new Uint8Array(4)
    let step=0
    const rate=measure(()=>{
      gl.uniform1f(t,++step/100)
      gl.drawArrays(gl.TRIANGLES,0,3)
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
    })
    return !gl.isContextLost() && gl.getError()===gl.NO_ERROR && pixel[3]===255 ? rate : null
  } finally { gl.getExtension('WEBGL_lose_context')?.loseContext() }
}

onmessage=()=>{
  let seed=12345
  const cpu=measure(()=>{
    for(let i=0;i<100000;i++) seed=Math.imul(seed,1664525)+1013904223|0
  })
  const a=new Uint8Array(8*1024*1024), b=new Uint8Array(a.length)
  a.fill(seed)
  const copy=measure(()=>b.set(a))
  let draw
  try { draw=drawRate() } catch { /* Offscreen WebGL may be unavailable. */ }
  postMessage({cpu:cpu/10,copy:copy/128,draw,check:b[0]})
}
