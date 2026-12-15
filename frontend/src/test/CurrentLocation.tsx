import { useLocation } from 'react-router-dom'

// Показывает текущий адрес роутера, чтобы тест видел, куда увела навигация.
export function CurrentLocation() {
  const location = useLocation()
  return <p data-testid="location">{`${location.pathname}${location.search}${location.hash}`}</p>
}
