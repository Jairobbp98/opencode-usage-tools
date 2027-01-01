import settings = require("./core/settings")
import { createBottomBar } from "./core/bottom-bar"
import type { BottomBarController } from "./core/bottom-bar"
import bottomBar = require("./tools/usage-bottom-bar/index")
import behavior = require("./tools/behavior/index")
import dateClock = require("./tools/date-clock/index")
import type { SettingsContext, SettingsUI } from "./types/desktop"

type BarEnvironment = Parameters<typeof bottomBar>[0]
type BehaviorEnvironment = Parameters<typeof behavior>[0]
type ClockEnvironment = Parameters<typeof dateClock>[0]
type Context = SettingsContext & BarEnvironment["ctx"] & BehaviorEnvironment["ctx"] & ClockEnvironment["ctx"]
type UI = SettingsUI & BarEnvironment["ui"] & BehaviorEnvironment["ui"] & ClockEnvironment["ui"]
type Task = BarEnvironment["task"] & BehaviorEnvironment["task"] & ClockEnvironment["task"]
type Extra = { bar: BottomBarController }

// Desktop supplies these modules and task at runtime.
declare function require(name: "@opencode/plugin"): { defineWindow(setup: (ctx: Context) => void): unknown }
declare function require(name: "@opencode/ui"): UI
declare const task: Task

const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")

export = plugin.defineWindow(ctx => {
    const bar = createBottomBar(ctx, ui)
    return settings<Context, UI, Task, Extra>(ctx, ui, task, [bottomBar, behavior, dateClock], { bar })
})
