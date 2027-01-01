// Shared composition for the single `window.bottom` slot. Git, quotas and the clock
// register sections here so one flex row owns space allocation and prevents overlaps.
export type ClockPosition = "left" | "center" | "right"

export type BarNode = unknown

type BarUi = {
    row(props: Record<string, unknown>, children?: unknown): BarNode
}

type BarContext = {
    CreateSignal(): { Fire(): void }
    AddSlot(slot: {
        id: string
        at: string
        render(view: unknown, props: { width?: number | undefined }): BarNode | null
    }): void
}

export interface UsageBarSection {
    visible(): boolean
    activeCount(): number
    renderGit(maxWidth: number): BarNode | null
    renderQuotas(perChipWidth: number): BarNode[]
    renderSettings(): BarNode
}

export interface ClockBarSection {
    visible(): boolean
    position(): ClockPosition
    widthHint(): number
    render(maxWidth: number): BarNode | null
}

export interface BottomBarController {
    setUsage(section: UsageBarSection): void
    setClock(section: ClockBarSection): void
    refresh(): void
}

const GEAR_WIDTH = 34

export function createBottomBar(ctx: BarContext, ui: BarUi): BottomBarController {
    const changed = ctx.CreateSignal()
    let usage: UsageBarSection | undefined
    let clock: ClockBarSection | undefined

    ctx.AddSlot({
        id: "meters",
        at: "window.bottom",
        render(_view, props) {
            const u = usage
            const c = clock
            const usageVisible = u?.visible() ?? false
            const width = props.width && props.width > 0 ? props.width : 600
            const innerWidth = Math.max(0, width - 10)
            const clockNode = c && c.visible() ? c.render(Math.max(48, innerWidth)) : null
            const hasClock = Boolean(c && clockNode)
            if (!u || !usageVisible) {
                if (!hasClock || !c || !clockNode) return null
                const position = c.position()
                const justify = position === "left" ? "start" : position === "right" ? "end" : "center"
                return ui.row({ w: "full", h: 24, align: "center", justify, px: 5, gap: 4 }, [
                    ui.row({ shrink: false, align: "center" }, [clockNode]),
                ])
            }

            const quotaCount = u.activeCount()
            const gap = width < 300 ? 0 : 4
            const clockBudgetWidth = c && hasClock
                ? Math.min(Math.max(48, c.widthHint()), Math.max(64, innerWidth * 0.45))
                : 0
            const position: ClockPosition = c && hasClock ? c.position() : "center"

            const chipBudget = (groupWidth: number, extraFixed = 0, extraChildren = 0): number => {
                if (!quotaCount) return 0
                const children = quotaCount + 1 + extraChildren // quotas, optional clock, settings gear
                const gaps = Math.max(0, children - 1) * gap
                const space = groupWidth - GEAR_WIDTH - extraFixed - gaps
                return Math.max(28, space / quotaCount)
            }
            const minQuotaGroupWidth = (): number => {
                if (!quotaCount) return GEAR_WIDTH + gap
                const compactChip = width < 520 ? 50 : 74
                return quotaCount * compactChip + GEAR_WIDTH + quotaCount * gap + 8
            }
            const gitBudgetFor = (available: number, maxShare: number): number => {
                const space = Math.max(0, available)
                const minQuota = minQuotaGroupWidth()
                return Math.max(56, Math.min(space - minQuota, Math.max(380, space * maxShare)))
            }
            const quotaChildren = (groupWidth: number, extraFixed = 0, extraChildren = 0): BarNode[] =>
                u.renderQuotas(chipBudget(groupWidth, extraFixed, extraChildren))

            if (hasClock && position === "center" && c && clockNode) {
                const sideWidth = Math.max(0, (innerWidth - clockBudgetWidth - 16) / 2)
                const gitNode = u.renderGit(sideWidth)
                return ui.row({ w: "full", h: 24, align: "center", px: 5, gap: 4 }, [
                    ui.row({ w: 0, h: 24, grow: 1, shrink: true, minW: 0, align: "center", justify: "start" },
                        gitNode ? [gitNode] : []),
                    ui.row({ h: 24, shrink: false, align: "center", justify: "center" }, [clockNode]),
                    ui.row({ w: 0, h: 24, grow: 1, shrink: true, minW: 0, align: "center", justify: "end", gap }, [
                        ...quotaChildren(sideWidth),
                        u.renderSettings(),
                    ]),
                ])
            }

            if (hasClock && position === "left" && clockNode) {
                const available = Math.max(0, innerWidth - clockBudgetWidth - 12)
                const gitBudget = gitBudgetFor(available, 0.68)
                const rightGroupWidth = Math.max(0, available - gitBudget)
                const gitNode = u.renderGit(gitBudget)
                return ui.row({ w: "full", h: 24, align: "center", justify: "between", px: 5, gap: 4 }, [
                    ui.row({ w: 0, h: 24, grow: 1, shrink: true, minW: 0, align: "center", gap: 6 }, [
                        ui.row({ h: 24, shrink: false, align: "center" }, [clockNode]),
                        ...(gitNode ? [gitNode] : []),
                    ]),
                    ui.row({ h: 24, shrink: true, minW: 0, align: "center", justify: "end", gap }, [
                        ...quotaChildren(rightGroupWidth),
                        u.renderSettings(),
                    ]),
                ])
            }

            if (hasClock && position === "right" && clockNode) {
                const available = Math.max(0, innerWidth - clockBudgetWidth - 12)
                const gitBudget = gitBudgetFor(available, 0.68)
                const rightGroupWidth = Math.max(0, available - gitBudget)
                const gitNode = u.renderGit(gitBudget)
                return ui.row({ w: "full", h: 24, align: "center", justify: "between", px: 5, gap: 4 }, [
                    ui.row({ w: 0, h: 24, grow: 1, shrink: true, minW: 0, align: "center", justify: "start" },
                        gitNode ? [gitNode] : []),
                    ui.row({ h: 24, shrink: true, minW: 0, align: "center", justify: "end", gap }, [
                        ...quotaChildren(rightGroupWidth, clockBudgetWidth, 1),
                        ui.row({ h: 24, shrink: false, align: "center" }, [clockNode]),
                        u.renderSettings(),
                    ]),
                ])
            }

            const gitBudget = gitBudgetFor(innerWidth, 0.72)
            const rightGroupWidth = Math.max(0, innerWidth - gitBudget)
            const gitNode = u.renderGit(gitBudget)
            return ui.row({ w: "full", h: 24, align: "center", justify: "between", px: 5, gap: 4 }, [
                ui.row({ w: 0, h: 24, grow: 1, shrink: true, minW: 0, align: "center" }, gitNode ? [gitNode] : []),
                ui.row({ h: 24, shrink: true, minW: 0, align: "center", justify: "end", gap }, [
                    ...quotaChildren(rightGroupWidth),
                    u.renderSettings(),
                ]),
            ])
        },
    })

    return {
        setUsage(section) { usage = section },
        setClock(section) { clock = section },
        refresh() { changed.Fire() },
    }
}
