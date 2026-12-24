// E2E-проверка lightbox скриншотов на лендинге BloodSnake в Chromium (Playwright).
//
// Что проверяется:
//  - клик по каждому скриншоту открывает модальное окно (role=dialog, aria-modal),
//    не открывая новую вкладку и не уводя со страницы; изображение, подпись и
//    счётчик соответствуют выбранному скриншоту;
//  - изображение вписывается во вьюпорт (object-fit: contain), кнопки не меньше
//    40×40 px, вёрстка фона не прыгает, прокрутка страницы заблокирована;
//  - крестик, клик по фону и Esc закрывают модалку, фокус возвращается на ссылку;
//  - стрелки (клавиши и кнопки) переключают скриншоты по кругу;
//  - Tab/Shift+Tab не выпускают фокус из модалки;
//  - без JS ссылки по-прежнему открывают файл изображения;
//  - встроенная игра в iframe работает после закрытия модалки, прокрутки в iframe нет;
//  - ошибок консоли, 404 и внешних запросов нет.
//
// Запуск (из корня репозитория, нужен Playwright с Chromium):
//   cd docs && python3 -m http.server 8000        # в отдельном терминале
//   BASE_URL=http://127.0.0.1:8000/ node web/check-lightbox.mjs
// Скриншоты с открытой модалкой:
//   CHECK_SHOT_DESKTOP=docs/research/web-lightbox-desktop.png \
//   CHECK_SHOT_MOBILE=docs/research/web-lightbox-mobile.png ...
// Обновить полные скриншоты лендинга:
//   CHECK_LANDING_DESKTOP=docs/research/web-landing-desktop.png \
//   CHECK_LANDING_MOBILE=docs/research/web-landing-mobile.png ...

import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8000/'
const PLAYWRIGHT = process.env.PLAYWRIGHT_MODULE || 'playwright'
const { chromium } = await import(PLAYWRIGHT)
const ORIGIN = new URL(BASE).origin
const say = (s) => console.log(s)

const initAudio = () => {
  const stats = { contexts: 0, osc: 0, freqs: [] }
  window.__audio = stats
  const Orig = window.AudioContext
  if (!Orig) return
  const Wrapped = function (...args) {
    const ctx = new Orig(...args)
    stats.contexts++
    return ctx
  }
  Wrapped.prototype = Orig.prototype
  window.AudioContext = Wrapped
  const origCreate = Orig.prototype.createOscillator
  Orig.prototype.createOscillator = function () {
    const osc = origCreate.call(this)
    const setVal = osc.frequency.setValueAtTime.bind(osc.frequency)
    osc.frequency.setValueAtTime = (v, t) => { stats.freqs.push(v); return setVal(v, t) }
    const start = osc.start.bind(osc)
    osc.start = (w) => { stats.osc++; return start(w) }
    return osc
  }
}

const getScroll = (target) => target.evaluate(() => ({
  scrollW: document.documentElement.scrollWidth,
  clientW: document.documentElement.clientWidth,
  scrollH: document.documentElement.scrollHeight,
  clientH: document.documentElement.clientHeight,
}))

const browser = await chromium.launch({ headless: true })
const errors = []
const badResponses = []
const externalRequests = []
const popups = []

const track = (page) => {
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('popup', (p) => popups.push(p.url()))
  page.on('request', (r) => {
    const url = r.url()
    if (!/^https?:/i.test(url)) return
    if (new URL(url).origin !== ORIGIN) externalRequests.push(url)
  })
  page.on('response', (r) => {
    if (r.status() >= 400) badResponses.push(r.status() + ' ' + r.url())
  })
  return page
}

