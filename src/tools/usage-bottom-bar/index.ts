import settings = require("./settings")
import providers = require("./providers")
import limits = require("./limits")
import git = require("./git")
import * as datetime from "../../core/datetime"
import type {
    Account,
    AccountId,
    AccountState,
    BottomBarOptions,
    GitRepository,
    Preferences,
    ToolModule,
    TranslationArgs,
    UiNode,
    UiProps,
    UsageRow,
} from "./types"

const { duration, color } = limits
const { localRepositories, serverGit } = git

const accounts: Account[] = [
    { id: "codex", title: "Codex", icon: "openai", source: "Codex CLI" },
    { id: "claude", title: "Claude", icon: "anthropic", source: "Anthropic" },
    { id: "go", title: "Go", icon: "opencode-go", source: "OpenCode Go" },
]
const defaults: Preferences = {
    visible: true, codex: true, claude: true, go: true, bars: true,
    remaining: false, resets: false, alerts: false, interval: 5, threshold: 90, afterReply: false,
}
const providerAccounts = new Map<string, AccountId>([
    ["openai", "codex"], ["openai-codex", "codex"], ["anthropic", "claude"], ["opencode-go", "go"],
])

function bottomBar({ ctx, ui, task, open, refresh: refreshSettings, bar }: BottomBarOptions): ToolModule {
    const theme = ctx.GetService("Theme")
    const popover = ctx.GetService("Popover")
    const system = ctx.GetService("System")
    const sessions = ctx.GetService("Sessions")
    const tabs = ctx.GetService("Tabs")
    const server = ctx.GetService("Server")
    const servers = ctx.GetService("Servers")
    const store = ctx.GetService("Store").Value("preferences", defaults)
    const read = providers(ctx)
    const changed = ctx.CreateSignal()
    const states: Partial<Record<AccountId, AccountState>> = {}
    const runningTurns = new Map<string, AccountId | undefined>()
    let gitTarget: string | null | undefined
    let repositories: GitRepository[] = []
    let gitReading = false
    let prefs: Preferences = { ...defaults, ...store.Get() }
    const now = (): number => system.Now()
    const i18n = ctx.GetService("I18n")
    const t = (key: string | number, args: TranslationArgs = {}): string => i18n.T(key, args)
    const pct = (n: number): string => i18n.Number(n / 100, { style: "percent" })
    const percent = (w: UsageRow): string => pct(prefs.remaining ? 100 - w.used : w.used)
    const units = (): string => t(prefs.remaining ? "remaining" : "used")
    const labelFor = (w: UsageRow): string => typeof w.label === "number" ? duration(w.label, i18n) :
        ["Sonnet", "Opus"].includes(w.label) ? `${w.label} · ${t("weekly")}` : t(w.label)
    const timeLeft = (w: UsageRow): string =>
        duration(Math.ceil(((w.reset ?? 0) - now()) / 60000), i18n)
    const text = (s: string, color = "text-base", size = 12, extra: UiProps = {}): UiNode =>
        ui.text(s, { color, size, ...extra })
    const row: UiProps = { align: "center", justify: "between", gap: 8 }
    const icon = (a: Account, size = 18): UiNode => ui.image({
        src: `icons/${a.icon}-${theme.IsDark() ? "dark" : "light"}.svg`, w: size, h: size, shrink: false,
    }, text(a.title[0]!))

    const isLocal = (key: string | undefined): boolean =>
        key === "local" || servers.List().some(s => s.key === key && s.isLocal)

    type UpdateReason = "timer" | "manual" | "reply"
    async function update(a: Account, reason: UpdateReason = "timer"): Promise<void> {
        const id = a.id
        const prev = states[id]
        if (!prefs.visible || !prefs[id] || prev?.busy || prev?.spinning) return
        const manual = reason === "manual"
        const cooldown = manual ? 5000 : reason === "reply" ? 60000 : prefs.interval * 60000
        const last = manual ? prev?.manualAt : prev?.at
        if (last != null && now() - last < cooldown) return
        const next: AccountState = { ...prev, busy: true, at: now() }
        states[id] = next
        if (manual) {
            next.manualAt = next.at
            next.spinning = true
            task.delay(0.65, () => {
                if (states[id] !== next) return
                next.spinning = false
                changed.Fire()
            })
        }
        changed.Fire()
        try {
            const rows = await read[id]()
            if (states[id] !== next) return
            next.rows = rows
            next.error = null
            next.successAt = now()
            const peak = Math.max(...rows.map(w => w.used))
            if (prefs.alerts && peak >= prefs.threshold && !prev?.warned) {
                ctx.GetService("Toast").Show({
                    title: `${a.title} · ${t("used")}: ${pct(peak)}`,
                    description: labelFor(rows.find(w => w.used === peak)!),
                })
            }
            next.warned = peak >= prefs.threshold
        } catch (err) {
            // Never echo a raw host error, HTTP body or process output in the UI.
            if (states[id] !== next) return
            if ((err as { message?: unknown } | null | undefined)?.message === "connect") {
                delete next.rows
                delete next.successAt
                delete next.warned
                if (popover.IsOpen(id)) popover.Close()
            } else next.error = true
        } finally {
            next.busy = false
            next.at = now()
            changed.Fire()
        }
    }
    function refresh(): void {
        for (const a of accounts) task.spawn(() => update(a))
    }
    function tick(): void {
        refresh()
        if (prefs.resets || accounts.some(a => popover.IsOpen(a.id))) changed.Fire()
        task.delay(30, tick)
    }
    function gitLocation(): { serverId?: string | undefined; directory: string } | null {
        const session = sessions.Routed()
        if (session?.directory) return { serverId: session.serverId, directory: session.directory }
        const tab = tabs.List().find(tab => tab.active && tab.kind === "draft")
        return tab?.directory ? { serverId: tab.server, directory: tab.directory } : null
    }
    async function refreshGit(): Promise<void> {
        const location = gitLocation()
        const target = location ? JSON.stringify(location) : null
        if (gitTarget !== target || !prefs.visible) {
            gitTarget = target
            repositories = []
            if (popover.IsOpen("git") || popover.IsOpen("git-details")) popover.Close()
            changed.Fire()
        }
        if (!target || !prefs.visible || gitReading || !location) return
        gitReading = true
        try {
            const next = isLocal(location.serverId) ?
                await localRepositories(ctx.GetService("Process"), ctx.GetService("Workspace"), location.directory) :
                [await serverGit(server, location)].filter((repo): repo is GitRepository => Boolean(repo))
            if (target === gitTarget && prefs.visible && JSON.stringify(next) !== JSON.stringify(repositories)) {
                repositories = next
                if (!next.length && (popover.IsOpen("git") || popover.IsOpen("git-details"))) popover.Close()
                changed.Fire()
            }
        } catch {
            // A missing Git executable or unavailable server must not affect quotas.
        } finally {
            gitReading = false
            if (target !== gitTarget) task.defer(refreshGit)
        }
    }
    function gitTick(): void {
        refreshGit()
        task.delay(10, gitTick)
    }
    sessions.RoutedChanged.Connect(() => task.defer(refreshGit))
    tabs.Changed.Connect(() => {
        const location = gitLocation()
        if (gitTarget !== (location ? JSON.stringify(location) : null)) task.defer(refreshGit)
    })
    ctx.FocusChanged.Connect(focused => { if (focused) task.defer(refreshGit) })

    server.OnEvent("session.step.started", { server: "*" }).Connect(event => {
        const { sessionID, model } = event.data ?? {}
        if (!prefs.visible || !prefs.afterReply || !sessionID || !isLocal(event.serverId)) return
        const key = JSON.stringify([event.serverId, sessionID])
        if (runningTurns.size >= 128) {
            const oldest = runningTurns.keys().next().value
            if (oldest !== undefined) runningTurns.delete(oldest)
        }
        const providerID = model?.providerID
        runningTurns.set(key, providerID === undefined ? undefined : providerAccounts.get(providerID))
    })
    server.OnEvent("session.execution.", { server: "*" }).Connect(event => {
        const key = JSON.stringify([event.serverId, event.data?.sessionID])
        const id = runningTurns.get(key)
        runningTurns.delete(key)
        if (!prefs.afterReply || event.type !== "session.execution.succeeded" || !id) return
        const account = accounts.find(a => a.id === id)
        if (!account) return
        return update(account, "reply")
    })
    store.Changed.Connect(value => {
        const previous = prefs
        prefs = { ...defaults, ...value }
        if (!prefs.visible || !prefs.afterReply) runningTurns.clear()
        for (const a of accounts) {
            if (!prefs.visible || !prefs[a.id]) {
                delete states[a.id]
                if (popover.IsOpen(a.id)) popover.Close()
            }
        }
        changed.Fire()
        refreshSettings()
        // Clock-only preference writes share this store and must not trigger Git or quota refreshes.
        const quotaRefreshNeeded = prefs.visible !== previous.visible || prefs.interval !== previous.interval ||
            accounts.some(a => prefs[a.id] !== previous[a.id])
        if (quotaRefreshNeeded) task.defer(refresh)
        if (prefs.visible !== previous.visible) task.defer(refreshGit)
    })
    theme.Changed.Connect(() => changed.Fire())
    i18n.Changed.Connect(() => changed.Fire())

    function track(w: UsageRow, width: number | string, h = 4): UiNode {
        const pct = w ? (prefs.remaining ? 100 - w.used : w.used) : 0
        return ui.row({ w: width, h, fill: "border-strong", radius: h, clip: true, shrink: false },
            pct ? [ui.box({ w: `${pct}%`, h, fill: color(w.used), radius: h })] : [])
    }
    function barButton(key: string, label: string, onPress: () => void, children: unknown, props: UiProps = {}): UiNode {
        return ui.row({
            key, role: "button", label, help: label, focusable: true, align: "center",
            gap: 5, px: 7, h: 24, minW: 24, radius: 4, hover: "surface-hover", onPress, ...props,
        }, children)
    }
    function toggle(id: string, key: string, align = "center"): void {
        popover.Toggle({ id, anchorKey: key, triggerKey: key, side: "top", align, gap: 6 })
    }
    function chip(a: Account, width: number): UiNode {
        const rowData = states[a.id]!.rows![0]!
        const budget = Math.max(28, Math.floor(width))
        const key = `usage-${a.id}`
        const value = percent(rowData)
        const label = `${a.title} · ${labelFor(rowData)} · ${units()}: ${value}`
        const children: UiNode[] = []
        if (budget >= 60) children.push(icon(a, 13))
        if (budget >= 136) children.push(text(a.title, "text-weak", 12, { noWrap: true, shrink: false }))
        if (prefs.bars && budget >= 174) children.push(track(rowData, 30, 3))
        children.push(text(value, "text-strong", 12, { noWrap: true, shrink: false }))
        if (prefs.resets && rowData.reset && budget >= 252)
            children.push(text(`↻ ${timeLeft(rowData)}`, "text-weak", 12, { noWrap: true, shrink: false }))
        return barButton(key, label, () => toggle(a.id, key), children, {
            maxW: budget, shrink: true, minW: 28, px: budget < 64 ? 4 : 7, gap: budget < 80 ? 4 : 5,
        })
    }
    const gitBranch = (repo: GitRepository): string => repo.branch || t("detached")
    const gitStatus = (repo: GitRepository): string => t(repo.dirty == null ? "gitUnknown" : repo.dirty ? "gitDirty" : "gitClean")
    const gitCount = (): string => t("gitRepositories", { count: i18n.Number(repositories.length) })
    const gitPanelWidth = 310
    const gitAnchor = { anchorKey: "usage-git", triggerKey: "usage-git", side: "top", align: "start", gap: 6 }
    const gitIcon = (name: string, color = "icon-weak", size = 13): UiNode =>
        ui.icon(`usage-${name}`, { size, color, shrink: false })
    const repoIcon = (): UiNode => ui.row({
        w: 28, h: 28, shrink: false, align: "center", justify: "center", fill: "surface-hover", radius: 6,
    }, [gitIcon("repository", "text-strong", 16)])

    function gitField(icon: string, value: string, selectable: boolean): UiNode {
        return ui.row({ minW: 0, align: selectable ? "start" : "center", gap: 5 }, [
            gitIcon(icon),
            ui.text(value, {
                size: 12, minW: 0, shrink: true, selectable, wrap: selectable,
                noWrap: !selectable, truncate: !selectable, dir: "ltr",
            }),
        ])
    }
    function gitStatusLine(repo: GitRepository): UiNode {
        const tint = repo.dirty == null ? "icon-weak" : repo.dirty ? "status-warning" : "status-success"
        return ui.row({ minW: 0, align: "center", gap: 5 }, [
            gitIcon(repo.dirty === false ? "check" : "dot", tint),
            ui.text(gitStatus(repo), { size: 12, color: "text-weak", minW: 0, shrink: true, wrap: true }),
        ])
    }

    const activeAccounts = (): Account[] =>
        accounts.filter(a => Boolean(prefs[a.id] && states[a.id]?.rows?.length))
    const estimateText = (value: string): number => {
        let result = 0
        for (const char of value) result += (char.codePointAt(0) ?? 0) > 0x2e7f ? 11 : 6.8
        return result
    }
    function renderGit(maxWidth: number): UiNode | null {
        const [repo] = repositories
        if (!repo || !prefs.visible) return null
        const budget = Math.max(40, Math.floor(maxWidth))
        const multi = repositories.length > 1
        const gitLabel = multi ? gitCount() : gitBranch(repo)
        const gitHelp = multi ? gitLabel : [gitLabel, repo.dirty && gitStatus(repo), repo.commit, repo.commitSubject]
            .filter(Boolean).join(" · ")
        const dirtyExtra = !multi && repo.dirty ? 14 : 0
        const multiExtra = multi ? 16 : 0
        const baseWidth = 32 + estimateText(gitLabel) + dirtyExtra + multiExtra
        // Priority: full branch, dirty indicator, commit hash. The subject stays in the tooltip and panel.
        const hashWidth = repo.commit ? estimateText(repo.commit) + 24 : 0
        const showCommit = Boolean(!multi && repo.commit && budget >= baseWidth + hashWidth)
        const showDirtyDot = Boolean(!multi && repo.dirty && budget >= 96)
        const branchTint = repo.dirty && !showDirtyDot ? "status-warning" : "icon-weak"
        return barButton("usage-git", `Git · ${gitHelp}`, () => {
            if (popover.IsOpen("git-details")) popover.Close()
            else popover.Toggle({ id: "git", ...gitAnchor })
        }, [
            gitIcon(multi ? "repository" : "branch", branchTint),
            ui.text(gitLabel, {
                size: 12, noWrap: true, truncate: true, shrink: true, minW: 20,
                dir: multi ? undefined : "ltr",
            }),
            ...(multi && budget >= 76 ? [gitIcon("chevron", "icon-weak", 11)] : []),
            ...(showDirtyDot ? [gitIcon("dot", "status-warning", 9)] : []),
            ...(showCommit ? [
                ui.box({ w: 1, h: 10, fill: "border-strong", shrink: false }),
                ui.text(repo.commit!, { size: 12, color: "text-weak", noWrap: true, shrink: false, dir: "ltr" }),
            ] : []),
        ], { maxW: budget, shrink: true, minW: 32 })
    }

    bar.setUsage({
        visible: () => prefs.visible,
        activeCount: () => activeAccounts().length,
        renderGit,
        renderQuotas: perChipWidth => activeAccounts().map(a => chip(a, perChipWidth)),
        renderSettings: () => barButton("usage-settings", t("preferences"), () => open("usage-bottom-bar"), [
            ui.icon("usage-settings", { size: 14, color: "icon-weak", shrink: false }),
        ], { px: 4, shrink: false, minW: 28 }),
    })
    function panel(width: number, gap: number, children: unknown): UiNode {
        // Some themes supply translucent surfaces; keep editor text from showing through.
        const fill = `${theme.Resolve("surface-1").slice(0, 7)}FF`
        return ui.col({ maxW: width, pad: 12, gap, fill, border: "border-strong", borderWidth: 1, radius: 8 }, children)
    }
    function gitDetails(repo: GitRepository | undefined, back: boolean): UiNode {
        return panel(gitPanelWidth, 8, [
            ...(back ? [ui.button({
                key: "git-back", text: t("gitBack"), size: "small", variant: "ghost",
                onPress: () => popover.Open({ id: "git", ...gitAnchor }),
            })] : []),
            ...(repo ? [
                ui.row({ align: "center", gap: 8 }, [repoIcon(), text(repo.name, "text-strong", 14)]),
                gitField("branch", gitBranch(repo), true),
                ...(repo.commit ? [ui.col({ minW: 0, gap: 3 }, [
                    text(`${t("gitLastCommit")} · ${repo.commit}`, "text-weak"),
                    ...(repo.commitSubject ? [ui.text(repo.commitSubject, { size: 12, minW: 0, wrap: true, selectable: true })] : []),
                ])] : []),
                ...(repo.remote ? [gitField("link", repo.remote, true)] : []),
                gitStatusLine(repo),
            ] : [text(t("gitUnknown"), "text-weak")]),
        ])
    }
    ctx.AddPopover({
        id: "git", width: gitPanelWidth, render() {
            if (repositories.length < 2) {
                const first = repositories[0]
                return first ? gitDetails(first, false) : null
            }
            return panel(gitPanelWidth, 6, [
                ui.row({ align: "center", gap: 8 }, [gitIcon("repository", "text-strong", 16), text(gitCount(), "text-strong", 14)]),
                ui.col({ maxH: 300, scrollY: true, gap: 3 }, repositories.map(repo =>
                    ui.row({
                        key: `git-repo-${repo.name}`, role: "button", focusable: true, radius: 4, pad: 6,
                        hover: "surface-hover", align: "center", gap: 8, label: `${repo.name} · ${gitBranch(repo)} · ${gitStatus(repo)}`,
                        onPress: () => popover.Open({ id: "git-details", ...gitAnchor, data: { name: repo.name } }),
                    }, [
                        repoIcon(),
                        ui.col({ minW: 0, shrink: true, gap: 3 }, [
                            ui.text(repo.name, { size: 13, color: "text-strong", noWrap: true, truncate: true }),
                            gitField("branch", gitBranch(repo), false),
                            gitStatusLine(repo),
                        ]),
                    ]),
                )),
            ])
        },
    })
    ctx.AddPopover({
        id: "git-details", width: gitPanelWidth, render(_view, props) {
            return gitDetails(repositories.find(repo => repo.name === props.data?.name), true)
        },
    })

    const quotaPanelWidth = 278
    const clockHour12 = (): boolean =>
        (store.Get() as unknown as Record<string, unknown> | undefined)?.clockHour12 === true
    for (const a of accounts) {
        ctx.AddPopover({
            id: a.id, width: quotaPanelWidth, render() {
                const s = states[a.id]
                const rows = s?.rows
                if (!s || !rows?.length) return null
                const children: UiNode[] = [ui.row(row, [
                    ui.row({ align: "center", gap: 6 }, [icon(a), text(a.source, "text-strong", 14)]),
                    text(units(), "text-weak"),
                ])]
                for (const w of rows) {
                    children.push(ui.col({ gap: 5 }, [
                        ui.row(row, [text(labelFor(w)), text(percent(w), "text-strong")]),
                        track(w, "full", 5),
                        ...(w.reset ? [
                            text(t("countdown", { duration: timeLeft(w) }), "text-weak"),
                            text(datetime.formatResetTime(w.reset, w.label, now(), i18n, clockHour12()), "text-weak", 12, { wrap: true }),
                        ] : []),
                    ]))
                }
                if (s.error) children.push(text(t("error"), "text-weak"))
                const stamp = i18n.Date(s.successAt, "time")
                const action = t(s.busy ? "loading" : s.error ? "retry" : "update")
                children.push(ui.row(row, [text(`${t("lastUpdated")}: ${stamp}`, "text-weak"), ui.iconButton({
                    key: `refresh-${a.id}`, icon: s.spinning ? "usage-refresh-spinning" : "usage-refresh",
                    label: action, help: action, variant: "ghost", size: "small",
                    disabled: !!(s.busy || s.spinning), onPress: () => update(a, "manual"),
                })]))
                return panel(quotaPanelWidth, 14, children)
            },
        })
    }

    task.defer(tick)
    task.defer(gitTick)
    return {
        id: "usage-bottom-bar", title: () => "Usage Bottom Bar",
        render: () => settings({ ui, t, i18n, pct, accounts, store, defaults }),
    }
}

export = bottomBar
