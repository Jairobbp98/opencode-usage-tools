import test = require("node:test");
import assert = require("node:assert/strict");
import { control, isUiNode, testWindow } from "./support/desktop";
import type { UiNode, UiProps } from "./support/desktop";
import { loadRepositoryModule } from "./support/gui";

const { clockTickDelay } = loadRepositoryModule<{
    clockTickDelay(timestamp: number, seconds: boolean): number;
}>("gui/core/datetime.js");

// Tuesday 2027-01-05 20:35:42 UTC == 14:35:42 in UTC-6 (mock default offset).
const BASE_TIME = Date.UTC(2027, 0, 5, 20, 35, 42);

function walk(node: unknown, visit: (item: UiNode) => void): void {
    if (isUiNode(node)) {
        visit(node);
        for (const arg of node.args) walk(arg, visit);
    } else if (Array.isArray(node)) {
        for (const item of node) walk(item, visit);
    }
}

function allText(node: unknown): string {
    const parts: string[] = [];
    walk(node, item => {
        if (item.type === "text" && typeof item.args[0] === "string") parts.push(item.args[0]);
    });
    return parts.join(" ");
}

function nodeWithKey(node: unknown, key: string): UiNode | undefined {
    let found: UiNode | undefined;
    walk(node, item => {
        const props = item.args[0];
        if (!found && props && typeof props === "object" && (props as UiProps).key === key) found = item;
    });
    return found;
}

function clockText(window: ReturnType<typeof testWindow>, width = 1200): string {
    const node = nodeWithKey(window.bar(width), "date-clock");
    return node ? allText(node) : "";
}

function openClockSettings(window: ReturnType<typeof testWindow>): void {
    control(window.page.render(), "date-clock")!.onPress!();
}

test("Date & Clock muestra centro por defecto y ofrece 12/24 h, HH:MM, HH:MM:SS, fecha y posición", async () => {
    const window = testWindow({ preferences: { codex: false, claude: false } });
    window.state.time = BASE_TIME;
    await Promise.all(window.pending);
    assert.equal(clockText(window), "5 ene 2027 · 14:35");

    openClockSettings(window);
    const get = (key: string): UiProps => control(window.page.render(), key)!;
    assert.equal(get("clockPosition").value, "center");
    assert.deepEqual(get("clockPosition").options!.map(o => o.value), ["left", "center", "right"]);
    assert.equal(get("clockHour12").value, "false");
    assert.deepEqual(get("clockTimeFormat").options!.map(o => o.value), ["HH:MM", "HH:MM:SS"]);
    assert.deepEqual(get("clockDateFormat").options!.map(o => o.value), ["regional", "DMY", "MDY", "YMD"]);

    get("clockTimeFormat").onChange!({ value: "HH:MM:SS" });
    assert.equal(clockText(window), "5 ene 2027 · 14:35:42");
    get("clockHour12").onChange!({ value: "true" });
    assert.equal(clockText(window), "5 ene 2027 · 02:35:42 p. m.");
    get("clockTimeFormat").onChange!({ value: "HH:MM" });
    assert.equal(clockText(window), "5 ene 2027 · 02:35 p. m.");
    get("clockDateFormat").onChange!({ value: "DMY" });
    assert.equal(clockText(window), "05/01/2027 · 02:35 p. m.");
    get("clockDateFormat").onChange!({ value: "MDY" });
    assert.equal(clockText(window), "01/05/2027 · 02:35 p. m.");
    get("clockDateFormat").onChange!({ value: "YMD" });
    assert.equal(clockText(window), "2027-01-05 · 02:35 p. m.");

    window.state.lang = "en";
    get("clockDateFormat").onChange!({ value: "regional" });
    assert.equal(clockText(window), "Jan 5, 2027 · 02:35 PM");
    get("clockHour12").onChange!({ value: "false" });
    assert.equal(clockText(window), "Jan 5, 2027 · 14:35");
});

test("Posición izquierda, centro y derecha coloca el reloj en su región con centro real", async () => {
    const window = testWindow({ preferences: { codex: false, claude: false } });
    window.state.time = BASE_TIME;
    await Promise.all(window.pending);

    const root = window.bar(1200);
    const children = root.args[1] as UiNode[];
    assert.equal(children.length, 3);
    assert.ok(nodeWithKey(children[1], "date-clock"));
    const leftProps = children[0]!.args[0] as UiProps;
    const rightProps = children[2]!.args[0] as UiProps;
    assert.deepEqual([leftProps.w, leftProps.grow], [0, 1]);
    assert.deepEqual([rightProps.w, rightProps.grow], [0, 1]);

    openClockSettings(window);
    const setPosition = (value: string): void => {
        control(window.page.render(), "clockPosition")!.onChange!({ value });
    };
    setPosition("left");
    const leftBar = window.bar(1200).args[1] as UiNode[];
    assert.equal(leftBar.length, 2);
    assert.ok(nodeWithKey(leftBar[0], "date-clock"));
    assert.equal(nodeWithKey(leftBar[1], "date-clock"), undefined);

    setPosition("right");
    const rightBar = window.bar(1200).args[1] as UiNode[];
    assert.ok(!nodeWithKey(rightBar[0], "date-clock"));
    assert.ok(nodeWithKey(rightBar[1], "date-clock"));
    const rightChildren = rightBar[1]!.args[1] as UiNode[];
    const clockIndex = rightChildren.findIndex(c => Boolean(nodeWithKey(c, "date-clock")));
    const gearIndex = rightChildren.findIndex(c => Boolean(nodeWithKey(c, "usage-settings")));
    assert.ok(clockIndex >= 0 && gearIndex > clockIndex);
});

