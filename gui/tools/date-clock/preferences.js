"use strict";
const clockDefaults = {
    clockVisible: true,
    clockShowDate: true,
    clockShowTime: true,
    clockHour12: false,
    clockTimeFormat: "HH:MM",
    clockPosition: "center",
    clockDateFormat: "regional",
};
function readClockPreferences(saved) {
    const raw = saved || {};
    return {
        clockVisible: typeof raw.clockVisible === "boolean" ? raw.clockVisible : clockDefaults.clockVisible,
        clockShowDate: typeof raw.clockShowDate === "boolean" ? raw.clockShowDate : clockDefaults.clockShowDate,
        clockShowTime: typeof raw.clockShowTime === "boolean" ? raw.clockShowTime : clockDefaults.clockShowTime,
        clockHour12: typeof raw.clockHour12 === "boolean" ? raw.clockHour12 : clockDefaults.clockHour12,
        clockTimeFormat: raw.clockTimeFormat === "HH:MM:SS" ? "HH:MM:SS" : "HH:MM",
        clockPosition: raw.clockPosition === "left" || raw.clockPosition === "right" ? raw.clockPosition : "center",
        clockDateFormat: raw.clockDateFormat === "DMY" || raw.clockDateFormat === "MDY" || raw.clockDateFormat === "YMD"
            ? raw.clockDateFormat
            : "regional",
    };
}
module.exports = { clockDefaults, readClockPreferences };
