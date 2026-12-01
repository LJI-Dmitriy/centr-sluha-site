import { test, expect } from '@playwright/test'
import { readdirSync, statSync } from 'node:fs'
import { BRANDS, BRAND_LINKS, CATALOG as BASE_CATALOG, CATALOG_MENU, CATEGORIES, FILTERS, NEWS, PROMOS, SITE, SLIDES } from '../src/data/site.js'
import { withDetails } from '../src/data/details.js'
import { priceValue } from '../src/lib/price.js'

/* Проверки основных сценариев. Запуск: npm test
   Тесты идут по собранной версии (npm run preview), как её видит посетитель.
   Количество слайдов, акций и товаров берём из данных: центр их меняет,
   и проверка не должна ломаться от каждой новой акции. */

// каталог вместе с характеристиками — так его видят фильтры и поиск на сайте
const CATALOG = BASE_CATALOG.map(withDetails)
// модель, по которой проверяем карточку товара: первая в каталоге
const MODEL = CATALOG[0]
// пока ни у одной модели нет цены, подбор по цене на сайте спрятан
const HAS_PRICES = CATALOG.some((i) => priceValue(i.price) > 0)
const hay = (i) => [i.title, i.short, ...Object.values(i.attrs || {}), ...(i.points || []), ...(i.specs || []).map((s) => `${s.k} — ${s.v}`)].join(' ').toLowerCase()
// фильтры бренда, корпуса и особенностей отбирают только слуховые аппараты (у них есть поля аппарата)
const matching = (value) => CATALOG.filter((i) => i.attrs && hay(i).includes(value.toLowerCase()))

test.describe('Главная', () => {
  test('открывается сверху и показывает первый экран', async ({ page }) => {
    await page.goto('/')
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(0)
    await expect(page.locator('.hslider h1')).toBeVisible()
  })

  test('слайдер листается вручную и сам не перелистывается', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.hslider__dots button')).toHaveCount(SLIDES.length)

    // сам по себе слайд не меняется: человек читает столько, сколько нужно
    const title = await page.locator('.hslider h1').textContent()
    await page.waitForTimeout(2500)
    await expect(page.locator('.hslider h1')).toHaveText(title)

    // стрелка и точки переключают
    await page.locator('.hslider__arrow--next').click()
    await expect(page.locator('.hslider h1')).not.toHaveText(title)
    await page.locator('.hslider__dots button').first().click()
    await expect(page.locator('.hslider h1')).toHaveText(title)
  })

  test('карточки под слайдером открывают запись', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.offer')).toHaveCount(3)
    await page.locator('.offer').first().click()
    await expect(page.locator('.modal .rform')).toBeVisible()
  })

  test('на главной первый экран, офферы, акции и подбор — в порядке центра', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.hslider h1')).toContainText('Проверим слух')
    await expect(page.locator('.hslider .btn')).toBeVisible()
    await expect(page.locator('.offer')).toHaveCount(3)
    await expect(page.locator('.promo')).toHaveCount(3)
    await expect(page.locator('.picker .chip').first()).toBeVisible()
    await expect(page.locator('.brands__logo')).toHaveCount(BRANDS.length)
    await expect(page.locator('.ftr__col')).toHaveCount(4)
    // акции идут раньше подбора — так попросил центр
    const promoTop = (await page.locator('.promo').first().boundingBox()).y
    const pickerTop = (await page.locator('.picker').boundingBox()).y
    expect(promoTop).toBeLessThan(pickerTop)
  })

  test('из шапки можно уйти в разделы', async ({ page }) => {
    await page.goto('/')
    await page.locator('.nav__link', { hasText: 'Акции' }).click()
    await expect(page).toHaveURL(/promo/)
    await expect(page.locator('h1')).toContainText('Акции')
  })

  test('кнопка «наверх» поднимает страницу до конца', async ({ page }) => {
    // без плавной прокрутки: проверяем результат, а не длительность анимации
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/about')
    // страница приезжает отдельным куском — дожидаемся её, иначе прокрутим пустую заглушку
    await expect.poll(() => page.evaluate(() => document.body.scrollHeight), { timeout: 10000 }).toBeGreaterThan(2000)
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(600)
    const up = page.locator('.sticky-actions__up')
    await expect(up).toBeVisible()
    await up.click()
    // подъём плавный: даём ему договорить до конца
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 10000 }).toBe(0)
  })
})

