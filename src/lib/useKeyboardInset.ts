import { useEffect, useState } from 'react'

/**
 * Altura (px) que o teclado virtual está cobrindo na parte de baixo da tela.
 * No Chrome com `interactive-widget=resizes-content` a página já encolhe e isto fica 0;
 * nos navegadores que só sobrepõem o teclado, usamos o visualViewport para compensar.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)))
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])
  return inset
}
