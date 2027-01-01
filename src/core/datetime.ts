// Date & Clock formatting for the plugin sandbox.
// The sandbox has no Intl and Date getters run in UTC, so local wall-clock fields are
// derived from the epoch plus I18n's local zone offset, and names come from I18n catalogs.

export type ClockDateFormat = "regional" | "DMY" | "MDY" | "YMD"
export type ClockTimeFormat = "HH:MM" | "HH:MM:SS"

export interface DateTimeI18n {
    T(key: string, args?: Record<string, string | number>): string
    Date(value: number | null | undefined, style?: string): string
}

export interface ClockFormatOptions {
    showDate: boolean
    showTime: boolean
    hour12: boolean
    timeFormat: ClockTimeFormat
    dateFormat: ClockDateFormat
}

export interface LocalParts {
    year: number
    month: number
    day: number
    weekday: number
    hour: number
    minute: number
    second: number
    dayIndex: number
}

const WEEKDAYS_FALLBACK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const DAY_MS = 86_400_000

function internalText(i18n: DateTimeI18n, key: string): string | null {
    try {
        const value = i18n.T(key, {})
        return typeof value === "string" ? value : null
    } catch {
        return null
    }
}

function internalList(i18n: DateTimeI18n, key: string, expected: number): string[] | null {
    const raw = internalText(i18n, key)
    if (!raw) return null
    const items = raw.split("|").map(item => item.trim())
    if (items.length !== expected) return null
    return items
}

function digitAlphabet(i18n: DateTimeI18n): string[] {
    const raw = internalText(i18n, "intl.date.digits")
    const chars = raw ? Array.from(raw) : []
    return chars.length === 10 ? chars : ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]
}

function localizedNumber(value: number, width: number, i18n: DateTimeI18n): string {
    const alphabet = digitAlphabet(i18n)
    return String(value).padStart(width, "0").replace(/\d/g, digit => alphabet[Number(digit)]!)
}

function normalizeAsciiDigits(value: string, i18n: DateTimeI18n): string {
    const alphabet = digitAlphabet(i18n)
    let result = ""
    for (const char of value) {
        const index = alphabet.indexOf(char)
        result += index >= 0 ? String(index) : char
    }
    const separator = internalText(i18n, "intl.date.zone.separator") || ":"
    return result
        .replace(/\u2212|\u2013|\u2014/g, "-")
        .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
        .split(separator).join(":")
}

export function localOffsetMinutes(timestamp: number, i18n: DateTimeI18n): number {
    const zone = normalizeAsciiDigits(i18n.Date(timestamp, "timeZone") || "", i18n)
    const match = /([+-])(\d{1,2})(?::(\d{1,2}))?/.exec(zone)
    if (!match) return 0
    const hours = Number(match[2])
    const minutes = Number(match[3] || 0)
    if (hours > 23 || minutes > 59) return 0
    const total = hours * 60 + minutes
    return match[1] === "-" ? -total : total
}

export function localParts(timestamp: number, i18n: DateTimeI18n): LocalParts {
    const shifted = new Date(timestamp + localOffsetMinutes(timestamp, i18n) * 60_000)
    const year = shifted.getUTCFullYear()
    const month = shifted.getUTCMonth() + 1
    const day = shifted.getUTCDate()
    return {
        year,
        month,
        day,
        weekday: shifted.getUTCDay(),
        hour: shifted.getUTCHours(),
        minute: shifted.getUTCMinutes(),
        second: shifted.getUTCSeconds(),
        dayIndex: Math.floor(Date.UTC(year, month - 1, day) / DAY_MS),
    }
}

export function formatTime(
    timestamp: number,
    i18n: DateTimeI18n,
    options: { hour12: boolean; seconds: boolean },
): string {
    const parts = localParts(timestamp, i18n)
    const minute = localizedNumber(parts.minute, 2, i18n)
    const second = options.seconds ? `:${localizedNumber(parts.second, 2, i18n)}` : ""
    if (!options.hour12) {
        return `${localizedNumber(parts.hour, 2, i18n)}:${minute}${second}`
    }
    const hour12 = parts.hour % 12 || 12
    const periods = internalList(i18n, "intl.date.time.dayPeriods", 24)
    const localizedPeriod = periods?.[parts.hour]
    const period = localizedPeriod || i18n.T(parts.hour < 12 ? "clockAm" : "clockPm", {})
    const hourText = `${localizedNumber(hour12, 2, i18n)}:${minute}${second}`
    const hourMarker = "\uE000"
    const periodMarker = "\uE001"
    let periodFirst = false
    try {
        const pattern = i18n.T("intl.date.time", {
            H: hourMarker, h: hourMarker, mm: "", ss: "", dayPeriod: periodMarker,
        })
        const hIndex = pattern.indexOf(hourMarker)
        const pIndex = pattern.indexOf(periodMarker)
        periodFirst = hIndex >= 0 && pIndex >= 0 && pIndex < hIndex
    } catch {
        // Keep the common hour-then-period order if the internal pattern is unavailable.
    }
    return periodFirst ? `${period} ${hourText}` : `${hourText} ${period}`
}

export function formatDate(timestamp: number, i18n: DateTimeI18n, format: ClockDateFormat): string {
    const parts = localParts(timestamp, i18n)
    if (format === "regional") return i18n.Date(timestamp, "monthDayYear")
    const year = localizedNumber(parts.year, 4, i18n)
    const month = localizedNumber(parts.month, 2, i18n)
    const day = localizedNumber(parts.day, 2, i18n)
    if (format === "DMY") return `${day}/${month}/${year}`
    if (format === "MDY") return `${month}/${day}/${year}`
    return `${year}-${month}-${day}`
}

export function formatClock(timestamp: number, i18n: DateTimeI18n, options: ClockFormatOptions): string | null {
    const date = options.showDate ? formatDate(timestamp, i18n, options.dateFormat) : ""
    const time = options.showTime
        ? formatTime(timestamp, i18n, { hour12: options.hour12, seconds: options.timeFormat === "HH:MM:SS" })
        : ""
    if (date && time) return `${date} · ${time}`
    return date || time || null
}

function isShortWindow(label: string | number): boolean {
    return label === "five" || label === "rolling" || (typeof label === "number" && label < 1440)
}

export function formatResetTime(
    resetAt: number,
    windowLabel: string | number,
    now: number,
    i18n: DateTimeI18n,
    hour12: boolean,
): string {
    const time = formatTime(resetAt, i18n, { hour12, seconds: false })
    if (isShortWindow(windowLabel)) {
        const dayDiff = localParts(resetAt, i18n).dayIndex - localParts(now, i18n).dayIndex
        if (dayDiff === 0) return i18n.T("resetTodayAt", { time })
        if (dayDiff === 1) return i18n.T("resetTomorrowAt", { time })
    }
    const weekdays = internalList(i18n, "intl.date.weekdays.short", 7) ?? WEEKDAYS_FALLBACK
    const weekday = weekdays[localParts(resetAt, i18n).weekday] || WEEKDAYS_FALLBACK[localParts(resetAt, i18n).weekday]!
    const day = i18n.T("weekdayDate", { weekday, date: i18n.Date(resetAt, "monthDay") })
    return i18n.T("resetOnAt", { day, time })
}

// Delay until the next second or minute tick, with a small cushion so System.Now() has advanced.
export function clockTickDelay(timestamp: number, seconds: boolean): number {
    if (seconds) return (1000 - (timestamp % 1000) + 25) / 1000
    return (60_000 - (timestamp % 60_000) + 50) / 1000
}