test.describe('Каталог', () => {
  test('показывает двенадцать позиций с фотографиями', async ({ page }) => {
    await page.goto('/catalog')
    await expect(page.locator('.pcard')).toHaveCount(12)
    await expect(page.locator('.pcard .ph img')).toHaveCount(12)
  })

  test('страницы переключаются', async ({ page }) => {
    await page.goto('/catalog')
    await page.locator('.pager__btn', { hasText: /^2$/ }).click()
    await expect(page).toHaveURL(/page=2/)
    await expect(page.locator('.pcard').first()).toBeVisible()
  })

  test('подбор по разделу сужает выдачу', async ({ page }) => {
    const cat = CATEGORIES[CATEGORIES.length - 1]
    await page.goto('/catalog')
    await page.locator('.filters__list label', { hasText: cat.title }).click()
    await expect(page).toHaveURL(new RegExp(`cat=${cat.slug}`))
    await expect(page.locator('.catalog__bar strong')).toHaveText(String(CATALOG.filter((i) => i.category === cat.slug).length))
  })

  test('бренд, тип корпуса и особенности отбирают модели по характеристикам', async ({ page }) => {
    for (const f of FILTERS) {
      const o = f.options[0]
      await page.goto('/catalog')
      await page.locator('.filters__group', { hasText: f.title }).locator('label', { hasText: o.label }).click()
      await expect(page).toHaveURL(new RegExp(`${f.param}=`))
      await expect(page.locator('h1')).toHaveText(o.label)
      const expected = matching(o.value).length
      expect(expected, o.label).toBeGreaterThan(0)
      await expect(page.locator('.catalog__bar strong')).toHaveText(String(expected))
    }
  })

  test('меню каталога — как согласовано с центром, в подвале все бренды', async ({ page }) => {
    await page.goto('/')
    await page.locator('.nav__item--drop > .nav__link').hover()
    await expect(page.locator('.megamenu__col h4')).toHaveText(CATALOG_MENU.filter((c) => HAS_PRICES || !c.needsPrice).map((c) => c.title))
    await expect(page.locator('.megamenu__col').first().locator('a')).toHaveText(BRANDS)
    // каждый пункт меню находит хотя бы один аппарат: пустых разделов в меню нет
    for (const col of CATALOG_MENU.filter((c) => !c.needsPrice)) {
      for (const link of col.items) {
        const value = decodeURIComponent(link.to.split('=')[1])
        expect(matching(value).length, `${col.title} / ${link.label}`).toBeGreaterThan(0)
      }
    }
    const footerCatalog = page.locator('.ftr__col').filter({ has: page.locator('h4', { hasText: /^Каталог$/ }) })
    await expect(footerCatalog.locator('a')).toHaveText(BRAND_LINKS.map((b) => b.label))
  })

  test('список к примерке пополняется', async ({ page }) => {
    await page.goto('/catalog')
    await page.locator('.pcard__cart').first().click()
    await expect(page.locator('.hdr__cart-badge')).toBeVisible()
    await page.locator('.hdr__cart').click()
    await expect(page.locator('.cart__row')).toHaveCount(1)
  })

  test('счётчики разделов совпадают с товарами в каталоге', async ({ page }) => {
    await page.goto('/catalog')
    // страница каталога подгружается отдельным куском — дожидаемся списка разделов
    await expect(page.locator('.filters__group').first().locator('label')).toHaveCount(CATEGORIES.length)
    const rows = await page.locator('.filters__group').first().locator('label').evaluateAll((labels) =>
      labels.map((l) => [l.querySelector('span')?.textContent.trim(), Number(l.querySelector('small')?.textContent)]))
    expect(rows.length).toBe(CATEGORIES.length)
    for (const [title, shown] of rows) {
      const cat = CATEGORIES.find((c) => c.title === title)
      expect(shown, title).toBe(CATALOG.filter((i) => i.category === cat.slug).length)
    }
  })
})

