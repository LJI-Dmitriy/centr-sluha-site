import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon'
import PhoneInput from './PhoneInput'
import { useContent } from './ContentContext'
import { VISIT_GOALS } from '../data/site'
import { panelEnabled, sendRequest } from '../lib/panel'
import './RequestForm.css'

/* Типы форм: запись на приём, вопрос специалисту, обратный звонок — они же вкладки
   на странице «Контакты» — и отзыв, который открывается кнопкой «Оставить отзыв» */
export const FORM_VARIANTS = {
  visit: {
    key: 'visit',
    tab: 'Запись на приём',
    title: 'Записаться на приём',
    text: 'Оставьте заявку — перезвоним и подтвердим время приёма',
    submit: 'Записаться',
  },
  ask: {
    key: 'ask',
    tab: 'Вопрос',
    title: 'Задать вопрос специалисту',
    text: 'Ответим в течение рабочего дня',
    submit: 'Отправить вопрос',
  },
  call: {
    key: 'call',
    tab: 'Обратный звонок',
    title: 'Заказать звонок',
    text: 'Укажите ваше имя и номер телефона — мы свяжемся с вами.',
    submit: 'Жду звонка',
  },
  // без tab — во вкладках «Контактов» отзыва нет
  review: {
    key: 'review',
    eyebrow: 'Отзыв',
    title: 'Оставить отзыв',
    text: 'Расскажите, как прошёл приём и подошёл ли аппарат. Отзыв прочитает руководитель центра.',
    submit: 'Отправить отзыв',
    mailSubject: 'Отзыв с сайта',
    doneTitle: 'Спасибо за отзыв',
    doneText: 'Мы прочитаем его и, если понадобится, перезвоним.',
    readyTitle: 'Отзыв готов',
  },
}

function Field({ label, children }) {
  return <label className="rform__field"><span>{label}</span>{children}</label>
}

const LABELS = {
  name: 'ФИО', phone: 'Телефон', email: 'Почта', subject: 'Цель визита',
  message: 'Комментарий',
}

const REQUEST_TYPE = { visit: 'zapis', ask: 'vopros', call: 'zvonok', review: 'otzyv' }

export default function RequestForm({ variant = 'visit', subject: rawSubject, id, items }) {
  const { SITE } = useContent()
  const [sent, setSent] = useState(null)
  const [sending, setSending] = useState(false)
  const v = FORM_VARIANTS[variant] || FORM_VARIANTS.visit

  /* Тема бывает двух видов: цель визита из списка — её выбираем в поле, или
     товар либо акция, с которых открыли форму, — её дописываем в заявку,
     чтобы центр знал, что именно заинтересовало человека. */
  const subject = VISIT_GOALS.includes(rawSubject) ? rawSubject : undefined
  const topic = rawSubject && !subject ? rawSubject : null

  /* Заявка уходит в панель управления — владелец видит её в разделе «Заявки».
     Если панель недоступна, показываем готовый текст и способы отправить
     его вручную: сообщением или письмом. Заявка не теряется в любом случае. */
  const onSubmit = async (e) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const values = Object.fromEntries([...data.entries()].filter(([, val]) => String(val).trim()))

    const lines = [v.mailSubject || `Заявка с сайта: ${v.title.toLowerCase()}`]
    if (topic) lines.push(`Интересует: ${topic}`)
    for (const [key, value] of Object.entries(values)) {
      const label = key === 'message' && variant === 'review' ? 'Отзыв' : LABELS[key]
      if (label) lines.push(`${label}: ${value}`)
    }
    if (items) lines.push(`Выбрано: ${items}`)
    const text = lines.join('\n')

    if (panelEnabled) {
      setSending(true)
      try {
        await sendRequest({
          type: items ? 'zakaz' : REQUEST_TYPE[variant],
          name: values.name || '',
          phone: values.phone || '',
          email: values.email || '',
          preferred: '',   // дату и время центр согласовывает по телефону
          items: items || [topic && `Интересует: ${topic}`, values.subject && `Цель визита: ${values.subject}`].filter(Boolean).join('; '),
          comment: values.message || '',
          page: window.location.pathname,
        })
        setSending(false)
        setSent({ accepted: true })
        return
      } catch {
        setSending(false) // панель не ответила — уходим на запасной путь
      }
    }

    setSent({
      text,
      mail: `mailto:${SITE.email}?subject=${encodeURIComponent(lines[0])}&body=${encodeURIComponent(text)}`,
    })
  }

  if (sent?.accepted) {
    return (
      <div className="rform rform--done">
        <span className="rform__check"><Icon name="check" size={30} /></span>
        <h3>{v.doneTitle || 'Заявка принята'}</h3>
        <p>{v.doneText || `Перезвоним в рабочее время и подтвердим детали. Если нужно срочно — звоните: ${SITE.phone}.`}</p>
        <div className="rform__send">
          <a className="btn btn-ghost" href={SITE.phoneHref}><Icon name="phone" size={18} /> {SITE.phone}</a>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => setSent(null)}>Отправить ещё одну</button>
      </div>
    )
  }

  if (sent) {
    return (
      <div className="rform rform--done">
        <span className="rform__check"><Icon name="check" size={30} /></span>
        <h3>{v.readyTitle || 'Заявка готова'}</h3>
        <p>Отправьте её удобным способом — ответим в рабочее время. Или просто позвоните.</p>
        <div className="rform__send">
          <a className="btn btn-primary" href={SITE.phoneHref}>
            <Icon name="phone" size={18} /> Позвонить: {SITE.phone}
          </a>
          <a className="btn btn-ghost" href={sent.mail}>
            <Icon name="mail" size={18} /> Отправить письмом
          </a>
        </div>
        <pre className="rform__preview">{sent.text}</pre>
        <button className="btn btn-ghost btn-sm" onClick={() => setSent(null)}>Заполнить заново</button>
      </div>
    )
  }

  return (
    <form className="rform" onSubmit={onSubmit} id={id}>
      <div className="rform__row">
        <Field label="ФИО"><input type="text" name="name" required /></Field>
        <Field label="Телефон"><PhoneInput name="phone" required /></Field>
      </div>

      {variant === 'ask' && (
        <Field label="Почта, если удобнее письмом"><input type="email" name="email" placeholder="you@mail.ru" /></Field>
      )}

      {/* Дату и время не спрашиваем: центр согласовывает их по телефону,
          иначе человек ждёт подтверждения записи, которого нет. */}
      {variant === 'visit' && (
        <Field label="Цель визита">
          <select name="subject" defaultValue={subject || VISIT_GOALS[0]}>
            {VISIT_GOALS.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </Field>
      )}

      {variant !== 'call' && (
        <Field label={variant === 'ask' ? 'Вопрос' : variant === 'review' ? 'Отзыв' : 'Комментарий'}>
          <textarea name="message" rows={variant === 'visit' ? 3 : 5} required={variant === 'review'} />
        </Field>
      )}

      <label className="rform__consent">
        <input type="checkbox" required />
        <span>
          Согласен на <Link to="/consent">обработку персональных данных</Link> и принимаю <Link to="/privacy">политику конфиденциальности</Link>.
        </span>
      </label>

      <button type="submit" className="btn btn-primary btn-block" disabled={sending}>
        {sending ? 'Отправляем…' : v.submit} <Icon name="arrow" size={18} />
      </button>
    </form>
  )
}
