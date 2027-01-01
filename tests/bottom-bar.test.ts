import test = require("node:test");
import assert = require("node:assert/strict");
import { control, isUiNode, testWindow } from "./support/desktop";
import type { UiNode, UiProps } from "./support/desktop";
import type { ProcessRunner, WorkspaceService } from "./support/contracts";

function walk(node: unknown, visit: (item: UiNode) => void): void {
    if (isUiNode(node)) {
        visit(node);
        for (const arg of node.args) walk(arg, visit);
    } else if (Array.isArray(node)) {
        for (const item of node) walk(item, visit);
    }
}

function texts(node: unknown): string[] {
    const out: string[] = [];
    walk(node, item => {
        if (item.type === "text" && typeof item.args[0] === "string") out.push(item.args[0]);
    });
    return out;
}

function nodeWithKey(node: unknown, key: string): UiNode | undefined {
    let found: UiNode | undefined;
    walk(node, item => {
        const props = item.args[0];
        if (!found && props && typeof props === "object" && (props as UiProps).key === key) found = item;
    });
    return found;
}

const LONG_BRANCH = "feature/date-clock-and-bottom-bar-improvements";
const LONG_SUBJECT = "Explicación muy detallada del último commit que antes recortaba la rama en la barra inferior";

function gitFixture(branch: string, dirty: boolean, subject = LONG_SUBJECT): { process: ProcessRunner; workspace: WorkspaceService } {
    const directory = "E:/Dev/repo";
    const status = `# branch.oid ${"1".repeat(40)}\0# branch.head ${branch}\0${dirty ? "? nuevo.txt\0" : ""}`;
    const process: ProcessRunner = {
        async RunAsync({ args }) {
            const output: Record<string, string> = {
                "rev-parse": `${directory}\n`,
                status,
                config: "",
                log: subject,
            };
            return { ok: true, stdout: output[args[3] ?? ""] };
        },
    };
    const workspace: WorkspaceService = {
        ListDirAsync: async () => [],
        StatAsync: async () => ({ exists: false, isDir: false }),
    };
    return { process, workspace };
}

test("La rama larga aprovecha el ancho, conserva prioridad sobre el hash y mantiene el asunto en ayuda y panel", async () => {
    const { process, workspace } = gitFixture(LONG_BRANCH, true);
    const responses: Record<string, unknown> = {
        "local:/api/integration": [{ id: "anthropic", connections: [{}] }],
        "local:/api/credential": [{ active: true, integrationID: "anthropic", value: { access: "fixture-token" } }],
        "local:/api/experimental/usage/limits": { go: { weekly: { percent: 41, resetsAt: Date.now() + 86_400_000 } } },
    };
    // Codex is disabled, so process.RunAsync is only invoked for Git.
    const withGit = testWindow({
        preferences: { codex: false, claude: true, go: true },
        process,
        workspace,
        request: async (_method, path) => ({ ok: true, json: { data: responses[path] } }),
        http: {
            FetchAsync: async () => ({ ok: true, json: { five_hour: { utilization: 20 } } }),
        },
    });
    await withGit.route({ serverId: "local", directory: "E:/Dev/repo" });
    await Promise.all(withGit.pending);

    const wideGit = nodeWithKey(withGit.bar(1280), "usage-git")!;
    const wideProps = wideGit.args[0] as UiProps;
    assert.ok(typeof wideProps.maxW === "number" && wideProps.maxW >= 420, `git maxW was ${String(wideProps.maxW)}`);
    assert.ok(texts(wideGit).includes(LONG_BRANCH));
    assert.ok(texts(wideGit).includes("11111111"), "hash shown when branch already fits");
    assert.doesNotMatch(texts(wideGit).join("\n"), /Explicación muy detallada/);
    assert.match(wideProps.label!, new RegExp(LONG_BRANCH));
    assert.match(wideProps.label!, /Explicación muy detallada/);
    assert.match(JSON.stringify(withGit.panels.git.render()), new RegExp(LONG_BRANCH));
    assert.match(JSON.stringify(withGit.panels.git.render()), /Explicación muy detallada/);

    const mediumWithClock = (nodeWithKey(withGit.bar(800), "usage-git")!.args[0] as UiProps).maxW as number;

    control(withGit.page.render(), "date-clock")!.onPress!();
    control(withGit.page.render(), "clockVisible")!.onChange!({ checked: false });
    const mediumWithoutClock = (nodeWithKey(withGit.bar(800), "usage-git")!.args[0] as UiProps).maxW as number;
    assert.ok(mediumWithoutClock > mediumWithClock, `expected ${mediumWithoutClock} > ${mediumWithClock}`);
});