test.describe('Карточка товара', () => {
  test('у аппарата есть условия приёма, а пустых строк «нет данных» нет', async ({ page }) => {
    // берём модель, у которой производитель сообщает не все пять полей
    const partial = CATALOG.find((i) => i.attrs && Object.keys(i.attrs).length < 5)
    await page.goto(`/catalog/${partial.slug}`)
    await expect(page.locator('.prod__meta')).toContainText('Выезд на дом')
    await expect(page.locator('.prod__points')).not.toContainText('нет данных')
    await expect(page.locator('.prod__sku')).not.toContainText('Артикул')
  })

  test('снятая с производства модель помечена «под заказ»', async ({ page }) => {
    const ordered = CATALOG.find((i) => i.stock === 'pod_zakaz')
    await page.goto(`/catalog/${ordered.slug}`)
    await expect(page.locator('.prod__sku')).toContainText('под заказ')
    // на карточке в каталоге — та же метка; по 12 моделей на странице
    const pageNo = Math.floor(CATALOG.indexOf(ordered) / 12) + 1
    await page.goto(pageNo > 1 ? `/catalog?page=${pageNo}` : '/catalog')
    await expect(page.locator('.pcard', { hasText: ordered.title }).locator('.pcard__tag--pod_zakaz')).toHaveText('Под заказ')
  })

  test('заявка с карточки помнит, какой аппарат выбран', async ({ page }) => {
    await page.route('**/items/zayavki', (route) => route.abort())
    await page.goto(`/catalog/${MODEL.slug}`)
    await page.locator('.prod__actions .btn-primary').click()
    const modal = page.locator('.modal')
    await modal.locator('input[name="name"]').fill('Анна')
    await modal.locator('input[name="phone"]').type('9138217347')
    await modal.locator('input[type="checkbox"]').check()
    await modal.locator('button[type="submit"]').click()
    await expect(modal.locator('.rform__preview')).toContainText(`Интересует: ${MODEL.title}`)
  })
})

test.describe('Формы', () => {
  test('обратный звонок просит только имя и телефон', async ({ page }) => {
    await page.goto('/contacts')
    await page.getByRole('tab', { name: 'Обратный звонок' }).click()
    await expect(page.locator('.form-card .rform__field')).toHaveCount(2)
  })

  test('телефон набирается по маске', async ({ page }) => {
    await page.goto('/contacts')
    const phone = page.locator('.form-card input[name="phone"]')
    await phone.fill('')
    await phone.type('9138217347')
    await expect(phone).toHaveValue('+7 (913) 821-73-47')
  })

  test('зарубежный номер остаётся сплошным', async ({ page }) => {
    await page.goto('/contacts')
    const phone = page.locator('.form-card input[name="phone"]')
    await phone.type('+14155552468')
    await expect(phone).toHaveValue('+14155552468')
  })

  test('заявка уходит в панель, если она подключена', async ({ page }) => {
    await page.goto('/contacts')
    await page.getByRole('tab', { name: 'Обратный звонок' }).click()
    await page.locator('.form-card input[name="name"]').fill('Иван')
    await page.locator('.form-card input[name="phone"]').type('9138217347')
    await page.locator('.form-card input[type="checkbox"]').check()
    await page.locator('.form-card button[type="submit"]').click()
    await expect(page.locator('.rform--done')).toBeVisible()
    // с панелью — «принята», без панели — готовый текст для отправки вручную
    await expect(page.locator('.rform--done h3')).toHaveText(/Заявка (принята|готова)/)
  })

  test('без панели заявку можно отправить письмом или позвонить', async ({ page }) => {
    // обрываем связь с панелью — проверяем запасной путь
    await page.route('**/items/zayavki', (route) => route.abort())
    await page.goto('/contacts')
    await page.getByRole('tab', { name: 'Обратный звонок' }).click()
    await page.locator('.form-card input[name="name"]').fill('Пётр')
    await page.locator('.form-card input[name="phone"]').type('9138217347')
    await page.locator('.form-card input[type="checkbox"]').check()
    await page.locator('.form-card button[type="submit"]').click()
    await expect(page.locator('.rform__send a').first()).toHaveAttribute('href', /^tel:/)
    await expect(page.locator('.rform__send a').nth(1)).toHaveAttribute('href', /^mailto:/)
    await expect(page.locator('.rform__preview')).toContainText('Пётр')
  })

})

