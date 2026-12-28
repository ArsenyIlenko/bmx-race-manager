import { _electron as electron } from 'playwright-core'
import { resolve } from 'node:path'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import Excel from 'exceljs'
import JSZip from 'jszip'
mkdirSync('out', { recursive: true })
const folder = mkdtempSync(resolve('out/smoke-'))
const packed = process.argv.includes('--packed')
const start = async () =>
  electron.launch({
    executablePath: resolve(
      packed
        ? 'release/0.5.0/win-unpacked/BMX Race Manager.exe'
        : 'node_modules/electron/dist/electron.exe',
    ),
    args: [...(packed ? [] : ['.']), '--user-data-dir=' + folder],
    timeout: 18000,
  })
let app = await start()
try {
  const errors = []
  const setup = async () => {
    const page = await app.firstWindow({ timeout: 15000 })
    page.setDefaultTimeout(12000)
    page.on('pageerror', (err) => {
      errors.push(err)
      console.error(err)
    })
    await page.waitForLoadState('domcontentloaded')
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), folder)
    return page
  }
  let page = await setup()
  const shot = async (name) => page.screenshot({ path: 'out/' + name + '.png' })
  const click = async (name) => page.getByRole('button', { name, exact: true }).click()
  const resize = async (w, h) => {
    await app.evaluate(
      ({ BrowserWindow }, [w, h]) => {
        const win = BrowserWindow.getAllWindows()[0]
        win.unmaximize()
        win.setContentSize(w, h)
      },
      [w, h],
    )
    await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [w, h])
  }
  await page.getByText('Запустить демо').waitFor()
  await resize(1366, 768)
  await shot('home')
  await click('Запустить демо')
  await page.locator('.racer input').first().waitFor()
  for (const [w, h] of [
    [1366, 768],
    [1536, 864],
    [1920, 1080],
    [1366, 650],
  ]) {
    await resize(w, h)
    await shot('race' + w + 'x' + h)
    const fits = await page.evaluate(
      () =>
        document.querySelectorAll('.racer').length === 8 &&
        document.querySelector('.controls').getBoundingClientRect().bottom <= innerHeight + 1 &&
        document.querySelector('.racer:last-child').getBoundingClientRect().bottom <=
          document.querySelector('.races').getBoundingClientRect().bottom + 1,
    )
    assert.ok(fits, 'Высота строк ' + w + 'x' + h)
  }
  await resize(1366, 768)
  // После смены размера окна явно выбираем поле, затем проверяем автоматический переход.
  const places = page.locator('.racer input')
  await places.first().focus()
  await page.keyboard.type('1')
  assert.equal(await places.first().inputValue(), '1')
  assert.equal(await places.nth(1).evaluate((el) => el === document.activeElement), true)
  await page.keyboard.type('1')
  await page.getByRole('alert').getByText(/уже у/).waitFor()
  assert.equal(await places.nth(1).inputValue(), '')
  await page.keyboard.type('2345678')
  await page.keyboard.press('Control+Enter')
  await page.getByText('Заезд 02', { exact: true }).waitFor()
  await click('По номерам')
  const bib = await page.locator('.number').first().innerText()
  await page.getByLabel('Финишный номер').fill(bib)
  await page.keyboard.press('Enter')
  await click('Нажатием')
  for (let i = 1; i < 8; i++) await page.locator('.racer').nth(i).click()
  await page.keyboard.press('Control+Enter')
  await page.getByText('Заезд 03', { exact: true }).waitFor()
  await click('Сетка')
  await page.getByPlaceholder('Путь по ФИО или номеру').fill('007')
  assert.equal(await page.locator('.route').count(), 2)
  await shot('bracket')
  await page.getByTitle('Тёмная тема').click()
  await click('Заезды')
  await shot('dark')
  await page.locator('.racer input').first().fill('4')
  // Проверяем аварийный выход только дочернего процесса с изолированной базой.
  const child = app.process()
  const stopped = new Promise((resolve) => child.once('exit', resolve))
  // На Windows Playwright запускает оболочку. Завершаем сам тестовый Electron.
  const testPid = await app.evaluate(({ app }) => ({
    pid: process.pid,
    dir: app.getPath('userData'),
  }))
  assert.equal(testPid.dir, folder)
  process.kill(testPid.pid, 'SIGKILL')
  await stopped
  // Даём дочерним процессам Chromium освободить профиль Windows.
  await new Promise((resolve) => setTimeout(resolve, 2200))
  app = await start()
  page = await setup()
  await click('Продолжить')
  assert.equal(await page.locator('.racer input').first().inputValue(), '4')
  await page.getByTitle('На главную').click()
  await click('Новое соревнование')
  for (const [label, value] of [
    ['Название', 'Тест'],
    ['Организатор', 'Тест'],
    ['Категория', 'Группа'],
    ['Место проведения', 'Трек'],
    ['Количество участников', '8'],
  ])
    await page.getByLabel(label, { exact: true }).fill(value)
  await click('Перейти к регистрации')
  await page.getByLabel('ФИО', { exact: true }).fill('Пример Тест')
  await page.getByLabel('Номер', { exact: true }).fill('01')
  await click('Добавить')
  await page.getByTitle('Редактировать').click()
  await page.getByLabel('Номер', { exact: true }).fill('02')
  await click('Сохранить')
  await page.getByText('02', { exact: true }).waitFor()
  page.once('dialog', (d) => d.accept())
  await page.getByTitle('Удалить').click()
  await shot('registration')
  const book = new Excel.Workbook()
  book
    .addWorksheet('Участники')
    .addRows([
      ['ФИО', 'номер', 'место'],
      ['Тест первый', '007', 1],
      ['Тест второй', '15А', 2],
      ...Array.from({ length: 6 }, (_, i) => ['Спортсмен ' + i, String(200 + i), i + 3]),
    ])
  await page.locator('input[type=file]').setInputFiles({
    name: 'demo.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(await book.xlsx.writeBuffer()),
  })
  await page.getByText('Добавить участников (8)').waitFor()
  await shot('import')
  await click('Добавить участников (8)')
  page.on('dialog', (d) => d.accept())
  await click('Сформировать сетку')
  await page.locator('.racer input').first().focus()
  await page.keyboard.type('1')
  await page.locator('.racer input').first().fill('2')
  await page.getByLabel('Причина исправления').fill('Сверка с судьёй')
  await click('Применить исправление')
  await page.locator('.racer input').nth(1).focus()
  await page.keyboard.type('1345678')
  await click('Протоколы')
  await page.keyboard.press('Control+Enter')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.racer input').count(), 8)
  await page.keyboard.press('Control+Enter')
  for (let m = 2; m <= 3; m++) {
    await page.locator('.racer input').first().focus()
    await page.keyboard.type('21345678')
    await page.keyboard.press('Control+Enter')
  }
  await page.getByText('Экспорт в Excel').waitFor()
  await app.evaluate(({ dialog }, folder) => {
    dialog.showSaveDialog = async (_win, opts) => ({
      filePath: folder + '/test.' + opts.filters[0].extensions[0],
    })
    dialog.showOpenDialog = async () => ({ filePaths: [folder + '/test.bmx'] })
  }, folder)
  await click('Экспорт в Excel')
  await page.getByText('Протокол сохранён.').waitFor()
  const report = await new Excel.Workbook().xlsx.readFile(folder + '/test.xlsx')
  assert.equal(report.worksheets.at(-1).getCell('B5').value, '15А')
  await click('Журнал')
  await page.getByText(/было 1 · Сверка с судьёй/).waitFor()
  await click('Копия')
  await page.getByText('Резервная копия сохранена.').waitFor()
  await page.getByTitle('На главную').click()
  await click('Открыть копию')
  await page.getByText('Тест (копия)', { exact: true }).waitFor()
  await page.getByTitle('На главную').click()
  await click('Запустить демо')
  async function protocol(kind, suffix = '') {
    for (const [button, ext] of [
      ['PDF', 'pdf'],
      ['Excel', 'xlsx'],
    ]) {
      await click('Протоколы')
      await page.locator('dialog[open] select').first().selectOption(kind)
      await click(button)
      await page.locator('dialog[open]').waitFor({ state: 'hidden' })
      await page.getByText('Документ сохранён.').waitFor()
      const path = folder + '/test.' + ext
      if (ext === 'pdf') assert.equal(readFileSync(path).subarray(0, 5).toString(), '%PDF-')
      else {
        const wb = await new Excel.Workbook().xlsx.readFile(path)
        assert.equal(wb.worksheets[0].pageSetup.orientation, 'portrait')
        assert.equal(wb.worksheets.at(-1).name, 'Данные')
        if (!suffix) assert.equal(wb.worksheets[0].getCell('A7').value, 'УЧЕБНЫЙ ЭТАП')
      }
      copyFileSync(path, 'out/' + kind + suffix + '.' + ext)
    }
  }
  await protocol('start', '64')
  for (let i = 0; i < 48; i++) {
    await page.locator('.racer input').first().focus()
    await page.keyboard.type(i % 2 ? '87654321' : '12345678')
    await page.keyboard.press('Control+Enter')
  }
  await page.getByText('64 / 64', { exact: true }).waitFor()
  await shot('results')
  await protocol('final', '64')
  await click('Экспорт в Excel')
  await page.getByText('Протокол сохранён.').waitFor()
  const full = await new Excel.Workbook().xlsx.readFile(folder + '/test.xlsx')
  assert.equal(full.worksheets.at(-1).rowCount, 68)
  await click('Сетка')
  await page.getByPlaceholder('Путь по ФИО или номеру').fill('007')
  assert.equal(await page.locator('.route').count(), 6)
  await shot('path')
  await page.locator('.node').first().dblclick()
  assert.equal(await page.getByText('Исправить', { exact: true }).count(), 0)
  await click('Журнал')
  await click('Отменить действие')
  await page.getByText(/защищены от отмены/).waitFor()
  const categories = page.getByRole('tab')
  const activePanel = page.getByRole('tabpanel')
  assert.equal(await categories.count(), 3)
  await categories.nth(1).click()
  assert.equal(await activePanel.locator('.racer').count(), 5)
  assert.equal(await activePanel.locator('.vacancy').count(), 3)
  await activePanel.locator('.queueItem').nth(3).click()
  await activePanel.locator('.racer input').first().focus()
  await page.keyboard.type('12')
  await shot('partial')
  await page.keyboard.press('Control+3')
  await activePanel.getByText('Заезд 01', { exact: true }).waitFor()
  assert.equal(await activePanel.locator('.racer').count(), 6)
  await click('По номерам')
  await activePanel.getByLabel('Финишный номер').fill('007')
  await categories.first().click()
  await activePanel.getByText('Журнал изменений').waitFor()
  await click('Сетка')
  await activePanel.getByPlaceholder('Путь по ФИО или номеру').fill('007')
  await page.keyboard.press('Control+Tab')
  await activePanel.getByText('Заезд 04', { exact: true }).waitFor()
  assert.equal(await activePanel.locator('.racer input').first().inputValue(), '1')
  await page.keyboard.type('3')
  assert.equal(await activePanel.locator('.racer input').nth(2).inputValue(), '3')
  await page.keyboard.press('Control+z')
  await activePanel.getByText('Заезд 04', { exact: true }).waitFor()
  assert.equal(await activePanel.locator('.racer input').nth(2).inputValue(), '')
  await categories.nth(2).click()
  assert.equal(await activePanel.getByLabel('Финишный номер').inputValue(), '007')
  await click('Категория')
  await page.getByLabel('Название категории').fill('Четвёртая')
  await click('Добавить категорию')
  await activePanel.getByLabel('ФИО', { exact: true }).fill('Тест Черновик')
  assert.equal(await categories.count(), 4)
  await categories.first().click()
  assert.equal(await activePanel.locator('.route').count(), 6)
  await categories.last().click()
  assert.equal(await activePanel.getByLabel('ФИО', { exact: true }).inputValue(), 'Тест Черновик')
  await categories.first().click()
  await click('Итоги')
  await activePanel.getByText('64 / 64', { exact: true }).waitFor()
  await page.getByTitle('На главную').click()
  await click('Запустить демо')
  const round = page.getByLabel('Этап', { exact: true })
  for (const [i, places] of ['12345678', '12345678', '31245678'].entries()) {
    await round.selectOption({ label: 'Мото ' + (i + 1) })
    await page.locator('.racer input').first().focus()
    await page.keyboard.type(places)
    if (i < 2) await page.keyboard.press('Control+Enter')
  }
  await page.getByText(/при равенстве решает мото 3/).waitFor()
  assert.equal((await page.locator('.racer').first().locator('span b').innerText()).trim(), '/ 2')
  await shot('tie')
  await page.keyboard.press('Control+Enter')
  await round.selectOption({ label: 'Мото 1' })
  await page.locator('.queueItem').nth(1).click()
  await page.locator('.racer select').last().selectOption('DNF')
  await page.locator('.racer input').first().focus()
  await page.keyboard.type('1234567')
  await page.keyboard.press('Control+Enter')
  await round.selectOption({ label: 'Мото 2' })
  await page.locator('.queueItem').nth(1).click()
  assert.equal(await page.locator('.racer').count(), 8)
  await page.getByTitle('На главную').click()
  await page.setViewportSize({ width: 1366, height: 650 })
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight]), [1366, 650])
  await click('Новое соревнование')
  for (const [label, value] of [
    ['Название', 'Открытые соревнования'],
    ['Организатор', 'Спортивная школа «Пример»'],
    ['Категория', 'Юноши 13–14 лет'],
    ['Место проведения', 'Учебный велодром'],
    ['Количество участников', '10'],
  ])
    await page.getByLabel(label, { exact: true }).fill(value)
  await page.getByLabel('Тип гонки').selectOption('classic')
  assert.equal(await page.locator('form').evaluate((form) => form.checkValidity()), false)
  await page.getByLabel('Нужна хроно').selectOption('true')
  await shot('classic-create')
  assert.ok(
    await page
      .getByText('Перейти к регистрации')
      .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight + 1),
  )
  await click('Перейти к регистрации')
  const roster = new Excel.Workbook()
  roster
    .addWorksheet('Участники')
    .addRows([
      [
        'ФИО',
        'номер',
        'место',
        'Дата рождения',
        'Субъект, город',
        'Спортивная организация',
        'Разряд',
        'Код UCI',
      ],
      ...Array.from({ length: 10 }, (_, i) => [
        i === 0 ? 'Тестовый-Длиннофамильный Артём Сергеевич' : 'Гонщик Пример ' + (i + 1),
        String(200 + i),
        i + 1,
        '10.03.2013',
        'Учебный город',
        'Спортивная школа «Пример»',
        'II юн.',
        '0',
      ]),
    ])
  const file = {
    name: 'test.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(await roster.xlsx.writeBuffer()),
  }
  await activePanel.locator('input[type=file]').setInputFiles(file)
  await click('Добавить участников (10)')
  await click('Начать хроно')
  await click('Протоколы')
  await page.locator('.protocolEditor summary').click()
  for (const [label, value] of [
    ['Подзаголовок соревнования', 'УЧЕБНЫЙ ЭТАП'],
    ['Главный судья', 'Тестов А. А.'],
    ['Главный секретарь', 'Примерова Б. Б.'],
    ['Судья на финише', 'Образцов В. В.'],
    ['Название трассы / рег. номер', 'Учебная трасса'],
    ['Длина круга / кругов', '350 м'],
  ])
    await page.locator('dialog[open]').getByLabel(label, { exact: true }).fill(value)
  await shot('heading')
  await click('Сохранить реквизиты')
  await page.keyboard.press('Escape')
  await protocol('chrono')
  for (let i = 0; i < 10; i++) {
    const field = activePanel.getByLabel('Время № ' + (200 + i))
    await field.fill(String(49 - i) + ',512')
    await field.press('Enter')
  }
  await shot('chrono')
  await click('Подтвердить и сформировать сетку')
  assert.equal(await activePanel.locator('.number').first().innerText(), '209')
  await protocol('start')
  await page.getByText('Документ сохранён.').waitFor({ state: 'hidden' })
  await shot('classic')
  assert.ok(
    await activePanel
      .locator('.controls')
      .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight + 1),
  )
  assert.equal(await activePanel.locator('.racer span').first().innerText(), '8')
  for (let i = 0; i < 6; i++) {
    await activePanel.locator('.racer input').first().focus()
    await page.keyboard.type('12345')
    await page.keyboard.press('Control+Enter')
  }
  assert.equal(await activePanel.locator('.racer').count(), 8)
  for (const [i, code] of ['DNF', 'DNF', 'DNF', 'DNS', 'DSQ'].entries())
    await activePanel.locator('.racer select').nth(i).selectOption(code)
  await activePanel.locator('.racer input').last().focus()
  for (let i = 0; i < 3; i++)
    await activePanel
      .locator('.racer input')
      .nth(i)
      .fill(String(i + 1))
  await page.keyboard.press('Control+Enter')
  await click('Уточнить порядок')
  await shot('decision')
  assert.ok(
    await page
      .getByText('Подтвердить порядок и результат')
      .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight + 1),
  )
  await click('Подтвердить порядок и результат')
  await activePanel.getByText('10 / 10', { exact: true }).waitFor()
  const source = new Excel.Workbook()
  const sheet = source.addWorksheet('Итоговый')
  sheet.getCell('A50').value = 'Главный судья'
  const stamp = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 420
    c.height = 76
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#1751ab'
    ctx.font = 'italic 44px Arial'
    ctx.fillText('ОБРАЗЕЦ', 100, 55)
    return c.toDataURL()
  })
  for (const [letter, role] of [
    ['A', 'Тестов А. А.'],
    ['E', 'Примерова Б. Б.'],
    ['H', 'Образцов В. В.'],
  ]) {
    sheet.getCell(letter + '51').value = role
    sheet.addImage(source.addImage({ base64: stamp, extension: 'png' }), letter + '52:' + letter + '53')
  }
  await click('Протоколы')
  await page.locator('dialog[open] select').first().selectOption('final')
  await page.getByText('Подписи судей · без подписей').click()
  const archive = await JSZip.loadAsync(await source.xlsx.writeBuffer())
  const path = 'xl/drawings/drawing1.xml'
  archive.file(
    path,
    (await archive.file(path).async('string')).replaceAll(
      '<a:stretch>',
      '<a:srcRect l="10000" t="0" r="10000" b="0"/><a:stretch>',
    ),
  )
  await page
    .locator('dialog[open] input[type=file]')
    .setInputFiles({ ...file, buffer: await archive.generateAsync({ type: 'nodebuffer' }) })
  await page.getByLabel('Подставлять эти имена').check()
  await page.waitForFunction(
    () =>
      document.querySelectorAll('dialog[open] img').length === 3 &&
      [...document.querySelectorAll('dialog[open] img')].every((x) => x.naturalWidth === 336),
  )
  await page.keyboard.press('Escape')
  await protocol('final')
  await click('Экспорт в Excel')
  await page.getByText('Протокол сохранён.').waitFor()
  const classic = await new Excel.Workbook().xlsx.readFile(folder + '/test.xlsx')
  assert.equal(classic.worksheets.at(-1).rowCount, 12)
  await click('Категория')
  await page.getByLabel('Название категории').fill('Отдельное хроно')
  await page.getByLabel('Тип гонки').selectOption('chrono')
  await click('Добавить категорию')
  await activePanel.getByLabel('Всего').selectOption({ label: '10' })
  await activePanel.locator('input[type=file]').setInputFiles(file)
  await click('Добавить участников (10)')
  await click('Начать хроно')
  for (let i = 0; i < 10; i++) {
    const field = activePanel.getByLabel('Время № ' + (200 + i))
    await field.fill(i < 2 ? '39,5' : '4' + i + ',1')
    await field.press('Enter')
  }
  await click('Уточнить порядок')
  await page.locator('dialog[open]').getByText('Выше', { exact: true }).nth(1).click()
  await click('Подтвердить порядок и результат')
  await activePanel.getByText('10 / 10', { exact: true }).waitFor()
  assert.equal(await activePanel.locator('tbody tr:first-child td').nth(1).innerText(), '201')
  await protocol('final', 'Time')
  await click('Протоколы')
  await page.locator('dialog[open] select').first().selectOption('starts')
  await click('Excel')
  await page.locator('dialog[open]').waitFor({ state: 'hidden' })
  const startBook = await new Excel.Workbook().xlsx.readFile(folder + '/test.xlsx')
  assert.equal(startBook.worksheets.length, 3)
  await click('Протоколы')
  await page.locator('dialog[open] select').first().selectOption('book')
  await click('Excel')
  await page.locator('dialog[open]').waitFor({ state: 'hidden' })
  copyFileSync(folder + '/test.xlsx', 'out/book.xlsx')
  const combined = await new Excel.Workbook().xlsx.readFile('out/book.xlsx')
  assert.equal(combined.worksheets.length, 7)
  for (const num of [1, 2])
    assert.equal(
      combined.getWorksheet(num + ' Итог').getImages().length,
      combined.getWorksheet(num + ' Старт').getImages().length + 3,
    )
  await page.getByTitle('На главную').click()
  await click('Архив')
  await page.getByTitle('Удалить гонку · Отдельное хроно').click()
  await page.getByText('Гонка удалена · Отдельное хроно').waitFor()
  await page.locator('button.event').filter({ hasText: 'Юноши 13–14 лет' }).click()
  await activePanel.getByText('10 / 10', { exact: true }).waitFor()
  assert.equal(await categories.count(), 1)
  assert.deepEqual(errors, [])
  console.log('Electron smoke OK', packed ? 'packaged' : 'development')
} finally {
  await app.close()
}