test("La rama sigue visible en barras estrechas aunque el hash se oculte antes", async () => {
    const { process, workspace } = gitFixture(LONG_BRANCH, true);
    const window = testWindow({
        preferences: { codex: false, claude: false, go: true, clockVisible: true },
        process,
        workspace,
    });
    await window.route({ serverId: "local", directory: "E:/Dev/repo" });
    await Promise.all(window.pending);

    const mediumGit = nodeWithKey(window.bar(360), "usage-git")!;
    assert.ok(texts(mediumGit).includes(LONG_BRANCH));
    assert.ok(!texts(mediumGit).includes("11111111"), "hash is dropped before branch on tight budgets");

    const children = mediumGit.args[1] as UiNode[];
    const branchIndex = children.findIndex(c => isUiNode(c) && c.type === "text" && c.args[0] === LONG_BRANCH);
    assert.ok(branchIndex >= 1, "branch label follows the icon and stays inside the button");
});

function claudeCardWindow(fiveResetIso: string, weekResetIso: string) {
    return testWindow({
        preferences: { codex: false, claude: true, go: false },
        http: {
            FetchAsync: async () => ({
                ok: true,
                json: {
                    five_hour: { utilization: 45, resets_at: fiveResetIso },
                    seven_day: { utilization: 72, resets_at: weekResetIso },
                },
            }),
        },
        request: async (_method, path) => ({
            ok: true,
            json: {
                data: path === "local:/api/integration" ? [{ id: "anthropic", connections: [{}] }] :
                    [{ active: true, integrationID: "anthropic", value: { access: "fixture-token" } }],
            },
        }),
    });
}

// Tuesday 2027-01-05 14:35:42 in UTC-6 (20:35:42 UTC).
const NOW_UTC6 = Date.UTC(2027, 0, 5, 20, 35, 42);
const FIVE_TODAY = "2027-01-05T23:09:00.000Z"; // 17:09 local
const FIVE_TOMORROW = "2027-01-06T07:30:00.000Z"; // Wed 01:30 local (crosses midnight)
const WEEK_SATURDAY = "2027-01-09T15:05:00.000Z"; // Sat Jan 9, 09:05 local

test("Las tarjetas de consumo muestran la cuenta atrás y también la hora exacta de reinicio en 5 horas y semanal", async () => {
    const window = claudeCardWindow(FIVE_TODAY, WEEK_SATURDAY);
    window.state.time = NOW_UTC6;
    await Promise.all(window.pending);

    const card = window.panels.claude.render()!;
    const content = texts(card);
    const joined = content.join("\n");
    assert.match(joined, /Se restablece en 2 h 34 min/);
    assert.ok(content.includes("Hoy a las 17:09"), `missing 5-hour exact time in:\n${joined}`);
    assert.match(joined, /Se restablece en 3 d/);
    assert.ok(content.includes("sáb 9 ene · 09:05"), `missing weekly weekday and time in:\n${joined}`);
    assert.ok(joined.indexOf("Se restablece en") < joined.indexOf("Hoy a las 17:09"));

    // Crossing local midnight switches to Tomorrow, in the local time zone (not UTC).
    const tomorrowWindow = claudeCardWindow(FIVE_TOMORROW, WEEK_SATURDAY);
    tomorrowWindow.state.time = NOW_UTC6;
    await Promise.all(tomorrowWindow.pending);
    assert.ok(texts(tomorrowWindow.panels.claude.render()).includes("Mañana a las 01:30"));

    // English localization in the default 24-hour mode.
    window.state.lang = "en";
    const enContent = texts(window.panels.claude.render());
    assert.ok(enContent.includes("Today at 17:09"), enContent.join(" | "));
    assert.ok(enContent.includes("Sat, Jan 9 · 09:05"), enContent.join(" | "));

    // Keep exact times consistent with the 24/12h clock preference: 24h clock -> 24h reset times.
    control(window.page.render(), "date-clock")!.onPress!();
    control(window.page.render(), "clockHour12")!.onChange!({ value: "false" });
    control(window.page.render(), "clockVisible")!.onChange!({ checked: false });
    const hiddenClockCard = texts(window.panels.claude.render());
    assert.ok(hiddenClockCard.includes("Today at 17:09"), hiddenClockCard.join(" | "));
    assert.ok(hiddenClockCard.includes("Sat, Jan 9 · 09:05"), hiddenClockCard.join(" | "));
});

test("Las etiquetas de reinicio se actualizan sin consultas extra al cambiar idioma o formato horario", async () => {
    const window = claudeCardWindow(FIVE_TODAY, WEEK_SATURDAY);
    window.state.time = NOW_UTC6;
    await Promise.all(window.pending);
    const callsBefore = window.state.calls;

    control(window.page.render(), "date-clock")!.onPress!();
    control(window.page.render(), "clockHour12")!.onChange!({ value: "true" });
    window.state.lang = "en";
    const content = texts(window.panels.claude.render());
    assert.ok(content.includes("Today at 05:09 PM"), content.join(" | "));
    assert.equal(window.state.calls, callsBefore);
    assert.ok(control(window.bar(), "date-clock"));
});