test.describe('Отзывы', () => {
  test('внизу главной можно оставить отзыв', async ({ page }) => {
    await page.route('**/items/zayavki', (route) => route.abort())
    await page.goto('/')
    const band = page.locator('.band', { hasText: 'Оставьте отзыв' })
    // блок — последний перед подвалом
    await expect(page.locator('#main section').last()).toContainText('Оставьте отзыв')
    await band.getByRole('button', { name: /Оставить отзыв/ }).click()
    const modal = page.locator('.modal')
    await expect(modal.locator('h3').first()).toHaveText('Оставить отзыв')
    await modal.locator('input[name="name"]').fill('Мария')
    await modal.locator('input[name="phone"]').type('9138217347')
    await modal.locator('textarea[name="message"]').fill('Подобрали аппарат за один приём')
    await modal.locator('input[type="checkbox"]').check()
    await modal.locator('button[type="submit"]').click()
    // без панели — готовый текст отзыва, чтобы отправить его письмом
    await expect(modal.locator('.rform__preview')).toContainText('Отзыв с сайта')
    await expect(modal.locator('.rform__preview')).toContainText('Отзыв: Подобрали аппарат')
  })

  test('во вкладках «Контактов» отзыва нет — только три формы', async ({ page }) => {
    await page.goto('/contacts')
    await expect(page.locator('.form-tabs [role="tab"]')).toHaveCount(3)
    await expect(page.locator('.req', { hasText: 'Отзывы' }).getByRole('button', { name: /Оставить отзыв/ })).toBeVisible()
  })
})

test.describe('Акции', () => {
  test('на главной три предложения и переход в раздел', async ({ page }) => {
    await page.goto('/')
    const cards = page.locator('.promo')
    await expect(cards).toHaveCount(3)
    await page.getByRole('link', { name: /Показать все акции/ }).click()
    await expect(page).toHaveURL(/promo/)
    await expect(page.locator('.promo')).toHaveCount(PROMOS.length)
  })

  test('у акции своя страница с текстом и формой записи', async ({ page }) => {
    await page.goto('/promo/elektronnyy-sertifikat')
    await expect(page.locator('h1')).toContainText('электронному сертификату')
    await expect(page.locator('.prose')).toContainText('ИПРА')
    await expect(page.locator('.prose__list li').first()).toBeVisible()
    await expect(page.locator('.form-card .rform')).toBeVisible()
    // в разделе акций пункты отмечены точками, галочек нет — так просил центр
    await expect(page.locator('.prose__list svg, .form-split__list svg')).toHaveCount(0)
    await page.goto('/promo')
    await expect(page.locator('.form-split__list svg')).toHaveCount(0)
  })

  test('у выезда на дом есть сноска с условиями', async ({ page }) => {
    await page.goto('/promo/vyezd-na-dom')
    await expect(page.locator('.prose__note')).toContainText('25 000')
  })
})

test.describe('Форма записи', () => {
  test('спрашивает ФИО, телефон и цель визита — без даты и времени', async ({ page }) => {
    await page.goto('/contacts')
    await expect(page.locator('.form-card .rform__field')).toHaveCount(4)
    await expect(page.locator('.form-card input[name="date"]')).toHaveCount(0)
    await expect(page.locator('.form-card input[name="time"]')).toHaveCount(0)
    await expect(page.locator('.form-card .rform__field span').first()).toHaveText('ФИО')

    // цели визита — список от центра, без цен и без примерки моделей
    const goals = await page.locator('.form-card select[name="subject"] option').allTextContents()
    expect(goals).toEqual([
      'Консультация и тест слуха',
      'Выезд на дом',
      'Покупка по электронному сертификату СФР',
      'Индивидуальные вкладыши',
      'Настройка аппарата',
      'Чистка и профилактика',
      'Другое',
    ])
  })
})

