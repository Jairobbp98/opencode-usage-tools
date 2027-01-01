type Catalog = Record<string, string>
type Renderer = (catalog: Catalog, language: string) => void
type ClockDateFormat = 'regional' | 'DMY' | 'MDY' | 'YMD'
type ClockTimeFormat = 'HH:MM' | 'HH:MM:SS'
type ClockPosition = 'left' | 'center' | 'right'
type ClockState = {
  hour12: boolean
  timeFormat: ClockTimeFormat
  position: ClockPosition
  dateFormat: ClockDateFormat
  showDate: boolean
  showTime: boolean
}

async function preview() {
  function element<T extends Element>(selector: string, root: ParentNode = document) {
    const found = root.querySelector<T>(selector)
    if (!found) throw new Error(`Missing preview element: ${selector}`)
    return found
  }

  function fillTemplate(template: string | undefined, values: Record<string, string>, fallbackTemplate: string): string {
    const source = template || fallbackTemplate
    return source.replace(/\{\{(\w+)\}\}/g, (_match, key: string) =>
      Object.prototype.hasOwnProperty.call(values, key) ? values[key] : '')
  }

  const localeTag = (id: string) => id === 'br' ? 'pt-BR' : id === 'zht' ? 'zh-Hant' : id
  let activeLanguage = 'en'
  const clockState: ClockState = {
    hour12: false,
    timeFormat: 'HH:MM',
    position: 'center',
    dateFormat: 'regional',
    showDate: true,
    showTime: true
  }
  let clockTimer: number | undefined
  let refreshResetLines: (() => void) | undefined
  let refreshClocks: () => void = () => {}

  function formatClockTime(date: Date, lang: string, hour12: boolean, seconds: boolean): string {
    return new Intl.DateTimeFormat(lang, {
      hour: '2-digit',
      minute: '2-digit',
      ...(seconds ? {second: '2-digit'} : {}),
      hour12
    }).format(date)
  }

  function formatClockDate(date: Date, lang: string, format: ClockDateFormat): string {
    if (format === 'regional') {
      return new Intl.DateTimeFormat(lang, {year: 'numeric', month: 'short', day: 'numeric'}).format(date)
    }
    const year = String(date.getFullYear()).padStart(4, '0')
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    if (format === 'DMY') return `${day}/${month}/${year}`
    if (format === 'MDY') return `${month}/${day}/${year}`
    return `${year}-${month}-${day}`
  }

  function formatClockText(date: Date, lang: string): string {
    const dateText = clockState.showDate ? formatClockDate(date, lang, clockState.dateFormat) : ''
    const timeText = clockState.showTime
      ? formatClockTime(date, lang, clockState.hour12, clockState.timeFormat === 'HH:MM:SS')
      : ''
    return dateText && timeText ? `${dateText} · ${timeText}` : dateText || timeText
  }

  function setupDateClockDemo() {
    const sampleBar = element<HTMLElement>('#clock-sample-bar')
    const sampleClock = element<HTMLTimeElement>('#clock-sample-clock')
    const emptyNote = element<HTMLElement>('#clock-empty-note')
    const mainClock = element<HTMLElement>('#main-bar-clock')
    const bottomBar = element<HTMLElement>('#bottom-bar-demo')
    const branchLabel = element<HTMLElement>('#branch-button .branch-label')
    const branchCommit = element<HTMLElement>('#branch-commit')

    const hourSelect = element<HTMLSelectElement>('#clock-hour-format')
    const precisionSelect = element<HTMLSelectElement>('#clock-precision')
    const positionSelect = element<HTMLSelectElement>('#clock-position')
    const dateFormatSelect = element<HTMLSelectElement>('#clock-date-format')
    const showDateInput = element<HTMLInputElement>('#clock-show-date')
    const showTimeInput = element<HTMLInputElement>('#clock-show-time')

    function updateCommitVisibility() {
      // Priority: full branch label, dirty dot, then commit hash only if the branch still fits.
      branchCommit.hidden = true
      if (branchLabel.scrollWidth > branchLabel.clientWidth + 1) return
      branchCommit.hidden = false
      if (branchLabel.scrollWidth > branchLabel.clientWidth + 1) branchCommit.hidden = true
    }

    function render() {
      const now = new Date()
      const lang = localeTag(activeLanguage)
      const sampleVisible = clockState.showDate || clockState.showTime
      sampleClock.hidden = !sampleVisible
      sampleClock.textContent = sampleVisible ? formatClockText(now, lang) : ''
      sampleClock.dateTime = now.toISOString()
      sampleClock.lang = lang
      sampleBar.dataset.position = clockState.position
      sampleBar.dataset.clockHidden = String(!sampleVisible)
      emptyNote.hidden = sampleVisible

      const mainText = clockState.showTime
        ? formatClockTime(now, lang, clockState.hour12, clockState.timeFormat === 'HH:MM:SS')
        : clockState.showDate ? formatClockDate(now, lang, clockState.dateFormat) : ''
      mainClock.hidden = !mainText
      mainClock.textContent = mainText
      mainClock.lang = lang
      updateCommitVisibility()
    }
    refreshClocks = render

    function scheduleTick() {
      if (clockTimer !== undefined) window.clearTimeout(clockTimer)
      const now = Date.now()
      const seconds = clockState.showTime && clockState.timeFormat === 'HH:MM:SS'
      const delay = seconds ? 1000 - (now % 1000) + 25 : 60_000 - (now % 60_000) + 50
      clockTimer = window.setTimeout(() => {
        render()
        scheduleTick()
      }, delay)
    }

    function syncFromControls() {
      const previousHour12 = clockState.hour12
      clockState.hour12 = hourSelect.value === '12'
      clockState.timeFormat = precisionSelect.value === 'HH:MM:SS' ? 'HH:MM:SS' : 'HH:MM'
      const position = positionSelect.value
      clockState.position = position === 'left' || position === 'right' ? position : 'center'
      const dateFormat = dateFormatSelect.value
      clockState.dateFormat = dateFormat === 'DMY' || dateFormat === 'MDY' || dateFormat === 'YMD' ? dateFormat : 'regional'
      clockState.showDate = showDateInput.checked
      clockState.showTime = showTimeInput.checked
      render()
      scheduleTick()
      if (clockState.hour12 !== previousHour12) refreshResetLines?.()
    }

    for (const control of [hourSelect, precisionSelect, positionSelect, dateFormatSelect, showDateInput, showTimeInput]) {
      control.addEventListener('change', syncFromControls)
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        render()
        scheduleTick()
      }
    })

    if (typeof ResizeObserver !== 'undefined') {
      let frame: number | undefined
      const observer = new ResizeObserver(() => {
        if (frame !== undefined) return
        frame = window.requestAnimationFrame(() => {
          frame = undefined
          updateCommitVisibility()
        })
      })
      observer.observe(bottomBar)
      observer.observe(mainClock)
    }

    render()
    scheduleTick()
  }

  function setupBehaviorDemo() {
    // This simulation only edits textarea text in memory. It never reads or writes AGENTS.md.
    const editor = element<HTMLTextAreaElement>('#agents-demo')
    const status = element<HTMLElement>('#behavior-status')
    const reload = element<HTMLButtonElement>('#behavior-reload')
    const cancel = element<HTMLButtonElement>('#behavior-cancel')
    const dirtyDot = element<HTMLElement>('#behavior-dirty')
    const infoButton = element<HTMLButtonElement>('#behavior-info-button')
    const info = element<HTMLElement>('#behavior-info')
    const saveDelay = 750
    const saveTime = 420
    let baseline = editor.defaultValue.replace(/\r\n/g, '\n')
    let saveTimer: number | undefined
    let saving = false
    let confirming = false
    let reloaded = false

    const dirty = () => editor.value.replace(/\r\n/g, '\n') !== baseline

    function update() {
      const modified = dirty()
      dirtyDot.hidden = !modified
      if (confirming) {
        status.textContent = 'Discard your changes and reload the file?'
        status.dataset.state = 'confirm'
      } else if (saving) {
        status.textContent = 'Saving…'
        status.dataset.state = 'saving'
      } else if (modified) {
        status.textContent = 'Changes waiting to save…'
        status.dataset.state = 'pending'
      } else if (reloaded) {
        status.textContent = 'Sample reloaded'
        status.dataset.state = 'saved'
      } else {
        status.textContent = 'Saved'
        status.dataset.state = 'saved'
      }
      cancel.hidden = !confirming
      reload.disabled = saving
      reload.textContent = modified || confirming ? 'Discard' : 'Reload'
    }

    function cancelPendingSave() {
      if (saveTimer === undefined) return
      window.clearTimeout(saveTimer)
      saveTimer = undefined
    }

    function scheduleSave() {
      cancelPendingSave()
      saveTimer = window.setTimeout(() => {
        saveTimer = undefined
        beginSave()
      }, saveDelay)
    }

    function beginSave() {
      if (saving || confirming || !dirty()) return
      const draft = editor.value.replace(/\r\n/g, '\n')
      saving = true
      reloaded = false
      update()
      window.setTimeout(() => {
        baseline = draft
        saving = false
        if (!confirming && dirty()) scheduleSave()
        update()
      }, saveTime)
    }

    editor.addEventListener('input', () => {
      confirming = false
      reloaded = false
      if (!saving) scheduleSave()
      update()
    })

    reload.addEventListener('click', () => {
      if (saving) return
      if (confirming) {
        confirming = false
        cancelPendingSave()
        editor.value = baseline
        reloaded = true
        update()
        return
      }
      if (dirty()) {
        confirming = true
        cancelPendingSave()
        update()
        cancel.focus()
        return
      }
      cancelPendingSave()
      editor.value = baseline
      reloaded = true
      update()
    })

    cancel.addEventListener('click', () => {
      confirming = false
      if (dirty()) scheduleSave()
      update()
      reload.focus()
    })

    infoButton.addEventListener('click', () => {
      const expanded = infoButton.getAttribute('aria-expanded') === 'true'
      infoButton.setAttribute('aria-expanded', String(!expanded))
      info.hidden = expanded
    })

    update()
  }

  function setupThemeToggle() {
    const theme = element<HTMLButtonElement>('#theme')
    const themeLabel = element<HTMLElement>('#theme-label')
    theme.onclick = () => {
      const light = document.documentElement.classList.toggle('light')
      themeLabel.textContent = light ? 'Dark theme' : 'Light theme'
      for (const img of document.images) img.src = img.src.replace(/-(light|dark)\.svg$/, light ? '-light.svg' : '-dark.svg')
    }
  }

  async function loadPopoverPolyfills() {
    // Feature-detect and load only what this browser actually needs, before initializing popovers.
    if (!('commandForElement' in HTMLButtonElement.prototype)) {
      const polyfill = 'https://esm.run/invokers-polyfill'
      await import(polyfill)
    }
    if (!('popover' in HTMLElement.prototype)) {
      const polyfill = 'https://esm.run/@oddbird/popover-polyfill'
      await import(polyfill)
    }
  }

  function showBottomBarUnavailable() {
    const notice = document.querySelector<HTMLElement>('#quota-demo-notice')
    if (notice) notice.hidden = false
    for (const button of document.querySelectorAll<HTMLButtonElement>('#bottom-bar-demo button')) {
      button.disabled = true
    }
  }

  async function setupBottomBarDemo() {
    const bar = (n: number) => `<i class="quota-track" aria-hidden="true" style="--v:${n}%;--ink:var(--${n >= 80 ? 'high' : n >= 60 ? 'warn' : 'good'});background:linear-gradient(to right,var(--ink) var(--v),var(--track) var(--v))"></i>`
    const nativePopover = 'popover' in HTMLElement.prototype

    const languageControls = element<HTMLElement>('#quota-language-controls')
    const select = element<HTMLSelectElement>('#quota-language')
    for (const id of 'es en am ar az bg bn br bs ca cs da de dv dz el et fa fi fo fr he hi hr hu hy id is it ja ka km ko lo lt lv mk mn ms my ne nl no pa pl ro ru si sk sl sq sr sv tg th tk tr uk ur uz vi zh zht'.split(' ')) {
      const lang = localeTag(id)
      const name = new Intl.DisplayNames([lang], {type: 'language'}).of(lang) ?? lang
      select.add(new Option(name, id))
    }
    select.value = 'en'

    const fallback: Catalog = {
      countdown: 'Resets in {{duration}}',
      days: '{{days}}d {{hours}}h',
      five: '5-hour',
      hours: '{{hours}}h {{minutes}}m',
      minutes: '{{minutes}}m',
      monthly: 'Monthly',
      rolling: 'Rolling',
      update: 'Refresh',
      used: 'Usage',
      weekly: 'Weekly',
      preferences: 'Usage Tools settings',
      refreshEvery: 'Refresh quotas every',
      afterReply: 'Refresh after a response',
      gitDirty: 'Uncommitted changes',
      lastUpdated: 'Last updated',
      resetTodayAt: 'Today at {{time}}',
      resetTomorrowAt: 'Tomorrow at {{time}}',
      weekdayDate: '{{weekday}}, {{date}}',
      resetOnAt: '{{day}} · {{time}}'
    }

    const renderers: Renderer[] = []

    function anchor(button: HTMLButtonElement, panel: HTMLElement) {
      button.setAttribute('aria-haspopup', 'dialog')
      button.setAttribute('aria-controls', panel.id)
      button.setAttribute('aria-expanded', 'false')

      const isOpen = () => panel.classList.contains(':popover-open') || (nativePopover && panel.matches(':popover-open'))

      function place() {
        const rect = button.getBoundingClientRect()
        const gap = 6
        const edge = 6
        const width = Math.min(280, innerWidth * 0.94)
        const left = Math.max(edge, Math.min(innerWidth - width - edge, rect.left + rect.width / 2 - width / 2))
        const spaceAbove = rect.top - gap - edge
        const spaceBelow = innerHeight - rect.bottom - gap - edge
        const below = spaceBelow > spaceAbove
        panel.style.left = `${left}px`
        panel.style.right = 'auto'
        if (below) {
          panel.style.top = `${rect.bottom + gap}px`
          panel.style.bottom = 'auto'
          panel.style.maxHeight = `${Math.max(0, spaceBelow)}px`
        } else {
          panel.style.top = 'auto'
          panel.style.bottom = `${innerHeight - rect.top + gap}px`
          panel.style.maxHeight = `${Math.max(0, spaceAbove)}px`
        }
      }

      function reposition() {
        if (!isOpen()) return
        const rect = button.getBoundingClientRect()
        if (rect.bottom <= 0 || rect.top >= innerHeight) {
          const hide = (panel as HTMLElement & {hidePopover?: () => void}).hidePopover
          if (typeof hide === 'function') hide.call(panel)
          else if (nativePopover) button.click()
          return
        }
        place()
      }

      panel.addEventListener('beforetoggle', place)
      panel.addEventListener('toggle', event => {
        const state = (event as Event & {newState?: string}).newState
        const open = state !== undefined ? state === 'open' : isOpen()
        button.setAttribute('aria-expanded', String(open))
        if (open) place()
      })
      window.addEventListener('resize', reposition)
      window.addEventListener('scroll', reposition, {passive: true})
    }

    const settingsButton = element<HTMLButtonElement>('#preferences-button')
    const settingsPanel = element<HTMLElement>('#preferences')
    anchor(settingsButton, settingsPanel)
    anchor(element<HTMLButtonElement>('#branch-button'), element<HTMLElement>('#git'))

    const intervals = element('.intervals', settingsPanel)
    const options = [1, 5, 10, 15].map(value => {
      const option = document.createElement('label')
      option.innerHTML = `<input type="radio" name="interval" value="${value}" ${value === 5 ? 'checked' : ''}><span></span>`
      intervals.append(option)
      return {value, label: element('span', option)}
    })

    renderers.push((t, lang) => {
      const rtl = /^(ar|dv|fa|he|ur)$/.test(lang)
      settingsButton.setAttribute('aria-label', t.preferences)
      settingsPanel.setAttribute('aria-label', t.preferences)
      settingsPanel.lang = settingsButton.lang = lang
      settingsPanel.dir = settingsButton.dir = rtl ? 'rtl' : 'ltr'
      element('legend', settingsPanel).textContent = t.refreshEvery
      element('.check-label', settingsPanel).textContent = t.afterReply
      element('.git-state').textContent = t.gitDirty
      for (const {value, label} of options) {
        label.textContent = t.minutes.replace('{{minutes}}', new Intl.NumberFormat(lang).format(value))
      }
    })

    const providers = [['Codex', 'openai', [48, 72]], ['Claude', 'anthropic', [32, 54]], ['Go', 'opencode-go', [15, 39, 81]]] as const
    for (const [name, icon, values] of providers) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'quota-button'
      const panel = document.createElement('section')
      panel.className = 'bar-popover quota-panel'
      panel.id = icon
      panel.setAttribute('popover', 'auto')
      panel.setAttribute('role', 'dialog')
      button.setAttribute('commandfor', icon)
      button.setAttribute('command', 'toggle-popover')
      let lastUpdated = new Date(2026, 0, 1, 16, 20)
      renderers.push((t, lang) => {
        const displayName = name === 'Go' ? 'OpenCode Go' : name
        const pct = (n: number) => new Intl.NumberFormat(lang, {style: 'percent'}).format(n / 100)
        const mode = document.documentElement.classList.contains('light') ? 'light' : 'dark'
        const now = new Date()
        const offsetsMinutes = [2 * 60 + 34, (3 * 24 + 12) * 60, (13 * 24 + 12) * 60]
        const durationText = (minutes: number) => minutes >= 1440
          ? fillTemplate(t.days, {days: String(Math.floor(minutes / 1440)), hours: String(Math.floor((minutes % 1440) / 60))}, fallback.days)
          : fillTemplate(t.hours, {hours: String(Math.floor(minutes / 60)), minutes: String(minutes % 60)}, fallback.hours)
        const dayIndex = (date: Date) => Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000)
        const resetLine = (index: number) => {
          const resetAt = new Date(now.getTime() + offsetsMinutes[index] * 60_000)
          const time = new Intl.DateTimeFormat(lang, {hour: '2-digit', minute: '2-digit', hour12: clockState.hour12}).format(resetAt)
          if (index === 0) {
            const dayDiff = dayIndex(resetAt) - dayIndex(now)
            if (dayDiff === 0) return fillTemplate(t.resetTodayAt, {time}, fallback.resetTodayAt)
            if (dayDiff === 1) return fillTemplate(t.resetTomorrowAt, {time}, fallback.resetTomorrowAt)
          }
          const weekday = new Intl.DateTimeFormat(lang, {weekday: 'short'}).format(resetAt)
          const date = new Intl.DateTimeFormat(lang, {day: 'numeric', month: 'short'}).format(resetAt)
          const day = fillTemplate(t.weekdayDate, {weekday, date}, fallback.weekdayDate)
          return fillTemplate(t.resetOnAt, {day, time}, fallback.resetOnAt)
        }
        const windows = [name === 'Go' ? t.rolling : t.five, t.weekly, t.monthly]
        const rtl = /^(ar|dv|fa|he|ur)$/.test(lang)
        panel.lang = button.lang = lang
        panel.dir = button.dir = rtl ? 'rtl' : 'ltr'
        panel.setAttribute('aria-label', displayName)
        button.setAttribute('aria-label', `${name} · ${t.used}: ${pct(values[0])}`)
        button.title = `${name} · ${t.used}: ${pct(values[0])}`
        button.innerHTML = `<img class="provider-icon" alt="" src="gui/icons/${icon}-${mode}.svg"><span class="status-label">${name}</span>${bar(values[0])}<span class="quota-value">${pct(values[0])}</span>`
        const formatStamp = () => new Intl.DateTimeFormat(lang, {hour: '2-digit', minute: '2-digit', hour12: clockState.hour12}).format(lastUpdated)
        panel.innerHTML = `<strong class="panel-title">${displayName} · ${t.used}</strong>` + values.map((n, j) =>
          `<div class="quota-window"><div class="quota-head"><span>${windows[j]}</span><b>${pct(n)}</b></div>${bar(n)}<small>${fillTemplate(t.countdown, {duration: durationText(offsetsMinutes[j])}, fallback.countdown)}</small><small class="reset-at">${resetLine(j)}</small></div>`
        ).join('') + `<div class="panel-footer"><small class="stamp"></small><button class="icon-button refresh-button" type="button"><span class="icon icon-refresh" aria-hidden="true"></span></button></div>`
        const refresh = element<HTMLButtonElement>('.refresh-button', panel)
        const stamp = element<HTMLElement>('.stamp', panel)
        const showStamp = () => { stamp.textContent = `${t.lastUpdated}: ${formatStamp()}` }
        refresh.title = t.update ?? 'Refresh'
        refresh.setAttribute('aria-label', refresh.title)
        refresh.onclick = () => { lastUpdated = new Date(); showStamp() }
        showStamp()
      })
      anchor(button, panel)
      settingsButton.before(button)
      document.body.append(panel)
    }

    async function readCatalog(id: string): Promise<Catalog> {
      const data: unknown = await (await fetch(`gui/locales/${id}.json`)).json()
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid preview catalog')
      const messages: Catalog = {}
      for (const [key, value] of Object.entries(data)) {
        if (typeof value === 'string') messages[key] = value
      }
      return messages
    }

    let currentCatalog: Catalog = fallback
    let currentLang = 'en'
    function renderCatalog(catalog: Catalog, lang: string) {
      currentCatalog = catalog
      currentLang = lang
      renderers.forEach(render => render(catalog, lang))
    }
    refreshResetLines = () => renderCatalog(currentCatalog, currentLang)

    const english = readCatalog('en')
    let catalogsLoaded = false
    async function translate() {
      const id = select.value
      try {
        const base = {...fallback, ...await english}
        const catalog = id === 'en' ? base : {...base, ...await readCatalog(id)}
        if (id !== select.value) return
        activeLanguage = id
        renderCatalog(catalog, localeTag(id))
        refreshClocks()
        if (!catalogsLoaded) {
          catalogsLoaded = true
          languageControls.hidden = false
        }
      } catch {
        if (id !== select.value) return
        languageControls.hidden = true
        renderCatalog(fallback, 'en')
        refreshClocks()
      }
    }

    select.onchange = () => {
      activeLanguage = select.value
      refreshClocks()
      void translate()
    }
    await translate()
  }

  // Behavior, clock, and the theme toggle do not depend on polyfills, so start them first.
  setupBehaviorDemo()
  setupThemeToggle()
  setupDateClockDemo()
  try {
    await loadPopoverPolyfills()
  } catch {
    showBottomBarUnavailable()
    return
  }
  try {
    await setupBottomBarDemo()
  } catch (error) {
    console.error(error)
    showBottomBarUnavailable()
  }
}

void preview()
