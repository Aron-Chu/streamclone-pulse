// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { observeMomentPlayback } from '../src/content/momentPlayback.ts'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); document.body.replaceChildren() })
it('observes advancing media before recording and stops after a source change', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
  const sendMessage = vi.fn(async (m: {action: string}) => m.action === 'status' ? { enabled: true, epoch: 42 } : { ok: true })
  vi.stubGlobal('chrome', { runtime: { sendMessage } })
  Object.defineProperty(document, 'hidden', { configurable:true, value:false })
  const video = document.createElement('video')
  document.body.append(video)
  let time=100, paused=true, source='blob:fixture'
  Object.defineProperties(video, { currentSrc:{ configurable:true,get:()=>source }, currentTime:{ configurable:true,get:()=>time },
    paused:{ configurable:true,get:()=>paused }, seeking:{ configurable:true,value:false }, readyState:{ configurable:true,value:4 } })
  const reference={id:'moment',channel:'fixturechan',vodId:'2806037629',offsetSeconds:100,title:'Moment',availability:'unresolved' as const}
  await observeMomentPlayback(video,reference,100,130)
  await vi.advanceTimersByTimeAsync(1500)
  expect(sendMessage.mock.calls.filter(([m])=>m.action==='record')).toHaveLength(0)
  paused=false
  for(let i=0;i<22;i++) { time+=.5; await vi.advanceTimersByTimeAsync(500) }
  expect(sendMessage).toHaveBeenLastCalledWith({type:'MOMENT_CAPTURE',action:'record',epoch:42,reference,watchedSeconds:10})
  const recorded=sendMessage.mock.calls.filter(([m])=>m.action==='record').length
  await observeMomentPlayback(video,reference,100,130)
  source='blob:replacement'
  await vi.advanceTimersByTimeAsync(15000)
  expect(sendMessage.mock.calls.filter(([m])=>m.action==='record')).toHaveLength(recorded)
})
it.each([1, 2])('counts a four-second refined Jump after ten seconds at %sx playback', async playbackRate => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
  const sendMessage = vi.fn(async (message: { action: string }) =>
    message.action === 'status' ? { enabled: true, epoch: 7 } : { ok: true })
  vi.stubGlobal('chrome', { runtime: { sendMessage } })
  Object.defineProperty(document, 'hidden', { configurable: true, value: false })
  const video = document.createElement('video')
  document.body.append(video)
  let time = 105
  Object.defineProperties(video, {
    currentSrc: { value: 'blob:fixture' }, currentTime: { get: () => time },
    paused: { value: false }, seeking: { value: false }, readyState: { value: 4 },
  })
  const reference = { id: 'moment', channel: 'fixturechan', vodId: '2806037629', offsetSeconds: 106,
    title: 'Moment', availability: 'unresolved' as const }
  await observeMomentPlayback(video, reference, 105, 109)
  for (let sample = 0; sample < 20; sample++) {
    time += playbackRate / 2
    await vi.advanceTimersByTimeAsync(500)
  }
  expect(sendMessage.mock.calls.filter(([message]) => message.action === 'record')).toHaveLength(0)
  time += playbackRate / 2
  await vi.advanceTimersByTimeAsync(500)
  expect(sendMessage).toHaveBeenLastCalledWith({ type: 'MOMENT_CAPTURE', action: 'record', epoch: 7, reference, watchedSeconds: 10 })
})

it('does not sample media when capture is disabled', async () => {
  const sendMessage=vi.fn(async()=>({enabled:false,epoch:0}))
  vi.stubGlobal('chrome',{runtime:{sendMessage}})
  const video=document.createElement('video')
  Object.defineProperty(video,'currentSrc',{value:'blob:fixture'})
  await observeMomentPlayback(video,{id:'m',channel:'fixturechan',title:'Moment',vodId:'2806037629',offsetSeconds:0,availability:'unresolved'},0,60)
  expect(sendMessage).toHaveBeenCalledTimes(1)
})
it('records on a player that attaches its stream through srcObject, as Twitch VODs do', async () => {
  // Twitch's player sets video.srcObject to a MediaSourceHandle, so currentSrc
  // stays empty for the whole VOD. The handle is the source.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
  const sendMessage = vi.fn(async (m: {action: string}) => m.action === 'status' ? { enabled: true, epoch: 7 } : { ok: true })
  vi.stubGlobal('chrome', { runtime: { sendMessage } })
  Object.defineProperty(document, 'hidden', { configurable:true, value:false })
  const video = document.createElement('video')
  document.body.append(video)
  let time=540, handle: object|null = { kind:'MediaSourceHandle' }
  Object.defineProperties(video, { currentSrc:{ configurable:true,value:'' }, srcObject:{ configurable:true,get:()=>handle },
    currentTime:{ configurable:true,get:()=>time }, paused:{ configurable:true,value:false }, seeking:{ configurable:true,value:false }, readyState:{ configurable:true,value:4 } })
  const reference={id:'moment',channel:'fixturechan',vodId:'2897231587',offsetSeconds:545,title:'Moment',availability:'unresolved' as const}
  const records=()=>sendMessage.mock.calls.filter(([m])=>m.action==='record').length
  await observeMomentPlayback(video,reference,540,570)
  for(let i=0;i<24;i++) { time+=.5; await vi.advanceTimersByTimeAsync(500) }
  expect(records()).toBe(1)
  expect(sendMessage).toHaveBeenLastCalledWith({type:'MOMENT_CAPTURE',action:'record',epoch:7,reference,watchedSeconds:10})
  // Another attached stream is another source, and a video with no source never starts.
  await observeMomentPlayback(video,reference,540,570)
  handle={ kind:'replacement' }
  for(let i=0;i<24;i++) { time+=.5; await vi.advanceTimersByTimeAsync(500) }
  handle=null
  const asked=sendMessage.mock.calls.length
  await observeMomentPlayback(video,reference,540,570)
  expect(records()).toBe(1)
  expect(sendMessage.mock.calls.length).toBe(asked)
})
it('tells the caller only once the worker kept the record', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
  let kept = true
  const sendMessage = vi.fn(async (m: {action: string}) => m.action === 'status' ? { enabled: true, epoch: 3 } : { ok: kept })
  vi.stubGlobal('chrome', { runtime: { sendMessage } })
  Object.defineProperty(document, 'hidden', { configurable:true, value:false })
  const video = document.createElement('video')
  document.body.append(video)
  let time=200
  Object.defineProperties(video, { currentSrc:{ configurable:true,value:'blob:fixture' }, currentTime:{ configurable:true,get:()=>time },
    paused:{ configurable:true,value:false }, seeking:{ configurable:true,value:false }, readyState:{ configurable:true,value:4 } })
  const reference={id:'moment',channel:'fixturechan',vodId:'2806037629',offsetSeconds:205,title:'Moment',availability:'unresolved' as const}
  const onRecorded = vi.fn()
  await observeMomentPlayback(video,reference,200,260,onRecorded)
  for(let i=0;i<24;i++) { time+=.5; await vi.advanceTimersByTimeAsync(500) }
  expect(onRecorded).toHaveBeenCalledTimes(1)
  kept = false
  time = 200
  await observeMomentPlayback(video,reference,200,260,onRecorded)
  for(let i=0;i<24;i++) { time+=.5; await vi.advanceTimersByTimeAsync(500) }
  expect(onRecorded).toHaveBeenCalledTimes(1)
})