test.describe('Поиск и подбор', () => {
  test('поиск в шапке находит модель', async ({ page }) => {
    await page.goto('/')
    await page.locator('.hdr__search input').fill('руна')
    await page.locator('.hdr__search input').press('Enter')
    await expect(page).toHaveURL(/q=/)
    // адрес меняется раньше, чем перерисуется список, — ждём именно выдачу
    await expect.poll(async () => {
      const titles = await page.locator('.pcard h3').allTextContents()
      return titles.length > 0 && titles.every((t) => /руна/i.test(t))
    }, { timeout: 10000 }).toBe(true)
  })

  test('пока цен нет, подбор и сортировка по цене не показываются', async ({ page }) => {
    test.skip(HAS_PRICES, 'у моделей уже есть цены — работают проверки ниже')
    await page.goto('/catalog')
    await expect(page.locator('.filters__price')).toHaveCount(0)
    expect(await page.locator('.catalog__sort option').allTextContents()).not.toContain('Сначала дешевле')
    await expect(page.locator('.pcard__price strong').first()).toHaveText('Цена по запросу')
    // в меню каталога нет колонки «Стоимость»: её ссылки вели бы в пустой список
    await expect(page.locator('.megamenu__col h4', { hasText: 'Стоимость' })).toHaveCount(0)
  })

  /* У позиций без цены стоит «Цена по запросу» — в сравнении сумм они не участвуют */
  const sums = async (page) => (await page.locator('.pcard__price strong').allTextContents())
    .filter((t) => /\d/.test(t))
    .map((t) => Number(t.replace(/\D/g, '')))

  test('сортировка меняет порядок', async ({ page }) => {
    test.skip(!HAS_PRICES, 'цен пока нет — сортировка по цене спрятана')
    await page.goto('/catalog?sort=cheap')
    const prices = await sums(page)
    expect(prices.every((n, i) => i === 0 || prices[i - 1] <= n)).toBe(true)
  })

  test('фильтр по цене отсекает дешёвые модели и позиции без цены', async ({ page }) => {
    test.skip(!HAS_PRICES, 'цен пока нет — подбор по цене спрятан')
    await page.goto('/catalog')
    const from = page.locator('.filters__price input').first()
    await from.fill('50000')
    await from.press('Enter')
    await expect(page).toHaveURL(/from=50000/)
    const prices = await sums(page)
    expect(prices.every((n) => n >= 50000)).toBe(true)
    // «Цена по запросу» в подбор по цене не попадает: иначе человек увидел бы её в «от 50 000»
    const asked = await page.locator('.pcard__price strong', { hasText: 'по запросу' }).count()
    expect(asked).toBe(0)
  })
})

test.describe('Информация', () => {
  test('листание появляется, когда материалов больше страницы', async ({ page }) => {
    await page.goto('/news')
    const first = await page.locator('.ncard h3, .nlead h2').allTextContents()
    const next = page.locator('.pager__btn', { hasText: '2' })
    // материалы центр добавляет сам: пока их на одну страницу, листалки нет
    if (!(await next.count())) {
      expect(first.length).toBeGreaterThan(0)
      return
    }
    await next.click()
    await expect(page).toHaveURL(/page=2/)
    const second = await page.locator('.ncard h3, .nlead h2').allTextContents()
    expect(second.length).toBeGreaterThan(0)
    expect(second[0]).not.toBe(first[0])
  })

  test('статья выводит все свои абзацы и ничего чужого', async ({ page }) => {
    const post = NEWS[0]
    await page.goto(`/news/${post.slug}`)
    await expect(page.locator('.prose p')).toHaveCount(post.body.length)
    await expect(page.locator('.prose')).not.toContainText('Профсоюзной')
  })
})

