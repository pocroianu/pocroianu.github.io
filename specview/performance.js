export function benchmark() {
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./benchmark.js',import.meta.url))
    const timer=setTimeout(()=>finish(),7000)
    function finish(card) {
      clearTimeout(timer)
      worker.terminate()
      if(card) resolve(card)
      else reject(Error('Benchmark unavailable'))
    }
    worker.onerror=e=>{ console.warn(e.message); finish() }
    worker.onmessage=({data})=>finish({
      kind:'speed',name:'Performance',title:'Browser benchmarks',
      rows:[
        ['CPU integer loop',data.cpu.toFixed(1)+' M steps/s'],
        ['Memory copy',data.copy.toFixed(2)+' GiB/s'],
        ['WebGL 2 shader',data.draw?Math.round(data.draw)+' draws/s':'Unavailable']
      ],
      extra:[
        ['CPU','Single worker running a 32-bit multiply and add loop.'],
        ['Memory','Repeated 8 MiB copies can benefit from CPU cache.'],
        ['Graphics','512 x 512 shader with pixel readback. May use software rendering.'],
        ['Scope','Short browser workloads only. Timing depends on load and power settings.']
      ]
    })
    worker.postMessage("start")
  })
}
