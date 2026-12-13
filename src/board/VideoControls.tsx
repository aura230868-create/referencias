import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX } from 'lucide-react'

/** Sem saber o fps do arquivo, 1/30 s é um bom "um frame" para estudar cortes e movimento. */
const FRAME = 1 / 30
const SPEEDS = [1, 0.5, 0.25]

export function togglePlay(v: HTMLVideoElement) {
  if (v.paused) void v.play().catch(() => {})
  else v.pause()
}

export function stepFrame(v: HTMLVideoElement, dir: 1 | -1) {
  v.pause()
  const end = Number.isFinite(v.duration) ? v.duration : Infinity
  v.currentTime = Math.min(end, Math.max(0, v.currentTime + dir * FRAME))
}

const fmt = (s: number) => {
  if (!Number.isFinite(s)) return '0:00'
  const m = Math.floor(s / 60)
  const sec = s - m * 60
  return `${m}:${sec.toFixed(1).padStart(4, '0')}`.replace('.', ',')
}

/** Acompanha o estado do <video> (tempo atualizado a cada frame enquanto toca). */
function useVideoState(v: HTMLVideoElement) {
  const read = () => ({
    playing: !v.paused,
    time: v.currentTime,
    duration: v.duration,
    rate: v.playbackRate,
    muted: v.muted,
  })
  const [state, setState] = useState(read)

  useEffect(() => {
    let raf = 0
    const update = () => setState(read())
    const loop = () => {
      update()
      raf = requestAnimationFrame(loop)
    }
    const onPlay = () => {
      cancelAnimationFrame(raf)
      loop()
    }
    const onPause = () => {
      cancelAnimationFrame(raf)
      update()
    }
    const events = ['ratechange', 'volumechange', 'durationchange', 'loadedmetadata', 'seeked', 'timeupdate']
    events.forEach((ev) => v.addEventListener(ev, update))
    v.addEventListener('play', onPlay)
    v.addEventListener('pause', onPause)
    if (!v.paused) onPlay()
    else update()
    return () => {
      cancelAnimationFrame(raf)
      events.forEach((ev) => v.removeEventListener(ev, update))
      v.removeEventListener('play', onPlay)
      v.removeEventListener('pause', onPause)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v])

  return state
}

/** Painel do vídeo selecionado: linha do tempo, play, frame a frame, velocidade e som. */
export default function VideoControls({ video }: { video: HTMLVideoElement }) {
  const s = useVideoState(video)
  const duration = Number.isFinite(s.duration) ? s.duration : 0
  const nextSpeed = SPEEDS[(SPEEDS.indexOf(s.rate) + 1) % SPEEDS.length] ?? 1

  return (
    <div className="pointer-events-auto flex w-full max-w-md flex-col gap-1 rounded-2xl border border-line bg-panel/95 p-2 shadow-2xl">
      <div className="flex items-center gap-2 px-1">
        <span className="w-12 shrink-0 font-mono text-xs text-neutral-300 tabular-nums">{fmt(s.time)}</span>
        <input
          type="range"
          aria-label="Linha do tempo do vídeo"
          min={0}
          max={duration || 1}
          step="any"
          value={Math.min(s.time, duration || 1)}
          onChange={(e) => (video.currentTime = Number(e.target.value))}
          className="h-11 min-w-0 flex-1 accent-[#7f77dd]"
        />
        <span className="w-12 shrink-0 text-right font-mono text-xs text-neutral-500 tabular-nums">{fmt(duration)}</span>
      </div>
      <div className="flex items-center justify-center gap-1">
        <IconButton label="Voltar um frame" onClick={() => stepFrame(video, -1)}>
          <ChevronLeft className="size-5" />
        </IconButton>
        <button
          onClick={() => togglePlay(video)}
          aria-label={s.playing ? 'Pausar' : 'Tocar'}
          title={s.playing ? 'Pausar (espaço)' : 'Tocar (espaço)'}
          className="flex size-11 items-center justify-center rounded-xl bg-neutral-100 text-neutral-900 active:bg-neutral-300"
        >
          {s.playing ? <Pause className="size-5" /> : <Play className="size-5" />}
        </button>
        <IconButton label="Avançar um frame" onClick={() => stepFrame(video, 1)}>
          <ChevronRight className="size-5" />
        </IconButton>
        <div className="mx-1 h-6 w-px bg-line" />
        <button
          onClick={() => (video.playbackRate = nextSpeed)}
          aria-label={`Velocidade ${s.rate}x. Tocar para ${nextSpeed}x`}
          title="Velocidade"
          className="flex h-11 min-w-14 items-center justify-center rounded-xl px-2 font-mono text-sm text-neutral-200 active:bg-panel-2"
        >
          {String(s.rate).replace('.', ',')}×
        </button>
        <IconButton label={s.muted ? 'Ligar o som' : 'Desligar o som'} onClick={() => (video.muted = !video.muted)}>
          {s.muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
        </IconButton>
      </div>
    </div>
  )
}

function IconButton(props: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={props.onClick}
      aria-label={props.label}
      title={props.label}
      className="flex size-11 items-center justify-center rounded-xl text-neutral-300 hover:bg-panel-2 active:bg-panel-2"
    >
      {props.children}
    </button>
  )
}