test.describe('Карта и адреса', () => {
  test('карта подключается с координатами центра', async ({ page }) => {
    await page.goto('/contacts')
    await page.locator('.ymap').scrollIntoViewIfNeeded()
    const [lat, lon] = SITE.coords
    await expect(page.locator('.ymap iframe')).toHaveAttribute('src', new RegExp(`ll=${lon},${lat}`.replace(/\./g, '\\.')))
    await expect(page.locator('.ymap__hit')).toHaveAttribute('href', /yandex\.ru\/maps/)
  })

  test('на контактах — телефон, адрес, почта и график центра', async ({ page }) => {
    await page.goto('/contacts')
    await expect(page.locator('.cline').first()).toContainText(SITE.phone)
    await expect(page.locator('.cline a').first()).toHaveAttribute('href', SITE.phoneHref)
    await expect(page.locator('#main')).toContainText(SITE.address)
    await expect(page.locator('#main')).toContainText(SITE.email)
    await expect(page.locator('.sched')).toContainText('11:00 – 16:00')
    await expect(page.locator('.sched')).toContainText('выходной')
  })

  test('карта разворачивается и закрывается', async ({ page }) => {
    await page.goto('/contacts')
    await page.locator('.ymap').scrollIntoViewIfNeeded()
    await page.locator('.ymap__zoom').click()
    await expect(page.locator('.ymap-full__box')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.ymap-full')).toHaveCount(0)
  })
})

test.describe('Страницы и мета', () => {
  const pages = [
    ['/', 'Точка слуха'],
    ['/catalog', 'Слуховые аппараты'],
    [`/catalog/${MODEL.slug}`, MODEL.title],
    ['/promo', 'Акции'],
    ['/locations', 'Адреса центров'],
    ['/news', 'Новости'],
    ['/contacts', 'Контакты'],
    ['/about', 'О центре'],
    ['/privacy', 'Политика'],
  ]

  for (const [path, expected] of pages) {
    test(`${path} — свой заголовок и превью`, async ({ page }) => {
      await page.goto(path)
      await expect(page).toHaveTitle(new RegExp(expected))
      await expect(page.locator('h1')).toHaveCount(1)
      const og = await page.locator('meta[property="og:image"]').getAttribute('content')
      expect(og).toContain('og.png')
    })
  }

  test('адрес страницы в превью — этого сайта, а не прежнего', async ({ page }) => {
    await page.goto(`/catalog/${MODEL.slug}`)
    // превью отдаёт адрес без «/» через главную, и адрес страницы ставит уже приложение — ждём его
    const og = page.locator('meta[property="og:url"]')
    await expect(og).toHaveAttribute('content', new RegExp(`/catalog/${MODEL.slug}$`))
    expect(await og.getAttribute('content')).not.toContain('froghoppingamongtulips')
  })

  test('несуществующий адрес показывает 404', async ({ page }) => {
    await page.goto('/takoy-stranicy-net')
    await expect(page.locator('.nf__code')).toBeVisible()
  })
})

test.describe('Кнопка «наверх»', () => {
  test('одна круглая кнопка внизу справа, без дублей записи', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 })
    await page.goto('/about')
    // в колонке остаётся ровно одна кнопка — «наверх»
    await expect(page.locator('.sticky-actions button')).toHaveCount(1)
    await page.evaluate(() => window.scrollTo(0, 3000))
    await expect(page.locator('.sticky-actions__up')).toHaveClass(/is-visible/)
  })
})

test.describe('Мобильная версия', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('ничего не вылезает за экран', async ({ page }) => {
    for (const path of ['/', '/catalog', `/catalog/${MODEL.slug}`, '/contacts', '/news']) {
      await page.goto(path)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `горизонтальная прокрутка на ${path}`).toBe(0)
    }
  })

  test('нижняя панель с телефоном и записью на месте', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.mbar__call')).toBeVisible()
    await expect(page.locator('.mbar__book')).toBeVisible()
  })

  test('меню короткое, разделы каталога под стрелкой', async ({ page }) => {
    await page.goto('/')
    await page.locator('.burger').tap()
    await expect(page.locator('.megamenu')).toBeHidden()
    await page.locator('.nav__more').tap()
    await expect(page.locator('.megamenu')).toBeVisible()
  })

  test('карточка каталога компактная', async ({ page }) => {
    await page.goto('/catalog')
    const h = await page.locator('.pcard').first().evaluate((el) => el.getBoundingClientRect().height)
    expect(h).toBeLessThan(220)
  })
})

