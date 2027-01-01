import test = require("node:test");
import assert = require("node:assert/strict");
import { loadRepositoryModule } from "./support/gui";

type ClockDateFormat = "regional" | "DMY" | "MDY" | "YMD";
type ClockTimeFormat = "HH:MM" | "HH:MM:SS";

interface DateTimeI18n {
    T(key: string, args?: Record<string, string | number>): string;
    Date(value: number | null | undefined, style?: string): string;
}

interface LocalParts {
    year: number;
    month: number;
    day: number;
    weekday: number;
    hour: number;
    minute: number;
    second: number;
    dayIndex: number;
}

interface ClockFormatOptions {
    showDate: boolean;
    showTime: boolean;
    hour12: boolean;
    timeFormat: ClockTimeFormat;
    dateFormat: ClockDateFormat;
}

interface DatetimeModule {
    formatTime(timestamp: number, i18n: DateTimeI18n, options: { hour12: boolean; seconds: boolean }): string;
    formatDate(timestamp: number, i18n: DateTimeI18n, format: ClockDateFormat): string;
    formatClock(timestamp: number, i18n: DateTimeI18n, options: ClockFormatOptions): string | null;
    formatResetTime(resetAt: number, windowLabel: string | number, now: number, i18n: DateTimeI18n, hour12: boolean): string;
    localParts(timestamp: number, i18n: DateTimeI18n): LocalParts;
    localOffsetMinutes(timestamp: number, i18n: DateTimeI18n): number;
    clockTickDelay(timestamp: number, seconds: boolean): number;
}

const datetime = loadRepositoryModule<DatetimeModule>("gui/core/datetime.js");

const DAY_MS = 86_400_000;
const EN_MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const ES_MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"] as const;
const EN_WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const ES_WEEKDAYS_SHORT = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] as const;

interface FakeI18nOptions {
    offsetMinutes?: number;
    offsetAt?: (timestamp: number) => number;
    zoneText?: string | ((timestamp: number) => string);
    lang?: "en" | "es";
    digits?: string;
    zoneSeparator?: string;
    dayPeriods?: readonly string[];
    weekdaysShort?: readonly string[];
    clockAm?: string;
    clockPm?: string;
    throwOnIntl?: boolean;
}

interface FakeI18n extends DateTimeI18n {
    dateCalls: Array<{ value: number | null | undefined; style: string | undefined }>;
    tCalls: string[];
}

function formatGmtOffset(totalMinutes: number): string {
    if (totalMinutes === 0) return "GMT+0";
    const sign = totalMinutes < 0 ? "-" : "+";
    const abs = Math.abs(totalMinutes);
    const hours = Math.floor(abs / 60);
    const minutes = abs % 60;
    return `GMT${sign}${hours}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""}`;
}

// Simulates the host I18n service without Intl: Date getters run in UTC, so local wall-clock
// fields come from new Date(ts + offset * 60000) and never from the test machine's timezone.
function createI18n(options: FakeI18nOptions = {}): FakeI18n {
    const lang = options.lang ?? "en";
    const offsetMinutes = options.offsetMinutes ?? 0;
    const offsetAt = options.offsetAt ?? (() => offsetMinutes);
    const digits = options.digits ?? "0123456789";
    const zoneSeparator = options.zoneSeparator ?? ":";
    const defaultDayPeriods = lang === "es"
        ? Array.from({ length: 24 }, () => "")
        : Array.from({ length: 24 }, (_, hour) => (hour < 12 ? "AM" : "PM"));
    const dayPeriods = options.dayPeriods ?? defaultDayPeriods;
    const weekdaysShort = options.weekdaysShort ?? (lang === "es" ? ES_WEEKDAYS_SHORT : EN_WEEKDAYS_SHORT);
    const monthsShort = lang === "es" ? ES_MONTHS_SHORT : EN_MONTHS_SHORT;

    const templates: Record<string, string> = {
        clockAm: options.clockAm ?? (lang === "es" ? "a. m." : "AM"),
        clockPm: options.clockPm ?? (lang === "es" ? "p. m." : "PM"),
        resetTodayAt: lang === "es" ? "Hoy a las {{time}}" : "Today at {{time}}",
        resetTomorrowAt: lang === "es" ? "Mañana a las {{time}}" : "Tomorrow at {{time}}",
        weekdayDate: lang === "es" ? "{{weekday}} {{date}}" : "{{weekday}}, {{date}}",
        resetOnAt: "{{day}} · {{time}}",
    };

    const dateCalls: FakeI18n["dateCalls"] = [];
    const tCalls: string[] = [];

    return {
        dateCalls,
        tCalls,
        T(key: string, args?: Record<string, string | number>): string {
            tCalls.push(key);
            if (key.startsWith("intl.")) {
                if (options.throwOnIntl) throw new Error(`intl catalog unavailable: ${key}`);
                if (key === "intl.date.digits") return digits;
                if (key === "intl.date.zone.separator") return zoneSeparator;
                if (key === "intl.date.time.dayPeriods") return dayPeriods.join("|");
                if (key === "intl.date.weekdays.short") return weekdaysShort.join("|");
                throw new Error(`Unexpected intl key: ${key}`);
            }
            const template = templates[key];
            if (template === undefined) throw new Error(`Unexpected translation key: ${key}`);
            return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(args?.[name] ?? ""));
        },
        Date(value: number | null | undefined, style?: string): string {
            dateCalls.push({ value, style });
            if (value === null || value === undefined) return "";
            if (style === "timeZone") {
                if (options.zoneText !== undefined) {
                    return typeof options.zoneText === "function" ? options.zoneText(value) : options.zoneText;
                }
                return formatGmtOffset(offsetAt(value));
            }
            const shifted = new Date(value + offsetAt(value) * 60_000);
            const year = shifted.getUTCFullYear();
            const monthIndex = shifted.getUTCMonth();
            const day = shifted.getUTCDate();
            if (style === "monthDayYear") {
                const month = monthsShort[monthIndex]!;
                return lang === "es" ? `${day} ${month} ${year}` : `${month} ${day}, ${year}`;
            }
            if (style === "monthDay") {
                const month = monthsShort[monthIndex]!;
                return lang === "es" ? `${day} ${month}` : `${month} ${day}`;
            }
            throw new Error(`Unexpected Date style: ${String(style)}`);
        },
    };
}

