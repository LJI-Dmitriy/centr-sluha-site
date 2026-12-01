import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import './CookieBanner.css'

const STORAGE_KEY = 'cookie_ok'

export default function CookieBanner() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    try {
      if (!window.localStorage.getItem(STORAGE_KEY)) setVisible(true)
    } catch {
      setVisible(true)
    }
  }, [])

  if (!visible) return null

  const accept = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, '1')
    } catch {}
    setVisible(false)
  }

  return (
    <aside className="cookie-bar" role="region" aria-label="Уведомление о cookie">
      <p className="cookie-bar__text">
        Мы используем файлы cookie (в том числе для работы Яндекс Карт), чтобы сайт работал корректно.
      </p>
      <div className="cookie-bar__actions">
        <Link to="/privacy" className="cookie-bar__link">Подробнее</Link>
        <button type="button" className="btn btn-primary btn-sm cookie-bar__btn" onClick={accept}>
          Принять
        </button>
      </div>
    </aside>
  )
}
