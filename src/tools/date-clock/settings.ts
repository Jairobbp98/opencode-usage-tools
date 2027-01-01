import clockPreferences = require("./preferences")

type StoreHandle = {
    Get(): Record<string, unknown>
    Set(value: Record<string, unknown>): void
}

type UiNode = unknown
type Ui = {
    button(props: Record<string, unknown>): UiNode
    switch(props: Record<string, unknown>): UiNode
    select(props: Record<string, unknown>): UiNode
    row(props: Record<string, unknown>, children?: unknown): UiNode
    col(props: Record<string, unknown>, children?: unknown): UiNode
    text(content: string, props?: Record<string, unknown>): UiNode
    box(props: Record<string, unknown>, children?: unknown): UiNode
}

function settings({ ui, t, store }: { ui: Ui; t(key: string): string; store: StoreHandle }): UiNode {
    const current = clockPreferences.readClockPreferences(store.Get())
    const save = (key: string, value: string | boolean): void => {
        store.Set({ ...(store.Get() || {}), [key]: value })
    }
    function row(label: string, control: UiNode): UiNode {
        return ui.row({ minH: 32, align: "center", justify: "between", gap: 12 }, [
            ui.text(label, { size: 13, color: "text-base", minW: 0, shrink: true, wrap: true }), control,
        ])
    }
    function toggle(key: "clockVisible" | "clockShowDate" | "clockShowTime", label: string): UiNode {
        return row(label, ui.switch({
            key, label, checked: current[key],
            onChange: (event: { checked: boolean }) => save(key, event.checked),
        }))
    }
    function choice<T extends string | boolean>(
        key: "clockHour12" | "clockTimeFormat" | "clockPosition" | "clockDateFormat",
        label: string,
        values: readonly T[],
        format: (value: T) => string,
    ): UiNode {
        return row(label, ui.select({
            key, label, value: String(current[key]),
            options: values.map(value => ({ value: String(value), label: format(value) })),
            onChange: (event: { value: string }) => {
                const selected = values.find(value => String(value) === event.value)
                if (selected !== undefined) save(key, selected)
            },
        }))
    }
    function group(key: string, rows: UiNode[], note?: string): UiNode {
        return ui.col({ gap: 4, w: "full" }, [
            ui.text(t(key), { size: 14, weight: "semibold", color: "text-strong", wrap: true }),
            ui.col({}, rows),
            ...(note ? [ui.text(note, { size: 12, color: "text-base", wrap: true })] : []),
        ])
    }

    const sections: UiNode[] = [group("general", [toggle("clockVisible", t("clockShow"))])]
    if (current.clockVisible) {
        sections.push(group("clockDisplay", [
            toggle("clockShowDate", t("clockShowDate")),
            toggle("clockShowTime", t("clockShowTime")),
            choice("clockPosition", t("clockPositionLabel"), ["left", "center", "right"] as const,
                value => t(value === "left" ? "positionLeft" : value === "center" ? "positionCenter" : "positionRight")),
        ], !current.clockShowDate && !current.clockShowTime ? t("clockEmpty") : undefined))

        const formatRows: UiNode[] = []
        if (current.clockShowTime) {
            formatRows.push(
                choice("clockHour12", t("clockHourCycle"), [false, true], value => t(value ? "clock12Hour" : "clock24Hour")),
                choice("clockTimeFormat", t("clockTimeFormatLabel"), ["HH:MM", "HH:MM:SS"] as const, value => value),
            )
        }
        if (current.clockShowDate) {
            formatRows.push(choice("clockDateFormat", t("clockDateFormatLabel"),
                ["regional", "DMY", "MDY", "YMD"] as const, value => {
                    if (value === "regional") return t("dateFormatRegional")
                    if (value === "DMY") return "DD/MM/YYYY"
                    if (value === "MDY") return "MM/DD/YYYY"
                    return "YYYY-MM-DD"
                }))
        }
        if (formatRows.length) sections.push(group("appearance", formatRows))
    }

    return ui.col({ gap: 12 }, sections.flatMap((section, index) =>
        index ? [ui.box({ w: "full", h: 1, fill: "border-weak" }), section] : [section]))
}

export = settings