test("Date & Clock funciona aunque se oculte Usage Bottom Bar y desaparece al apagar ambos o fecha y hora", async () => {
    const window = testWindow({ preferences: { codex: false, claude: false } });
    window.state.time = BASE_TIME;
    await Promise.all(window.pending);

    openClockSettings(window);
    control(window.page.render(), "clockShowTime")!.onChange!({ checked: false });
    assert.equal(clockText(window), "5 ene 2027");
    control(window.page.render(), "clockShowDate")!.onChange!({ checked: false });
    assert.equal(control(window.bar(), "date-clock"), undefined);
    assert.match(allText(window.page.render()), /Activa la fecha u la hora para mostrar el reloj/);
    assert.ok(window.barOrNull());
    control(window.page.render(), "clockShowDate")!.onChange!({ checked: true });

    control(window.page.render(), "usage-bottom-bar")!.onPress!();
    control(window.page.render(), "visible")!.onChange!({ checked: false });
    assert.ok(window.barOrNull());
    assert.ok(control(window.bar(), "date-clock"));
    assert.equal(control(window.bar(), "usage-settings"), undefined);
    assert.equal(control(window.bar(), "usage-go"), undefined);

    openClockSettings(window);
    const setPosition = (value: string): void => {
        control(window.page.render(), "clockPosition")!.onChange!({ value });
    };
    for (const [position, justify] of [["left", "start"], ["center", "center"], ["right", "end"]] as const) {
        setPosition(position);
        assert.equal((window.bar().args[0] as UiProps).justify, justify);
        assert.equal(clockText(window), "5 ene 2027");
    }

    control(window.page.render(), "clockVisible")!.onChange!({ checked: false });
    assert.equal(window.barOrNull(), null);
});

test("El temporizador del reloj se alinea al minuto o segundo, respeta preferencias y no consulta cuotas ni Git", async () => {
    let gitCalls = 0;
    const process = {
        async RunAsync() {
            gitCalls++;
            return { ok: false, stdout: "" };
        }
    };
    const window = testWindow({
        preferences: { codex: false, claude: false },
        time: BASE_TIME,
        process: process as never,
        session: { serverId: "local", directory: "E:/Dev/repo" },
    });
    window.state.time = BASE_TIME;
    await Promise.all(window.pending);
    await window.route({ serverId: "local", directory: "E:/Dev/repo" });
    const quotaCalls = window.state.calls;
    const initialGitCalls = gitCalls;

    const minuteDelay = clockTickDelay(BASE_TIME, false);
    assert.ok(window.timerDelays().some(d => Math.abs(d - minuteDelay) < 1e-9));
    window.state.time = BASE_TIME + 60_000;
    window.runTimer(minuteDelay);
    assert.equal(clockText(window), "5 ene 2027 · 14:36");
    assert.equal(window.state.calls, quotaCalls);
    assert.equal(gitCalls, initialGitCalls);

    openClockSettings(window);
    window.state.time = Math.floor(window.state.time / 60_000) * 60_000;
    control(window.page.render(), "clockTimeFormat")!.onChange!({ value: "HH:MM:SS" });
    assert.ok(!window.timerDelays().some(d => Math.abs(d - clockTickDelay(window.state.time, false)) < 1e-9));
    const secondDelay = clockTickDelay(window.state.time, true);
    assert.ok(window.timerDelays().some(d => Math.abs(d - secondDelay) < 1e-9));
    window.state.time += 1_000;
    window.runTimer(secondDelay);
    assert.equal(clockText(window), "5 ene 2027 · 14:36:01");
    assert.equal(window.state.calls, quotaCalls);
    assert.equal(gitCalls, initialGitCalls);

    const activeClockDelay = clockTickDelay(window.state.time, true);
    control(window.page.render(), "clockVisible")!.onChange!({ checked: false });
    const beforeOff = window.timerDelays().filter(d => Math.abs(d - activeClockDelay) < 1e-9).length;
    assert.equal(beforeOff, 0);
});

test("Preferencias de reloj y barra comparten store sin pisarse y toleran valores inválidos", async () => {
    const window = testWindow({
        preferences: { threshold: 95, alerts: true, interval: 15 },
    });
    window.state.time = BASE_TIME;
    await Promise.all(window.pending);

    openClockSettings(window);
    control(window.page.render(), "clockPosition")!.onChange!({ value: "right" });
    assert.equal(window.state.saved!.clockPosition, "right");
    assert.equal(window.state.saved!.threshold, 95);
    assert.equal(window.state.saved!.interval, 15);

    control(window.page.render(), "usage-bottom-bar")!.onPress!();
    control(window.page.render(), "interval")!.onChange!({ value: "10" });
    assert.equal(window.state.saved!.interval, 10);
    assert.equal(window.state.saved!.clockPosition, "right");

    const invalid = testWindow({
        preferences: {
            clockPosition: "diagonal" as never,
            clockTimeFormat: "HH" as never,
            clockDateFormat: "ISO" as never,
            clockHour12: "yes" as never,
        },
    });
    await Promise.all(invalid.pending);
    openClockSettings(invalid);
    const get = (key: string): UiProps => control(invalid.page.render(), key)!;
    assert.equal(get("clockPosition").value, "center");
    assert.equal(get("clockTimeFormat").value, "HH:MM");
    assert.equal(get("clockDateFormat").value, "regional");
    assert.equal(get("clockHour12").value, "false");
});
