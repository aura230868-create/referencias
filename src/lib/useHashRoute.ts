import { useEffect, useState } from 'react'

export type Route = { name: 'hub' } | { name: 'board'; id: string }

function parse(hash: string): Route {
  const m = hash.match(/^#\/board\/([\w-]+)$/)
  return m ? { name: 'board', id: m[1] } : { name: 'hub' }
}

/** Roteamento simples por hash (#/ e #/board/:id) — funciona offline e com o botão voltar do Android. */
export function useHashRoute(): Route {
  const [route, setRoute] = useState(() => parse(location.hash))
  useEffect(() => {
    const onChange = () => setRoute(parse(location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}

export const goToHub = () => {
  location.hash = '#/'
}
export const goToBoard = (id: string) => {
  location.hash = `#/board/${id}`
}
