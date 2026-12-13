import type { CropRect } from '../db/db'

/**
 * Vídeos e GIFs são exibidos pelo próprio navegador, num elemento real sob o canvas.
 *
 * - Vídeo: copiar o frame para o canvas (drawImage) falha em vários Androids: toca o
 *   áudio e o quadro fica preto.
 * - GIF: o canvas só desenha o primeiro frame; o <img> do navegador anima sozinho.
 *
 * Cada elemento fica numa camada HTML embaixo do Konva, com a mesma transformação do nó,
 * e o canvas abre um "buraco" onde ele está. Imagens acima continuam desenhadas por cima;
 * as de baixo são apagadas nesse trecho.
 */

export const VIDEO_HOST_ID = 'video-host'

export type OverlayElement = HTMLVideoElement | HTMLImageElement

/** Onde os elementos moram: a camada sob o canvas do quadro (ou uma caixa invisível, se ainda não existir). */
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
 * Posiciona o elemento sobre a área do nó.
 * @param m matriz absoluta do nó (Konva), em pixels da mídia.
 * @param crop área visível em pixels da mídia; null mostra tudo com a origem em (0,0).
 */
export function placeOverlay(
  el: OverlayElement,
  m: number[],
  size: { width: number; height: number },
  crop: CropRect | null,
  opts: { z: number; grayscale: boolean },
) {
  const { width: W, height: H } = size
  const host = videoHost()
  if (el.parentElement !== host) host.appendChild(el)
  let transform = `matrix(${m.join(',')})`
  let clip = 'none'
  if (crop) {
    transform += ` translate(${-crop.x}px,${-crop.y}px)`
    const right = W - crop.x - crop.width
    const bottom = H - crop.y - crop.height
    clip = `inset(${crop.y}px ${right}px ${bottom}px ${crop.x}px)`
  }
  set(el, 'position', 'absolute')
  set(el, 'left', '0px')
  set(el, 'top', '0px')
  set(el, 'display', 'block')
  set(el, 'width', `${W}px`)
  set(el, 'height', `${H}px`)
  set(el, 'maxWidth', 'none')
  set(el, 'objectFit', 'fill')
  set(el, 'transformOrigin', '0 0')
  set(el, 'transform', transform)
  set(el, 'clipPath', clip)
  set(el, 'zIndex', String(opts.z))
  set(el, 'filter', opts.grayscale ? 'grayscale(1)' : 'none')
}

type StyleKey =
  | 'position' | 'left' | 'top' | 'display' | 'width' | 'height' | 'maxWidth' | 'objectFit'
  | 'transformOrigin' | 'transform' | 'clipPath' | 'zIndex' | 'filter'

/** Só mexe no estilo quando muda (o canvas redesenha muitas vezes por segundo no gesto). */
function set(el: HTMLElement, key: StyleKey, value: string) {
  if (el.style[key] !== value) el.style[key] = value
}