function localTimestamp(
    offsetMinutes: number,
    year: number,
    month: number,
    day: number,
    hour: number,
    minute = 0,
    second = 0,
): number {
    return Date.UTC(year, month - 1, day, hour, minute, second) - offsetMinutes * 60_000;
}

function dayIndexOf(year: number, month: number, day: number): number {
    return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

function assertClose(actual: number, expected: number, tolerance = 1e-9): void {
    assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} to be close to ${expected}`);
}

test("localParts returns local wall-clock fields, weekday and calendar dayIndex", () => {
    const i18n = createI18n({ offsetMinutes: -360 });
    const ts = localTimestamp(-360, 2027, 1, 5, 14, 35, 42);
    assert.equal(new Date(ts).toISOString(), "2027-01-05T20:35:42.000Z");
    assert.deepEqual(datetime.localParts(ts, i18n), {
        year: 2027,
        month: 1,
        day: 5,
        weekday: 2,
        hour: 14,
        minute: 35,
        second: 42,
        dayIndex: dayIndexOf(2027, 1, 5),
    });

    // Local New Year after UTC New Year in UTC+2: Dec 31 23:45 -> Jan 1 00:30 is one calendar day.
    const utcNewYear = createI18n({ offsetMinutes: 120 });
    const dec31 = localTimestamp(120, 2026, 12, 31, 23, 45, 0);
    const jan1 = localTimestamp(120, 2027, 1, 1, 0, 30, 0);
    assert.equal(new Date(dec31).toISOString(), "2026-12-31T21:45:00.000Z");
    assert.equal(new Date(jan1).toISOString(), "2026-12-31T22:30:00.000Z");
    const before = datetime.localParts(dec31, utcNewYear);
    const after = datetime.localParts(jan1, utcNewYear);
    assert.deepEqual([before.year, before.month, before.day, before.weekday, before.hour], [2026, 12, 31, 4, 23]);
    assert.deepEqual([after.year, after.month, after.day, after.weekday, after.hour], [2027, 1, 1, 5, 0]);
    assert.equal(after.dayIndex - before.dayIndex, 1);
});

test("formatTime renders all four hour-cycle and precision combinations in local time", () => {
    // UTC-6: local 14:35:42 is 20:35:42 UTC.
    const minusSix = createI18n({ offsetMinutes: -360 });
    const afternoon = localTimestamp(-360, 2027, 1, 5, 14, 35, 42);
    assert.equal(datetime.formatTime(afternoon, minusSix, { hour12: false, seconds: false }), "14:35");
    assert.equal(datetime.formatTime(afternoon, minusSix, { hour12: false, seconds: true }), "14:35:42");
    assert.equal(datetime.formatTime(afternoon, minusSix, { hour12: true, seconds: false }), "02:35 PM");
    assert.equal(datetime.formatTime(afternoon, minusSix, { hour12: true, seconds: true }), "02:35:42 PM");

    // UTC+2: local 00:15:05 on Jan 5 is still 22:15:05 UTC on Jan 4.
    const plusTwo = createI18n({ offsetMinutes: 120 });
    const afterMidnight = localTimestamp(120, 2027, 1, 5, 0, 15, 5);
    assert.equal(new Date(afterMidnight).getUTCDate(), 4);
    assert.equal(datetime.localParts(afterMidnight, plusTwo).day, 5);
    assert.equal(datetime.formatTime(afterMidnight, plusTwo, { hour12: false, seconds: false }), "00:15");
    assert.equal(datetime.formatTime(afterMidnight, plusTwo, { hour12: false, seconds: true }), "00:15:05");
    assert.equal(datetime.formatTime(afterMidnight, plusTwo, { hour12: true, seconds: false }), "12:15 AM");
    assert.equal(datetime.formatTime(afterMidnight, plusTwo, { hour12: true, seconds: true }), "12:15:05 AM");
});

test("formatTime maps midnight, noon and AM/PM boundaries using local hours rather than UTC hours", () => {
    const utc = createI18n({ offsetMinutes: 0 });
    const midnight = Date.UTC(2027, 0, 5, 0, 0, 0);
    assert.equal(datetime.formatTime(midnight, utc, { hour12: false, seconds: true }), "00:00:00");
    assert.equal(datetime.formatTime(midnight, utc, { hour12: true, seconds: false }), "12:00 AM");
    assert.equal(datetime.formatTime(midnight, utc, { hour12: true, seconds: true }), "12:00:00 AM");

    const beforeNoon = Date.UTC(2027, 0, 5, 11, 59, 59);
    assert.equal(datetime.formatTime(beforeNoon, utc, { hour12: true, seconds: false }), "11:59 AM");
    assert.equal(datetime.formatTime(beforeNoon, utc, { hour12: true, seconds: true }), "11:59:59 AM");

    const noon = Date.UTC(2027, 0, 5, 12, 0, 0);
    assert.equal(datetime.formatTime(noon, utc, { hour12: false, seconds: false }), "12:00");
    assert.equal(datetime.formatTime(noon, utc, { hour12: true, seconds: false }), "12:00 PM");
    assert.equal(datetime.formatTime(noon, utc, { hour12: true, seconds: true }), "12:00:00 PM");

    const endOfDay = Date.UTC(2027, 0, 5, 23, 59, 59);
    assert.equal(datetime.formatTime(endOfDay, utc, { hour12: false, seconds: true }), "23:59:59");
    assert.equal(datetime.formatTime(endOfDay, utc, { hour12: true, seconds: false }), "11:59 PM");
    assert.equal(datetime.formatTime(endOfDay, utc, { hour12: true, seconds: true }), "11:59:59 PM");

    // Local morning when UTC is afternoon: 08:30 at UTC-6 is 14:30 UTC (must be AM, not PM).
    const morningLocal = localTimestamp(-360, 2027, 1, 5, 8, 30, 0);
    assert.equal(new Date(morningLocal).getUTCHours(), 14);
    assert.equal(datetime.formatTime(morningLocal, createI18n({ offsetMinutes: -360 }), { hour12: true, seconds: false }), "08:30 AM");

    // Local afternoon when UTC is morning: 15:30 at UTC+9 is 06:30 UTC (must be PM, not AM).
    const afternoonLocal = localTimestamp(540, 2027, 1, 5, 15, 30, 0);
    assert.equal(new Date(afternoonLocal).getUTCHours(), 6);
    assert.equal(datetime.formatTime(afternoonLocal, createI18n({ offsetMinutes: 540 }), { hour12: true, seconds: false }), "03:30 PM");
});

test("localOffsetMinutes parses half-hour, hours-only and zero offsets and shifts wall-clock fields", () => {
    const plusFiveThirty = createI18n({ offsetMinutes: 330 });
    const indiaTs = localTimestamp(330, 2027, 1, 5, 14, 35, 42);
    assert.equal(datetime.localOffsetMinutes(indiaTs, plusFiveThirty), 330);
    assert.equal(new Date(indiaTs).toISOString(), "2027-01-05T09:05:42.000Z");
    assert.equal(datetime.formatTime(indiaTs, plusFiveThirty, { hour12: false, seconds: true }), "14:35:42");
    assert.equal(datetime.localParts(indiaTs, plusFiveThirty).minute, 35);

    const minusThreeThirty = createI18n({ offsetMinutes: -210 });
    const newfoundlandTs = localTimestamp(-210, 2027, 1, 5, 0, 15, 5);
    assert.equal(datetime.localOffsetMinutes(newfoundlandTs, minusThreeThirty), -210);
    assert.equal(datetime.formatTime(newfoundlandTs, minusThreeThirty, { hour12: false, seconds: true }), "00:15:05");
    assert.equal(datetime.formatTime(newfoundlandTs, minusThreeThirty, { hour12: true, seconds: true }), "12:15:05 AM");

    assert.equal(datetime.localOffsetMinutes(0, createI18n({ zoneText: "UTC-03:30" })), -210);
    assert.equal(datetime.localOffsetMinutes(0, createI18n({ zoneText: "GMT-6" })), -360);
    assert.equal(datetime.localOffsetMinutes(0, createI18n({ zoneText: "GMT+9" })), 540);
    for (const zone of ["GMT+0", "GMT", "GMT+00:00", "UTC", ""]) {
        const i18n = createI18n({ zoneText: zone });
        assert.equal(datetime.localOffsetMinutes(1_800_000_000_000, i18n), 0, `zone ${JSON.stringify(zone)}`);
    }
});

test("localOffsetMinutes normalizes localized digits, Unicode minus signs, separators and bidi marks", () => {
    const arabicDigits = "٠١٢٣٤٥٦٧٨٩";
    const i18n = createI18n({ digits: arabicDigits, zoneText: "\u200fGMT−٥:٣٠" });
    const ts = localTimestamp(-330, 2027, 1, 5, 14, 35, 42);
    assert.equal(datetime.localOffsetMinutes(ts, i18n), -330);
    assert.equal(datetime.localParts(ts, i18n).hour, 14);
    assert.equal(datetime.formatTime(ts, i18n, { hour12: false, seconds: true }), "١٤:٣٥:٤٢");
    assert.equal(datetime.formatTime(ts, i18n, { hour12: true, seconds: false }), "٠٢:٣٥ PM");
    assert.equal(datetime.formatDate(ts, i18n, "DMY"), "٠٥/٠١/٢٠٢٧");
    assert.equal(datetime.formatDate(ts, i18n, "YMD"), "٢٠٢٧-٠١-٠٥");

    const fullwidthSeparator = createI18n({
        digits: arabicDigits,
        zoneSeparator: "：",
        zoneText: "\u202aGMT+٥：٣٠\u202c",
    });
    assert.equal(datetime.localOffsetMinutes(ts, fullwidthSeparator), 330);
    assert.equal(datetime.localOffsetMinutes(ts, createI18n({ zoneText: "GMT\u20135:30" })), -330);
    assert.equal(datetime.localOffsetMinutes(ts, createI18n({ zoneText: "GMT\u20143:30" })), -210);

    // Rejects out-of-range fields and falls back to ASCII digits if the alphabet is malformed.
    assert.equal(datetime.localOffsetMinutes(ts, createI18n({ zoneText: "GMT+24:00" })), 0);
    assert.equal(datetime.localOffsetMinutes(ts, createI18n({ zoneText: "GMT+5:60" })), 0);
    const badAlphabet = createI18n({ digits: "01", zoneText: "GMT-05:30", offsetMinutes: -330 });
    assert.equal(datetime.localOffsetMinutes(ts, badAlphabet), -330);
    assert.equal(datetime.formatTime(ts, badAlphabet, { hour12: false, seconds: false }), "14:35");
});

test("localOffsetMinutes and localParts follow offset changes at a DST transition", () => {
    // US Eastern spring-forward: 2027-03-14 07:00 UTC switches from UTC-5 (-300) to UTC-4 (-240).
    const switchUtc = Date.UTC(2027, 2, 14, 7, 0, 0);
    const i18n = createI18n({ offsetAt: ts => (ts < switchUtc ? -300 : -240) });
    assert.equal(datetime.localOffsetMinutes(switchUtc - 1, i18n), -300);
    assert.equal(datetime.localOffsetMinutes(switchUtc, i18n), -240);

    const justBefore = datetime.localParts(switchUtc - 1, i18n);
    assert.deepEqual([justBefore.month, justBefore.day, justBefore.hour, justBefore.minute, justBefore.second], [3, 14, 1, 59, 59]);
    const atSwitch = datetime.localParts(switchUtc, i18n);
    assert.deepEqual([atSwitch.month, atSwitch.day, atSwitch.hour, atSwitch.minute, atSwitch.second], [3, 14, 3, 0, 0]);
    assert.equal(atSwitch.dayIndex, justBefore.dayIndex);

    assert.equal(datetime.formatTime(switchUtc - 30 * 60_000, i18n, { hour12: true, seconds: false }), "01:30 AM");
    assert.equal(datetime.formatTime(switchUtc + 30 * 60_000, i18n, { hour12: true, seconds: false }), "03:30 AM");
});

test("formatTime picks dayPeriods by local 24-hour index, including distinct midnight and noon labels", () => {
    const jaPeriods = Array.from({ length: 24 }, (_, hour) => (hour < 12 ? "午前" : "午後"));
    const tokyo = createI18n({ offsetMinutes: 540, dayPeriods: jaPeriods });
    // 13:15 in Tokyo is 04:15 UTC: 午後 must win over the UTC morning hour.
    const tokyoAfternoon = localTimestamp(540, 2027, 1, 5, 13, 15, 0);
    assert.equal(new Date(tokyoAfternoon).getUTCHours(), 4);
    assert.equal(datetime.formatTime(tokyoAfternoon, tokyo, { hour12: true, seconds: false }), "01:15 午後");
    // 00:30 in Tokyo is 15:30 UTC the previous day: 午前 must win over UTC 15.
    const tokyoAfterMidnight = localTimestamp(540, 2027, 1, 5, 0, 30, 0);
    assert.equal(new Date(tokyoAfterMidnight).getUTCHours(), 15);
    assert.equal(datetime.formatTime(tokyoAfterMidnight, tokyo, { hour12: true, seconds: true }), "12:30:00 午前");

    const customPeriods = Array.from({ length: 24 }, (_, hour) => {
        if (hour === 0) return "midnight";
        if (hour === 12) return "noon";
        return `p${hour}`;
    });
    const custom = createI18n({ offsetMinutes: 0, dayPeriods: customPeriods });
    assert.equal(datetime.formatTime(Date.UTC(2027, 0, 5, 12, 5, 0), custom, { hour12: true, seconds: false }), "12:05 noon");
    // Midnight has hour12 === 12 too, but must read index 0, not index 12.
    assert.equal(datetime.formatTime(Date.UTC(2027, 0, 5, 0, 5, 0), custom, { hour12: true, seconds: false }), "12:05 midnight");
    assert.equal(datetime.formatTime(Date.UTC(2027, 0, 5, 13, 5, 0), custom, { hour12: true, seconds: false }), "01:05 p13");
    assert.equal(datetime.formatTime(Date.UTC(2027, 0, 5, 1, 5, 0), custom, { hour12: true, seconds: false }), "01:05 p1");
});

test("formatTime falls back to clockAm and clockPm when dayPeriods are empty or malformed", () => {
    // Spanish H23 exposes 24 empty day-period strings; clockAm/clockPm supply a. m. / p. m.
    const spanish = createI18n({ lang: "es", offsetMinutes: -360 });
    assert.equal(datetime.formatTime(localTimestamp(-360, 2027, 1, 5, 14, 35, 0), spanish, { hour12: true, seconds: false }), "02:35 p. m.");
    assert.equal(datetime.formatTime(localTimestamp(-360, 2027, 1, 5, 0, 15, 0), spanish, { hour12: true, seconds: false }), "12:15 a. m.");
    assert.equal(datetime.formatTime(localTimestamp(-360, 2027, 1, 5, 12, 0, 0), spanish, { hour12: true, seconds: true }), "12:00:00 p. m.");
    // 24-hour mode never appends a day period.
    assert.equal(datetime.formatTime(localTimestamp(-360, 2027, 1, 5, 14, 35, 0), spanish, { hour12: false, seconds: false }), "14:35");

    // A list with the wrong entry count is rejected and falls back to clockAm/clockPm.
    const wrongLength = createI18n({
        offsetMinutes: 0,
        dayPeriods: ["AM", "PM"],
        clockAm: "ante meridiem",
        clockPm: "post meridiem",
    });
    assert.equal(datetime.formatTime(Date.UTC(2027, 0, 5, 15, 0, 0), wrongLength, { hour12: true, seconds: false }), "03:00 post meridiem");
    assert.equal(datetime.formatTime(Date.UTC(2027, 0, 5, 9, 0, 0), wrongLength, { hour12: true, seconds: false }), "09:00 ante meridiem");
});

test("formatting degrades gracefully to ASCII digits and fallback weekdays when intl keys throw", () => {
    const i18n = createI18n({ offsetMinutes: -360, throwOnIntl: true });
    const ts = localTimestamp(-360, 2027, 1, 5, 14, 35, 42);
    assert.equal(datetime.localOffsetMinutes(ts, i18n), -360);
    assert.equal(datetime.formatTime(ts, i18n, { hour12: false, seconds: true }), "14:35:42");
    assert.equal(datetime.formatTime(ts, i18n, { hour12: true, seconds: false }), "02:35 PM");
    assert.equal(
        datetime.formatResetTime(ts, "weekly", ts - 86_400_000, i18n, false),
        "Tue, Jan 5 · 14:35",
    );
});

test("formatDate formats local calendar dates in regional, DMY, MDY and YMD styles", () => {
    // Local Jan 5 00:15 at UTC+2 is Jan 4 22:15 UTC: local date is one day ahead of UTC date.
    const plusTwo = createI18n({ offsetMinutes: 120 });
    const earlyLocal = localTimestamp(120, 2027, 1, 5, 0, 15, 5);
    assert.equal(new Date(earlyLocal).toISOString(), "2027-01-04T22:15:05.000Z");
    assert.equal(datetime.formatDate(earlyLocal, plusTwo, "DMY"), "05/01/2027");
    assert.equal(datetime.formatDate(earlyLocal, plusTwo, "MDY"), "01/05/2027");
    assert.equal(datetime.formatDate(earlyLocal, plusTwo, "YMD"), "2027-01-05");
    assert.equal(datetime.formatDate(earlyLocal, plusTwo, "regional"), "Jan 5, 2027");
    const regionalCalls = plusTwo.dateCalls.filter(call => call.style === "monthDayYear");
    assert.deepEqual(regionalCalls, [{ value: earlyLocal, style: "monthDayYear" }]);

    // Local Jan 5 20:15 at UTC-6 is Jan 6 02:15 UTC: local date is one day behind UTC date.
    const minusSix = createI18n({ offsetMinutes: -360 });
    const lateLocal = localTimestamp(-360, 2027, 1, 5, 20, 15, 5);
    assert.equal(new Date(lateLocal).toISOString(), "2027-01-06T02:15:05.000Z");
    assert.equal(datetime.formatDate(lateLocal, minusSix, "DMY"), "05/01/2027");
    assert.equal(datetime.formatDate(lateLocal, minusSix, "MDY"), "01/05/2027");
    assert.equal(datetime.formatDate(lateLocal, minusSix, "YMD"), "2027-01-05");
    assert.equal(datetime.formatDate(lateLocal, minusSix, "regional"), "Jan 5, 2027");

    const spanish = createI18n({ lang: "es", offsetMinutes: 120 });
    assert.equal(datetime.formatDate(earlyLocal, spanish, "regional"), "5 ene 2027");
});

test("formatClock joins date and time with a middle dot, returns single parts alone, or null", () => {
    const i18n = createI18n({ offsetMinutes: -360 });
    const ts = localTimestamp(-360, 2027, 1, 5, 14, 35, 42);
    const base: ClockFormatOptions = {
        showDate: true,
        showTime: true,
        hour12: false,
        timeFormat: "HH:MM",
        dateFormat: "MDY",
    };

    assert.equal(datetime.formatClock(ts, i18n, base), "01/05/2027 · 14:35");
    assert.equal(datetime.formatClock(ts, i18n, { ...base, timeFormat: "HH:MM:SS" }), "01/05/2027 · 14:35:42");
    assert.equal(datetime.formatClock(ts, i18n, { ...base, hour12: true }), "01/05/2027 · 02:35 PM");
    assert.equal(datetime.formatClock(ts, i18n, { ...base, hour12: true, timeFormat: "HH:MM:SS", dateFormat: "YMD" }), "2027-01-05 · 02:35:42 PM");
    assert.equal(datetime.formatClock(ts, i18n, { ...base, showTime: false, dateFormat: "DMY" }), "05/01/2027");
    assert.equal(datetime.formatClock(ts, i18n, { ...base, showTime: false, dateFormat: "regional" }), "Jan 5, 2027");
    assert.equal(datetime.formatClock(ts, i18n, { ...base, showDate: false }), "14:35");
    assert.equal(datetime.formatClock(ts, i18n, { ...base, showDate: false, hour12: true, timeFormat: "HH:MM:SS" }), "02:35:42 PM");
    assert.equal(datetime.formatClock(ts, i18n, { ...base, showDate: false, showTime: false }), null);
});

test("formatResetTime shows Today for short windows resetting later on the same local day", () => {
    const now = localTimestamp(-360, 2027, 1, 5, 14, 0, 0); // UTC Jan 5 20:00
    const resetAt = localTimestamp(-360, 2027, 1, 5, 19, 30, 42); // UTC Jan 6 01:30:42 (next UTC date, same local date)
    assert.equal(new Date(now).getUTCDate(), 5);
    assert.equal(new Date(resetAt).getUTCDate(), 6);

    const english = createI18n({ offsetMinutes: -360 });
    for (const label of ["five", "rolling", 300, 60, 1439] as Array<string | number>) {
        assert.equal(datetime.formatResetTime(resetAt, label, now, english, false), "Today at 19:30", `label ${String(label)}`);
        assert.equal(datetime.formatResetTime(resetAt, label, now, english, true), "Today at 07:30 PM", `label ${String(label)} 12h`);
    }

    const spanish = createI18n({ lang: "es", offsetMinutes: -360 });
    assert.equal(datetime.formatResetTime(resetAt, "five", now, spanish, false), "Hoy a las 19:30");
    assert.equal(datetime.formatResetTime(resetAt, "rolling", now, spanish, true), "Hoy a las 07:30 p. m.");
});

test("formatResetTime shows Tomorrow after local midnight even when UTC calendar date diff is 0 or 2", () => {
    // Case A: UTC+2 straddling local midnight but staying on the same UTC date (UTC date diff 0).
    const plusTwo = createI18n({ offsetMinutes: 120 });
    const nowA = localTimestamp(120, 2027, 1, 5, 23, 0, 0); // UTC Jan 5 21:00 -> local Jan 5 23:00
    const resetA = localTimestamp(120, 2027, 1, 6, 0, 30, 0); // UTC Jan 5 22:30 -> local Jan 6 00:30
    assert.equal(new Date(nowA).getUTCDate(), new Date(resetA).getUTCDate());
    assert.equal(datetime.localParts(resetA, plusTwo).dayIndex - datetime.localParts(nowA, plusTwo).dayIndex, 1);
    for (const label of ["five", "rolling", 300]) {
        assert.equal(datetime.formatResetTime(resetA, label, nowA, plusTwo, false), "Tomorrow at 00:30");
        assert.equal(datetime.formatResetTime(resetA, label, nowA, plusTwo, true), "Tomorrow at 12:30 AM");
    }
    const spanishPlusTwo = createI18n({ lang: "es", offsetMinutes: 120 });
    assert.equal(datetime.formatResetTime(resetA, "five", nowA, spanishPlusTwo, false), "Mañana a las 00:30");

    // Case B: UTC+14 where now is Jan 4 UTC (Jan 5 local) and resetAt is Jan 6 UTC (Jan 6 local): UTC date diff 2, local dayDiff 1.
    const plusFourteen = createI18n({ offsetMinutes: 840 });
    const nowB = Date.UTC(2027, 0, 4, 23, 30, 0);
    const resetB = Date.UTC(2027, 0, 6, 1, 0, 0);
    assert.equal(new Date(nowB).getUTCDate(), 4);
    assert.equal(new Date(resetB).getUTCDate(), 6);
    assert.deepEqual(
        [datetime.localParts(nowB, plusFourteen).day, datetime.localParts(resetB, plusFourteen).day],
        [5, 6],
    );
    assert.equal(datetime.formatResetTime(resetB, "five", nowB, plusFourteen, false), "Tomorrow at 15:00");
    assert.equal(datetime.formatResetTime(resetB, 300, nowB, plusFourteen, true), "Tomorrow at 03:00 PM");
});

test("formatResetTime computes day differences across DST spring-forward and fall-back days", () => {
    // Spring-forward (23-hour local day on Mar 14): EST (-300) -> EDT (-240) at 07:00 UTC.
    const springSwitch = Date.UTC(2027, 2, 14, 7, 0, 0);
    const spring = createI18n({ offsetAt: ts => (ts < springSwitch ? -300 : -240) });
    const nowSpring = Date.UTC(2027, 2, 14, 6, 30, 0); // local Mar 14 01:30 EST
    const afterGap = Date.UTC(2027, 2, 14, 7, 30, 0); // local Mar 14 03:30 EDT (1 real hour later, 2 wall hours later)
    assert.equal(datetime.formatResetTime(afterGap, "five", nowSpring, spring, false), "Today at 03:30");

    const nextMorningSpring = Date.UTC(2027, 2, 15, 4, 15, 0); // local Mar 15 00:15 EDT (only 21h45m of real elapsed time)
    assert.ok(nextMorningSpring - nowSpring < DAY_MS);
    assert.equal(datetime.formatResetTime(nextMorningSpring, "five", nowSpring, spring, false), "Tomorrow at 00:15");

    // Fall-back (25-hour local day on Nov 7): EDT (-240) -> EST (-300) at 06:00 UTC.
    const fallSwitch = Date.UTC(2027, 10, 7, 6, 0, 0);
    const fall = createI18n({ offsetAt: ts => (ts < fallSwitch ? -240 : -300) });
    const nowFall = Date.UTC(2027, 10, 7, 5, 30, 0); // local Nov 7 01:30 EDT
    const repeatedHour = Date.UTC(2027, 10, 7, 6, 30, 0); // local Nov 7 01:30 EST (same wall time, 1h later)
    assert.equal(datetime.formatResetTime(repeatedHour, "five", nowFall, fall, false), "Today at 01:30");

    const nextLocalDayUnder24h = Date.UTC(2027, 10, 8, 5, 15, 0); // local Nov 8 00:15 EST (23h45m real elapsed)
    assert.ok(nextLocalDayUnder24h - nowFall < DAY_MS);
    assert.equal(datetime.formatResetTime(nextLocalDayUnder24h, "rolling", nowFall, fall, false), "Tomorrow at 00:15");

    const nextLocalDayOver24h = Date.UTC(2027, 10, 8, 6, 15, 0); // local Nov 8 01:15 EST (24h45m real elapsed, still next calendar day)
    assert.ok(nextLocalDayOver24h - nowFall > DAY_MS);
    assert.equal(datetime.formatResetTime(nextLocalDayOver24h, 300, nowFall, fall, true), "Tomorrow at 01:15 AM");
});

test("formatResetTime shows weekday, date and time for weekly, monthly, long and multi-day windows", () => {
    const english = createI18n({ offsetMinutes: -360 });
    const now = localTimestamp(-360, 2027, 1, 4, 14, 0, 0); // Monday Jan 4 14:00 local
    const tuesdayReset = localTimestamp(-360, 2027, 1, 5, 14, 35, 42); // Tuesday Jan 5 14:35:42 local (tomorrow)

    // Weekly resetting tomorrow must NOT use resetTomorrowAt.
    assert.equal(datetime.formatResetTime(tuesdayReset, "weekly", now, english, false), "Tue, Jan 5 · 14:35");
    assert.equal(datetime.formatResetTime(tuesdayReset, "weekly", now, english, true), "Tue, Jan 5 · 02:35 PM");
    // Long numeric window (7 days in minutes) also uses weekday + date + time.
    assert.equal(datetime.formatResetTime(tuesdayReset, 10080, now, english, false), "Tue, Jan 5 · 14:35");
    assert.ok(english.dateCalls.some(call => call.style === "monthDay" && call.value === tuesdayReset));
    assert.ok(!english.dateCalls.some(call => call.style === "monthDay" && call.value === now));

    // Monthly resetting later today still shows weekday + date + time.
    const mondayEvening = localTimestamp(-360, 2027, 1, 4, 18, 20, 0);
    assert.equal(datetime.formatResetTime(mondayEvening, "monthly", now, english, false), "Mon, Jan 4 · 18:20");
    assert.equal(datetime.formatResetTime(mondayEvening, "monthly", now, english, true), "Mon, Jan 4 · 06:20 PM");

    // Spanish weekdayDate joins with a space (no comma) and uses localized weekday/month names.
    const spanish = createI18n({ lang: "es", offsetMinutes: -360 });
    assert.equal(datetime.formatResetTime(tuesdayReset, "weekly", now, spanish, true), "mar 5 ene · 02:35 p. m.");
    assert.equal(datetime.formatResetTime(mondayEvening, "monthly", now, spanish, false), "lun 4 ene · 18:20");

    // Short numeric windows only special-case dayDiff 0 and 1: 3 days away or yesterday fall back.
    const nowTuesday = localTimestamp(-360, 2027, 1, 5, 14, 0, 0);
    const fridayInThreeDays = localTimestamp(-360, 2027, 1, 8, 9, 15, 0);
    assert.equal(datetime.formatResetTime(fridayInThreeDays, 300, nowTuesday, english, false), "Fri, Jan 8 · 09:15");
    assert.equal(datetime.formatResetTime(fridayInThreeDays, 60, nowTuesday, english, true), "Fri, Jan 8 · 09:15 AM");
    const yesterdayLate = localTimestamp(-360, 2027, 1, 4, 23, 0, 0);
    assert.equal(datetime.formatResetTime(yesterdayLate, "five", nowTuesday, english, false), "Mon, Jan 4 · 23:00");

    // Numeric short-window boundary is strictly below 1440 minutes.
    const sameDay1800 = localTimestamp(-360, 2027, 1, 5, 18, 0, 0);
    assert.equal(datetime.formatResetTime(sameDay1800, 1439, nowTuesday, english, false), "Today at 18:00");
    assert.equal(datetime.formatResetTime(sameDay1800, 1440, nowTuesday, english, false), "Tue, Jan 5 · 18:00");
});

test("clockTickDelay returns the next-second and next-minute delays with cushion at exact multiples", () => {
    const exactMinute = 1_800_000_000_000; // divisible by both 1000 and 60000

    const secondDelay = datetime.clockTickDelay(exactMinute, true);
    assert.equal(secondDelay, (1000 - (exactMinute % 1000) + 25) / 1000);
    assertClose(secondDelay, 1.025);
    assert.ok(secondDelay > 0 && secondDelay <= 1.025);
    assert.ok(exactMinute + secondDelay * 1000 > exactMinute + 1000);

    const minuteDelay = datetime.clockTickDelay(exactMinute, false);
    assert.equal(minuteDelay, (60_000 - (exactMinute % 60_000) + 50) / 1000);
    assertClose(minuteDelay, 60.05);
    assert.ok(minuteDelay > 0 && minuteDelay <= 60.05);
    assert.ok(exactMinute + minuteDelay * 1000 > exactMinute + 60_000);
});

test("clockTickDelay lands just past upcoming boundaries for mid-interval and fractional-ms timestamps", () => {
    const base = 1_800_000_000_000;

    // 250 ms past an exact minute.
    const quarterSecondIn = base + 250;
    const secondsAt250 = datetime.clockTickDelay(quarterSecondIn, true);
    assert.equal(secondsAt250, (1000 - (quarterSecondIn % 1000) + 25) / 1000);
    assertClose(secondsAt250, 0.775);
    assert.ok(quarterSecondIn + secondsAt250 * 1000 > quarterSecondIn - 250 + 1000);
    assertClose(datetime.clockTickDelay(quarterSecondIn, false), (60_000 - 250 + 50) / 1000);

    // 1 ms before the next minute (and 999 ms into the current second).
    const lastMillisecond = base + 59_999;
    const secondsAtEnd = datetime.clockTickDelay(lastMillisecond, true);
    const minutesAtEnd = datetime.clockTickDelay(lastMillisecond, false);
    assertClose(secondsAtEnd, 0.026);
    assertClose(minutesAtEnd, 0.051);
    assert.ok(lastMillisecond + secondsAtEnd * 1000 > base + 60_000);
    assert.ok(lastMillisecond + minutesAtEnd * 1000 > base + 60_000);

    // Fractional millisecond timestamps, including just before a boundary.
    for (const ts of [base + 123.456, base + 999.999, base + 59_999.75, base + 59_999.999]) {
        const nextSecond = (Math.floor(ts / 1000) + 1) * 1000;
        const nextMinute = (Math.floor(ts / 60_000) + 1) * 60_000;

        const sDelay = datetime.clockTickDelay(ts, true);
        assert.equal(sDelay, (1000 - (ts % 1000) + 25) / 1000);
        assert.ok(sDelay > 0 && sDelay <= 1.025);
        assert.ok(ts + sDelay * 1000 > nextSecond);
        assertClose(ts + sDelay * 1000, nextSecond + 25, 0.01);

        const mDelay = datetime.clockTickDelay(ts, false);
        assert.equal(mDelay, (60_000 - (ts % 60_000) + 50) / 1000);
        assert.ok(mDelay > 0 && mDelay <= 60.05);
        assert.ok(ts + mDelay * 1000 > nextMinute);
        assertClose(ts + mDelay * 1000, nextMinute + 50, 0.01);
    }

    // Sweep across the whole minute with deterministic fractional offsets.
    for (let index = 0; index < 200; index++) {
        const ts = base + ((index * 307.13) % 60_000);
        const nextSecond = (Math.floor(ts / 1000) + 1) * 1000;
        const nextMinute = (Math.floor(ts / 60_000) + 1) * 60_000;
        const sDelay = datetime.clockTickDelay(ts, true);
        const mDelay = datetime.clockTickDelay(ts, false);
        assert.ok(sDelay > 0 && sDelay <= 1.025);
        assert.ok(ts + sDelay * 1000 > nextSecond && ts + sDelay * 1000 <= nextSecond + 25.01);
        assert.ok(mDelay > 0 && mDelay <= 60.05);
        assert.ok(ts + mDelay * 1000 > nextMinute && ts + mDelay * 1000 <= nextMinute + 50.01);
    }
});

test("formatTime places dayPeriod before the hour when the locale time pattern puts it first", () => {
    const base = createI18n({
        offsetMinutes: -360,
        dayPeriods: Array.from({ length: 24 }, (_unused, hour) => hour < 12 ? "午前" : "午後"),
    });
    const i18n: DateTimeI18n = {
        T(key: string, args?: Record<string, string | number>): string {
            if (key === "intl.date.time") {
                return "{{dayPeriod}}{{h}}:{{mm}}".replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(args?.[name] ?? ""));
            }
            return base.T(key, args);
        },
        Date(value: number | null | undefined, style?: string): string {
            return base.Date(value, style);
        },
    };
    const timestamp = Date.UTC(2027, 0, 5, 20, 35, 0); // 14:35 in UTC-6
    assert.equal(datetime.formatTime(timestamp, i18n, { hour12: true, seconds: false }), "午後 02:35");
    assert.equal(datetime.formatTime(timestamp, i18n, { hour12: true, seconds: true }), "午後 02:35:00");
});
