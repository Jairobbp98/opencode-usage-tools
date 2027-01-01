import type { ClockPosition } from "../../core/bottom-bar"
import type { ClockDateFormat, ClockTimeFormat } from "../../core/datetime"

export interface ClockPreferences {
    clockVisible: boolean
    clockShowDate: boolean
    clockShowTime: boolean
    clockHour12: boolean
    clockTimeFormat: ClockTimeFormat
    clockPosition: ClockPosition
    clockDateFormat: ClockDateFormat
}