test.describe('Доступность', () => {
  test('у картинок есть подписи, у полей — метки', async ({ page }) => {
    await page.goto('/catalog')
    const bad = await page.evaluate(() => ({
      img: [...document.querySelectorAll('img')].filter((i) => !i.getAttribute('alt')).length,
      fields: [...document.querySelectorAll('input, select, textarea')].filter((i) => !i.labels?.length && !i.getAttribute('aria-label')).length,
    }))
    expect(bad.img).toBe(0)
    expect(bad.fields).toBe(0)
  })

  test('есть ссылка «к содержимому» и обводка фокуса', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.skip')).toHaveCount(1)
    const outline = await page.evaluate(() => {
      const el = document.querySelector('.btn-primary')
      el.focus()
      return getComputedStyle(el).outlineWidth
    })
    expect(outline).not.toBe('0px')
  })
})

test.describe('Скорость и выдача', () => {
  test('страницы отдаются готовым HTML: робот видит текст без скриптов', async ({ browser }) => {
    // выключаем скрипты — остаётся то, что увидит поисковый робот и превью ссылки
    const ctx = await browser.newContext({ javaScriptEnabled: false })
    const page = await ctx.newPage()
    // со слешем на конце: так адрес папки со страницей выглядит на хостинге
    await page.goto(`/catalog/${MODEL.slug}/`)
    await expect(page).toHaveTitle(new RegExp(MODEL.title))
    await expect(page.locator('h1')).toContainText(MODEL.title)
    await page.goto('/about/')
    await expect(page.locator('#main')).toContainText('тест слуха')
    // блоки ниже первого экрана должны быть видны, а не прозрачны
    await expect(page.locator('.adv__item').first()).toBeVisible()
    await ctx.close()
  })

  test('шрифт лежит в проекте: за ним не ходят к Google', async ({ page }) => {
    const outside = []
    page.on('request', (r) => {
      const host = new URL(r.url()).host
      // карта и панель — свои по договорённости, остальное чужое
      if (/google|gstatic|cdn|unpkg|jsdelivr|typekit/.test(host)) outside.push(host)
    })
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    expect(outside).toEqual([])
    // шрифт приезжает со своего сервера
    const fonts = await page.evaluate(() =>
      performance.getEntriesByType('resource').filter((r) => r.name.includes('montserrat')).map((r) => r.name))
    expect(fonts.length).toBeGreaterThan(0)
    expect(fonts.every((u) => u.includes('localhost'))).toBe(true)
  })

  test('страницы собраны отдельными кусками, а не одним файлом', async () => {
    const files = readdirSync('dist/assets').filter((f) => f.endsWith('.js'))
    // у каждой страницы свой файл: человек скачивает только то, что открыл
    expect(files.length).toBeGreaterThan(5)
    expect(files.some((f) => f.startsWith('Catalog-'))).toBe(true)
    const main = files.find((f) => f.startsWith('index-'))
    const weight = statSync(`dist/assets/${main}`).size
    expect(weight, 'вес основного файла').toBeLessThan(260 * 1024)
  })
})

test.describe('Появление блоков', () => {
  test('при прокрутке главной проявляются все блоки, пустых мест не остаётся', async ({ page }) => {
    await page.goto('/')
    for (let i = 0; i < 60; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(50) }
    await page.waitForTimeout(600)
    const hidden = await page.$$eval('.reveal', (els) =>
      els.filter((e) => !e.classList.contains('in')).map((e) => e.innerText.slice(0, 30)))
    expect(hidden).toEqual([])
  })
})

test.describe('Телефон: размер кнопок', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('по кнопкам и ссылкам можно попасть пальцем', async ({ page }) => {
    for (const path of ['/', '/catalog', '/contacts']) {
      await page.goto(path)
      const small = await page.$$eval('a, button, select', (els) =>
        els.filter((el) => {
          const r = el.getBoundingClientRect()
          if (!r.width || getComputedStyle(el).visibility === 'hidden') return false
          // названия товаров — обычный текст в строке, их не считаем
          if (el.closest('.pcard__body h3') || el.closest('.crumbs') || el.closest('.rform__consent')) return false
          return r.height < 38
        }).map((el) => {
          const r = el.getBoundingClientRect()
          return `${el.tagName}.${(el.className.baseVal ?? el.className ?? '').toString().split(' ')[0]} ${Math.round(r.width)}x${Math.round(r.height)} «${(el.innerText || '').slice(0, 20)}»`
        }))
      expect(small, `мелкие кнопки на ${path}`).toEqual([])
    }
  })
})