const readDialog = (page) => page.evaluate(() => {
  const dialog = document.getElementById('lightbox')
  const img = document.getElementById('lightbox-img')
  const caption = document.getElementById('lightbox-caption')
  const counter = document.getElementById('lightbox-counter')
  const close = document.getElementById('lightbox-close')
  const prev = document.getElementById('lightbox-prev')
  const next = document.getElementById('lightbox-next')
  const rect = (el) => {
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
  }
  const htmlStyle = getComputedStyle(document.documentElement)
  const bodyStyle = getComputedStyle(document.body)
  const active = document.activeElement
  const labelledBy = dialog.getAttribute('aria-labelledby')
  const label = labelledBy ? document.getElementById(labelledBy) : null
  return {
    hidden: dialog.hidden,
    display: getComputedStyle(dialog).display,
    role: dialog.getAttribute('role'),
    ariaModal: dialog.getAttribute('aria-modal'),
    labelText: label ? label.textContent : '',
    imgSrcAttr: img.getAttribute('src'),
    imgAlt: img.alt,
    imgComplete: img.complete,
    naturalW: img.naturalWidth,
    naturalH: img.naturalHeight,
    objectFit: getComputedStyle(img).objectFit,
    imgRect: rect(img),
    caption: caption.textContent,
    captionRect: rect(caption),
    captionFontSize: parseFloat(getComputedStyle(caption).fontSize),
    counter: counter.textContent,
    closeRect: rect(close),
    prevRect: rect(prev),
    nextRect: rect(next),
    activeId: active ? active.id : '',
    activeTag: active ? active.tagName : '',
    focusInside: dialog.contains(active),
    htmlOverflowX: htmlStyle.overflowX,
    htmlOverflowY: htmlStyle.overflowY,
    bodyOverflowX: bodyStyle.overflowX,
    bodyOverflowY: bodyStyle.overflowY,
    scrollY: window.scrollY,
    scrollX: window.scrollX,
  }
})

const checkClosed = async (page, index) => {
  const state = await page.evaluate((i) => {
    const dialog = document.getElementById('lightbox')
    const link = document.querySelectorAll('#screenshots .shots .shot a')[i]
    const htmlStyle = getComputedStyle(document.documentElement)
    const bodyStyle = getComputedStyle(document.body)
    return {
      hidden: dialog.hidden,
      display: getComputedStyle(dialog).display,
      focusOnLink: document.activeElement === link,
      activeTag: document.activeElement ? document.activeElement.tagName : '',
      htmlOverflowY: htmlStyle.overflowY,
      bodyOverflowY: bodyStyle.overflowY,
      bodyPaddingRight: document.body.style.paddingRight,
      scrollY: window.scrollY,
    }
  }, index)
  assert.equal(state.hidden, true, 'Модалка не скрыта после закрытия')
  assert.equal(state.display, 'none', 'Модалка всё ещё видна (display=' + state.display + ')')
  assert.equal(state.focusOnLink, true,
    'Фокус не вернулся на скриншот #' + index + ' (active=' + state.activeTag + ')')
  assert.notEqual(state.htmlOverflowY, 'hidden', 'Прокрутка html не разблокирована')
  assert.notEqual(state.bodyOverflowY, 'hidden', 'Прокрутка body не разблокирована')
  assert.equal(state.bodyPaddingRight, '', 'Не снят padding-right компенсации скроллбара')
  return state
}

