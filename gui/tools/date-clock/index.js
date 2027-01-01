"use strict";
const clockSettings = require("./settings");
const clockPreferences = require("./preferences");
const datetime = require("../../core/datetime");
function estimateWidth(value) {
    let width = 0;
    for (const char of value)
        width += (char.codePointAt(0) ?? 0) > 0x2e7f ? 11 : 6.8;
    return width;
}
function clockTool({ ctx, ui, task, t, refresh, bar }) {
    const store = ctx.GetService("Store").Value("preferences", clockPreferences.clockDefaults);
    const system = ctx.GetService("System");
    const i18n = ctx.GetService("I18n");
    let prefs = clockPreferences.readClockPreferences(store.Get());
    let timer;
    const visible = () => prefs.clockVisible && (prefs.clockShowDate || prefs.clockShowTime);
    const position = () => prefs.clockPosition;
    const format = (maxWidth) => datetime.formatClock(system.Now(), i18n, {
        showDate: prefs.clockShowDate,
        showTime: prefs.clockShowTime,
        hour12: prefs.clockHour12,
        timeFormat: prefs.clockTimeFormat,
        dateFormat: prefs.clockDateFormat,
    });
    const widthHint = () => {
        const value = format(1000);
        return value ? Math.min(420, Math.max(48, estimateWidth(value) + 16)) : 48;
    };
    const render = (maxWidth) => {
        if (!visible())
            return null;
        const value = format(maxWidth);
        if (!value)
            return null;
        const budget = Math.max(40, Math.floor(maxWidth));
        return ui.row({
            key: "date-clock", align: "center", shrink: false, minW: 0,
            maxW: budget, label: value, help: value,
        }, [
            ui.text(value, {
                size: 12, color: "text-strong", tabular: true, noWrap: true,
                shrink: true, minW: 0, maxW: budget,
                truncate: estimateWidth(value) > budget, dir: "ltr",
            }),
        ]);
    };
    bar.setClock({ visible, position, widthHint, render });
    function cancelTimer() {
        timer?.cancel();
        timer = undefined;
    }
    function schedule() {
        cancelTimer();
        if (!visible())
            return;
        const seconds = prefs.clockShowTime && prefs.clockTimeFormat === "HH:MM:SS";
        const delay = datetime.clockTickDelay(system.Now(), seconds);
        timer = task.delay(delay, () => {
            timer = undefined;
            bar.refresh();
            schedule();
        });
    }
    store.Changed.Connect(value => {
        prefs = clockPreferences.readClockPreferences(value);
        schedule();
        bar.refresh();
        refresh();
    });
    i18n.Changed.Connect(() => bar.refresh());
    task.defer(schedule);
    return {
        id: "date-clock",
        title: () => t("dateClock"),
        render: () => clockSettings({ ui, t, store }),
    };
}
module.exports = clockTool;
