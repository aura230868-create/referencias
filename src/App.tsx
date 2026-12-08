import { useHashRoute } from './lib/useHashRoute'
import Hub from './hub/Hub'
import BoardScreen from './board/BoardScreen'

export default function App() {
  const route = useHashRoute()
  return route.name === 'board' ? <BoardScreen key={route.id} boardId={route.id} /> : <Hub />
}