const checkViewport = async (browser, label, viewport) => {
  say(`=== ${label} ${viewport.width}x${viewport.height} ===`)
  const context = await browser.newContext({ viewport })
  const page = track(await context.newPage())
  context.on('page', (p) => { if (p !== page) popups.push(p.url() || 'new-page') })
  await page.addInitScript(initAudio)
  await page.goto(BASE, { waitUntil: 'networkidle' })

  // Ссылки галереи: без target="_blank", href ведут на файлы изображений.
  assert.equal(await page.locator('#screenshots a[target]').count(), 0,
    'У ссылок галереи есть target (откроют новую вкладку)')
  const items = await page.$$eval('#screenshots .shots .shot', (figures) => figures.map((figure) => {
    const link = figure.querySelector('a[href]')
    const img = figure.querySelector('img')
    return {
      href: link ? link.getAttribute('href') : '',
      src: img ? img.getAttribute('src') : '',
      alt: img ? img.alt : '',
      caption: figure.querySelector('figcaption')
        ? figure.querySelector('figcaption').textContent.replace(/\s+/g, ' ').trim()
        : '',
    }
  }))
  assert.equal(items.length, 4, 'Ожидались 4 скриншота в галерее')
  for (const item of items) {
    assert(item.href.endsWith('.png') && item.src === item.href, 'Ссылка и картинка скриншота не совпадают')
    assert(item.caption.length > 0 && item.alt.length > 0, 'Пустая подпись или alt у скриншота')
  }
  const initial = await readDialog(page)
  assert.equal(initial.hidden, true, 'Модалка видна до клика')
  assert.equal(initial.display, 'none', 'Модалка не скрыта атрибутом hidden (перекрыто CSS)')
  const initialStyles = await page.evaluate(() => ({
    htmlOverflowY: getComputedStyle(document.documentElement).overflowY,
    bodyOverflowY: getComputedStyle(document.body).overflowY,
    bodyPaddingRight: document.body.style.paddingRight,
  }))

  const links = page.locator('#screenshots .shots .shot a')

  // 1. Каждый скриншот: клик открывает модалку с нужным содержимым.
  for (let i = 0; i < items.length; i++) {
    const link = links.nth(i)
    await link.scrollIntoViewIfNeeded()
    const before = await page.evaluate(() => {
      const r = document.querySelector('.hero h1').getBoundingClientRect()
      return {
        scrollY: window.scrollY,
        h1: { left: r.left, top: r.top, width: r.width, height: r.height },
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }
    })
    await link.click()
    await page.waitForTimeout(80)
    const d = await readDialog(page)
    assert.equal(d.hidden, false, `Скриншот #${i}: модалка не открылась`)
    assert.notEqual(d.display, 'none', `Скриншот #${i}: модалка скрыта CSS`)
    assert.equal(d.role, 'dialog', 'role не dialog')
    assert.equal(d.ariaModal, 'true', 'aria-modal не true')
    assert.equal(d.labelText, items[i].caption, 'aria-labelledby не указывает на подпись')
    assert.equal(d.imgSrcAttr, items[i].href, `Скриншот #${i}: неверный src в модалке`)
    assert.equal(d.imgAlt, items[i].alt, `Скриншот #${i}: alt не совпадает с галереей`)
    assert.equal(d.imgComplete, true, 'Изображение в модалке не загружено')
    assert.equal(d.naturalW, 640, 'Ширина изображения не 640')
    assert.equal(d.naturalH, 480, 'Высота изображения не 480')
    assert.equal(d.objectFit, 'contain', 'У изображения нет object-fit: contain')
    assert.equal(d.caption, items[i].caption, `Скриншот #${i}: неверная подпись в модалке`)
    assert.equal(d.counter, `${i + 1} / 4`, `Скриншот #${i}: неверный счётчик`)
    assert.equal(d.focusInside, true, 'Фокус не внутри модалки после открытия')
    assert.equal(d.activeId, 'lightbox-close', 'Фокус не на кнопке закрытия')
    assert.equal(d.htmlOverflowY, 'hidden', 'html не заблокирован от прокрутки')
    assert.equal(d.bodyOverflowY, 'hidden', 'body не заблокирован от прокрутки')
    assert.equal(d.scrollY, before.scrollY, 'Прокрутка изменилась при открытии модалки')
    assert.equal(d.scrollX, 0, 'Горизонтальная прокрутка при открытии')

    // Изображение вписано во вьюпорт, пропорции 4:3 не искажены.
    const eps = 0.75
    assert(d.imgRect.x >= -eps && d.imgRect.y >= -eps &&
      d.imgRect.right <= viewport.width + eps && d.imgRect.bottom <= viewport.height + eps,
      `Изображение #${i} выходит за вьюпорт: ` + JSON.stringify(d.imgRect))
    const ratio = d.imgRect.width / d.imgRect.height
    assert(Math.abs(ratio - 4 / 3) < 0.04, 'Искажены пропорции изображения: ' + ratio)
    assert(d.imgRect.width >= (viewport.width < 500 ? 280 : 600),
      'Изображение слишком маленькое: ' + d.imgRect.width)
    assert(d.imgRect.bottom <= d.captionRect.top + 1, 'Подпись перекрывает изображение')
    assert(d.captionRect.bottom <= viewport.height &&
      d.captionFontSize >= 12, 'Подпись не читается / не влезает')

    // Кнопки не меньше 40×40 и внутри вьюпорта.
    for (const [name, r] of [['close', d.closeRect], ['prev', d.prevRect], ['next', d.nextRect]]) {
      assert(r.width >= 40 && r.height >= 40,
        `Кнопка ${name} слишком маленькая: ${r.width}x${r.height}`)
      assert(r.left >= 0 && r.top >= 0 && r.right <= viewport.width && r.bottom <= viewport.height,
        `Кнопка ${name} вне вьюпорта: ` + JSON.stringify(r))
    }
    assert(d.captionRect.bottom <= Math.min(d.prevRect.top, d.nextRect.top) + 1,
      'Подпись перекрывает кнопки навигации')

    // Вёрстка фона не прыгнула (компенсация полосы прокрутки).
    const during = await page.evaluate(() => {
      const r = document.querySelector('.hero h1').getBoundingClientRect()
      return {
        h1: { left: r.left, top: r.top, width: r.width, height: r.height },
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }
    })
    for (const key of ['left', 'top', 'width', 'height']) {
      assert(Math.abs(during.h1[key] - before.h1[key]) < 0.5,
        `Сдвиг вёрстки при открытии (#${i}, ${key}): ${before.h1[key]} -> ${during.h1[key]}`)
    }
    assert(during.scrollW <= during.clientW, 'Горизонтальная прокрутка страницы')

    // Прокрутка колесом под модалкой не работает.
    await page.mouse.move(viewport.width / 2, viewport.height / 2)
    await page.mouse.wheel(0, 700)
    await page.waitForTimeout(150)
    const afterWheel = await page.evaluate(() => window.scrollY)
    assert.equal(afterWheel, before.scrollY, `Прокрутка страницы под модалкой (#${i})`)

    // Esc закрывает и возвращает фокус на ссылку.
    await page.keyboard.press('Escape')
    await page.waitForTimeout(60)
    const closed = await checkClosed(page, i)
    assert.equal(closed.scrollY, before.scrollY, 'Позиция прокрутки потеряна после закрытия')
  }
  say('клик по всем 4 скриншотам: модалка, подпись, счётчик, фокус, блокировка скролла, Esc — OK')

  // 2. Закрытие крестиком, кликом по фону; клик по изображению не закрывает.
  await links.nth(0).scrollIntoViewIfNeeded()
  await links.nth(0).click()
  await page.waitForTimeout(60)
  assert.equal((await readDialog(page)).hidden, false)
  await page.locator('#lightbox-img').click()
  assert.equal((await readDialog(page)).hidden, false, 'Клик по изображению закрыл модалку')
  await page.locator('#lightbox-close').click()
  await page.waitForTimeout(60)
  await checkClosed(page, 0)

  await links.nth(0).click()
  await page.waitForTimeout(60)
  assert.equal((await readDialog(page)).hidden, false)
  await page.mouse.click(5, 5) // уголок оверлея — фон вне изображения и кнопок
  await page.waitForTimeout(60)
  const closedByBackdrop = await checkClosed(page, 0)
  assert.equal(closedByBackdrop.bodyPaddingRight, '')
  say('закрытие крестиком и кликом по фону, фокус возвращается на ссылку — OK')

  // 3. Переключение стрелками клавиатуры и кнопками по кругу.
  await links.nth(0).click()
  await page.waitForTimeout(60)
  const expectSlide = async (index) => {
    const d = await readDialog(page)
    assert.equal(d.counter, `${index + 1} / 4`, 'Неверный счётчик после переключения')
    assert.equal(d.imgSrcAttr, items[index].href, 'Неверный src после переключения')
    assert.equal(d.caption, items[index].caption, 'Неверная подпись после переключения')
    assert.equal(d.focusInside, true, 'Фокус вышел из модалки при переключении')
    assert.equal(d.hidden, false, 'Модалка закрылась при переключении')
  }
  await expectSlide(0)
  await page.keyboard.press('ArrowRight'); await expectSlide(1)
  await page.keyboard.press('ArrowRight'); await expectSlide(2)
  await page.keyboard.press('ArrowLeft'); await expectSlide(1)
  await page.keyboard.press('ArrowLeft'); await expectSlide(0)
  await page.keyboard.press('ArrowLeft'); await expectSlide(3) // по кругу назад
  await page.keyboard.press('ArrowRight'); await expectSlide(0) // по кругу вперёд
  await page.locator('#lightbox-next').click(); await page.waitForTimeout(40); await expectSlide(1)
  await page.locator('#lightbox-prev').click(); await page.waitForTimeout(40); await expectSlide(0)
  say('ArrowLeft/ArrowRight и кнопки ‹ › переключают по кругу — OK')

  // 4. Focus trap: Tab и Shift+Tab не выпускают фокус из модалки.
  const activeId = () => page.evaluate(() => document.activeElement ? document.activeElement.id : '')
  await page.locator('#lightbox-close').focus()
  assert.equal(await activeId(), 'lightbox-close')
  await page.keyboard.press('Tab'); assert.equal(await activeId(), 'lightbox-prev')
  await page.keyboard.press('Tab'); assert.equal(await activeId(), 'lightbox-next')
  await page.keyboard.press('Tab'); assert.equal(await activeId(), 'lightbox-close')
  await page.keyboard.press('Shift+Tab'); assert.equal(await activeId(), 'lightbox-next')
  await page.keyboard.press('Shift+Tab'); assert.equal(await activeId(), 'lightbox-prev')
  await page.keyboard.press('Shift+Tab'); assert.equal(await activeId(), 'lightbox-close')
  assert.equal((await readDialog(page)).focusInside, true)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(60)
  await checkClosed(page, 0)
  say('focus trap (Tab / Shift+Tab) внутри модалки — OK')

  // 5. Открытие с клавиатуры (Enter на ссылке).
  await links.nth(1).focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(60)
  const viaKeyboard = await readDialog(page)
  assert.equal(viaKeyboard.hidden, false, 'Enter на ссылке не открыл модалку')
  assert.equal(viaKeyboard.counter, '2 / 4')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(60)
  await checkClosed(page, 1)
  say('открытие с клавиатуры (Enter) и возврат фокуса — OK')

  // 6. Встроенная игра в iframe после работы с модалкой.
  const frameEl = page.locator('.game-frame iframe')
  await frameEl.waitFor()
  const frame = await (await frameEl.elementHandle()).contentFrame()
  await frame.waitForSelector('#surface')
  const frameScroll = await getScroll(frame)
  const landingScroll = await getScroll(page)
  assert(frameScroll.scrollW <= frameScroll.clientW && frameScroll.scrollH <= frameScroll.clientH,
    'В iframe появилась прокрутка: ' + JSON.stringify(frameScroll))
  assert(landingScroll.scrollW <= landingScroll.clientW, 'Горизонтальная прокрутка лендинга')
  assert.equal((await frame.evaluate(() => window.__audio.contexts)), 0, 'AudioContext создан до жеста в игре')
  await frame.locator('#surface').click()
  await page.waitForTimeout(150)
  let a = await frame.evaluate(() => JSON.parse(JSON.stringify(window.__audio)))
  assert.equal(a.contexts, 1, 'Клик по игре не создал AudioContext')
  await frame.locator('#surface').press('ArrowRight')
  await page.waitForTimeout(80)
  let b = await frame.evaluate(() => JSON.parse(JSON.stringify(window.__audio)))
  assert.equal(b.osc - a.osc, 1, 'ArrowRight в меню игры не сработал')
  assert.deepEqual(b.freqs.slice(a.freqs.length), [660])
  await frame.locator('#surface').press('ArrowLeft')
  await page.waitForTimeout(80)
  let c = await frame.evaluate(() => JSON.parse(JSON.stringify(window.__audio)))
  assert.equal(c.osc - b.osc, 1, 'ArrowLeft в меню игры не сработал')
  assert.deepEqual(c.freqs.slice(b.freqs.length), [660])
  await frame.locator('#surface').press('Enter')
  await page.waitForTimeout(80)
  let d = await frame.evaluate(() => JSON.parse(JSON.stringify(window.__audio)))
  assert.equal(d.osc - c.osc, 1, 'Enter (старт игры) не сработал')
  assert.deepEqual(d.freqs.slice(c.freqs.length), [880])
  await frame.locator('#surface').press('Space')
  await page.waitForTimeout(80)
  let e = await frame.evaluate(() => JSON.parse(JSON.stringify(window.__audio)))
  assert.equal(e.osc - d.osc, 1, 'Space (пауза) не сработал')
  assert.deepEqual(e.freqs.slice(d.freqs.length), [440])
  await frame.locator('#surface').press('Space')
  await page.waitForTimeout(80)
  let f = await frame.evaluate(() => JSON.parse(JSON.stringify(window.__audio)))
  assert.equal(f.osc - e.osc, 1, 'Space (продолжение) не сработал')
  assert.deepEqual(f.freqs.slice(e.freqs.length), [660])
  await frame.locator('#surface').press('Escape')
  await page.waitForTimeout(120)
  assert(await frame.locator('#error').evaluate((el) => el.hidden), 'В игре показана ошибка')
  const frameScrollAfter = await getScroll(frame)
  assert(frameScrollAfter.scrollW <= frameScrollAfter.clientW &&
    frameScrollAfter.scrollH <= frameScrollAfter.clientH,
    'В iframe появилась прокрутка после игры: ' + JSON.stringify(frameScrollAfter))
  assert.equal((await readDialog(page)).hidden, true, 'Модалка открылась от клавиш игры')
  say('игра в iframe после модалки: ArrowRight/Enter/Space/Escape работают, прокрутки в iframe нет — OK')

  // 7. Полные скриншоты лендинга (если запрошены).
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(150)
  const landingPath = viewport.width < 500
    ? process.env.CHECK_LANDING_MOBILE
    : process.env.CHECK_LANDING_DESKTOP
  if (landingPath) {
    await page.screenshot({ path: landingPath, fullPage: true })
    say('скриншот лендинга: ' + landingPath)
  }

  // 8. Скриншот с открытой модалкой.
  const shotPath = viewport.width < 500
    ? process.env.CHECK_SHOT_MOBILE
    : process.env.CHECK_SHOT_DESKTOP
  if (shotPath) {
    await links.nth(0).scrollIntoViewIfNeeded()
    await links.nth(0).click()
    await page.waitForFunction(() => {
      const img = document.getElementById('lightbox-img')
      return img && img.complete && img.naturalWidth === 640
    })
    await page.waitForTimeout(150)
    await page.screenshot({ path: shotPath })
    say('скриншот модалки: ' + shotPath)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(60)
    await checkClosed(page, 0)
  }

  await context.close()
}

