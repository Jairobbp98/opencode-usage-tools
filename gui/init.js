"use strict";
const settings = require("./core/settings");
const bottom_bar_1 = require("./core/bottom-bar");
const bottomBar = require("./tools/usage-bottom-bar/index");
const behavior = require("./tools/behavior/index");
const dateClock = require("./tools/date-clock/index");
const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");
module.exports = plugin.defineWindow(ctx => {
    const bar = (0, bottom_bar_1.createBottomBar)(ctx, ui);
    return settings(ctx, ui, task, [bottomBar, behavior, dateClock], { bar });
});
