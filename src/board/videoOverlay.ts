import type { CropRect } from '../db/db'

/**
 * Vídeos são exibidos pelo próprio navegador, num <video> real sob o canvas.
 *
 * Copiar o frame do vídeo para o canvas (drawImage) falha em vários Androids: toca o
 * áudio e o quadro fica preto. Então cada vídeo fica numa camada HTML embaixo do Konva,
 * com a mesma transformação do nó, e o canvas abre um "buraco" onde ele está. Imagens
 * acima do vídeo continuam desenhadas por cima; as de baixo são apagadas nesse trecho.
 */

export const VIDEO_HOST_ID = 'video-host'

/** Onde os <video> moram: a camada sob o canvas do quadro (ou uma caixa invisível, se ainda não existir). */
export function videoHost(): HTMLElement {
  const host = document.getElementById(VIDEO_HOST_ID)
  if (host) return host
  let spare = document.getElementById('video-host-spare')
  if (!spare) {
    spare = document.createElement('div')
    spare.id = 'video-host-spare'
    spare.setAttribute('aria-hidden', 'true')
    // Não pode ser display:none nem visibility:hidden: o navegador pararia de decodificar a imagem.
    spare.style.cssText =
      'position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0.01;pointer-events:none'
    document.body.appendChild(spare)
  }
  return spare
}

/**
 * Posiciona o <video> sobre a área do nó.
 * @param m matriz absoluta do nó (Konva), em pixels do vídeo.
 * @param crop área visível em pixels do vídeo; null mostra o vídeo inteiro com a origem em (0,0).
 */
export function placeVideo(
  v: HTMLVideoElement,
  m: number[],
  size: { width: number; height: number },
  crop: CropRect | null,
  opts: { z: number; grayscale: boolean },
) {
  const { width: W, height: H } = size
  const host = videoHost()
  if (v.parentElement !== host) host.appendChild(v)
  let transform = `matrix(${m.join(',')})`
  let clip = 'none'
  if (crop) {
    transform += ` translate(${-crop.x}px,${-crop.y}px)`
    const right = W - crop.x - crop.width
    const bottom = H - crop.y - crop.height
    clip = `inset(${crop.y}px ${right}px ${bottom}px ${crop.x}px)`
  }
  set(v, 'position', 'absolute')
  set(v, 'left', '0px')
  set(v, 'top', '0px')
  set(v, 'width', `${W}px`)
  set(v, 'height', `${H}px`)
  set(v, 'maxWidth', 'none')
  set(v, 'objectFit', 'fill')
  set(v, 'transformOrigin', '0 0')
  set(v, 'transform', transform)
  set(v, 'clipPath', clip)
  set(v, 'zIndex', String(opts.z))
  set(v, 'filter', opts.grayscale ? 'grayscale(1)' : 'none')
}

/** Só mexe no estilo quando muda (o canvas redesenha muitas vezes por segundo no gesto). */
function set(v: HTMLVideoElement, key: 'position' | 'left' | 'top' | 'width' | 'height' | 'maxWidth' | 'objectFit' | 'transformOrigin' | 'transform' | 'clipPath' | 'zIndex' | 'filter', value: string) {
  if (v.style[key] !== value) v.style[key] = value
}
