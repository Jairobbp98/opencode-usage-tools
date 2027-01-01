import clockSettings = require("./settings")
import clockPreferences = require("./preferences")
import * as datetime from "../../core/datetime"
import type { BottomBarController, ClockPosition } from "../../core/bottom-bar"
import type { DateTimeI18n } from "../../core/datetime"
import type { ClockPreferences } from "./types"

type Timer = { cancel(): void }

type StoreHandle = {
    Get(): Record<string, unknown>
    Set(value: Record<string, unknown>): void
    Changed: { Connect(callback: (value: Record<string, unknown>) => void): void }
}

type ClockContext = {
    GetService(name: "Store"): { Value<T>(name: string, defaults: T): StoreHandle }
    GetService(name: "System"): { Now(): number }
    GetService(name: "I18n"): DateTimeI18n & { Changed: { Connect(callback: () => void): void } }
}

type ClockTask = {
    defer(callback: () => unknown): void
    delay(seconds: number, callback: () => void): Timer
}

type UiNode = unknown
type Ui = {
    button(props: Record<string, unknown>): UiNode
    switch(props: Record<string, unknown>): UiNode
    select(props: Record<string, unknown>): UiNode
    row(props: Record<string, unknown>, children?: unknown): UiNode
    col(props: Record<string, unknown>, children?: unknown): UiNode
    text(content: string, props?: Record<string, unknown>): UiNode
    box(props: Record<string, unknown>, children?: unknown): UiNode
}

type ClockEnvironment = {
    ctx: ClockContext
    ui: Ui
    task: ClockTask
    t(key: string): string
    refresh(): void
    bar: BottomBarController
}

function estimateWidth(value: string): number {
    let width = 0
    for (const char of value) width += (char.codePointAt(0) ?? 0) > 0x2e7f ? 11 : 6.8
    return width
}

function clockTool({ ctx, ui, task, t, refresh, bar }: ClockEnvironment) {
    const store = ctx.GetService("Store").Value("preferences", clockPreferences.clockDefaults)
    const system = ctx.GetService("System")
    const i18n = ctx.GetService("I18n")
    let prefs: ClockPreferences = clockPreferences.readClockPreferences(store.Get())
    let timer: Timer | undefined

    const visible = (): boolean => prefs.clockVisible && (prefs.clockShowDate || prefs.clockShowTime)
    const position = (): ClockPosition => prefs.clockPosition
    const format = (maxWidth: number): string | null => datetime.formatClock(system.Now(), i18n, {
        showDate: prefs.clockShowDate,
        showTime: prefs.clockShowTime,
        hour12: prefs.clockHour12,
        timeFormat: prefs.clockTimeFormat,
        dateFormat: prefs.clockDateFormat,
    })
    const widthHint = (): number => {
        const value = format(1000)
        return value ? Math.min(420, Math.max(48, estimateWidth(value) + 16)) : 48
    }
    const render = (maxWidth: number): UiNode | null => {
        if (!visible()) return null
        const value = format(maxWidth)
        if (!value) return null
        const budget = Math.max(40, Math.floor(maxWidth))
        return ui.row({
            key: "date-clock", align: "center", shrink: false, minW: 0,
            maxW: budget, label: value, help: value,
        }, [
            ui.text(value, {
                size: 12, color: "text-strong", tabular: true, noWrap: true,
                shrink: true, minW: 0, maxW: budget,
                truncate: estimateWidth(value) > budget, dir: "ltr",
            }),
        ])
    }

    bar.setClock({ visible, position, widthHint, render })

    function cancelTimer(): void {
        timer?.cancel()
        timer = undefined
    }

    function schedule(): void {
        cancelTimer()
        if (!visible()) return
        const seconds = prefs.clockShowTime && prefs.clockTimeFormat === "HH:MM:SS"
        const delay = datetime.clockTickDelay(system.Now(), seconds)
        timer = task.delay(delay, () => {
            timer = undefined
            bar.refresh()
            schedule()
        })
    }

    store.Changed.Connect(value => {
        prefs = clockPreferences.readClockPreferences(value)
        schedule()
        bar.refresh()
        refresh()
    })
    i18n.Changed.Connect(() => bar.refresh())
    task.defer(schedule)

    return {
        id: "date-clock",
        title: () => t("dateClock"),
        render: () => clockSettings({ ui, t, store }),
    }
}

export = clockTool