// Десктоп и мобильный вьюпорт.
await checkViewport(browser, 'Десктоп', { width: 1280, height: 900 })
await checkViewport(browser, 'Мобильный', { width: 390, height: 844 })

// Без JS: ссылки-скриншоты остаются рабочими и ведут на файл изображения.
say('=== Fallback без JS ===')
{
  const noJsContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, javaScriptEnabled: false })
  const page = track(await noJsContext.newPage())
  await page.goto(BASE, { waitUntil: 'networkidle' })
  const dialogBox = await page.locator('#lightbox').boundingBox()
  assert.equal(dialogBox, null, 'Без JS модалка видима')
  const firstLink = page.locator('#screenshots .shots .shot a').first()
  const href = await firstLink.getAttribute('href')
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load' }),
    firstLink.click(),
  ])
  assert(page.url().endsWith('/' + href), 'Без JS ссылка не открыла файл изображения: ' + page.url())
  say('без JS клик ведёт на ' + page.url() + ' — OK')
  await noJsContext.close()
}

assert.deepEqual(popups, [], 'Открылись всплывающие вкладки: ' + JSON.stringify(popups))
assert.deepEqual(externalRequests, [], 'Внешние запросы: ' + JSON.stringify(externalRequests))
assert.deepEqual(badResponses, [], 'Ошибочные ответы сети: ' + JSON.stringify(badResponses))
assert.deepEqual(errors, [], 'Ошибки консоли: ' + JSON.stringify(errors))
say('=== Итог ===')
say('всплывающих вкладок: 0, внешних запросов: 0, ошибок консоли: 0, сетевых ошибок: 0')
say('OK: lightbox работает на десктопе и мобильном, fallback без JS сохранён.')

await browser.close()
