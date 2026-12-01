import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import './CookieBanner.css'

const STORAGE_KEY = 'notice_ok'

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
    <aside className="site-notice" role="region" aria-label="Уведомление сайта">
      <p className="site-notice__text">
        Мы используем файлы cookie (в том числе для работы Яндекс Карт), чтобы сайт работал корректно.
      </p>
      <div className="site-notice__actions">
        <Link to="/privacy" className="site-notice__link">Подробнее</Link>
        <button type="button" className="btn btn-primary btn-sm site-notice__btn" onClick={accept}>
          Принять
        </button>
      </div>
    </aside>
  )
}
