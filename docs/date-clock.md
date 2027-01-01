# Date & Clock

Date & Clock shows the current local date and time in the bottom bar. You can place it on the left, in the center (the default), or on the right. When centered alongside Usage Bottom Bar, the left and right side columns share the remaining space evenly, so the clock sits truly centered in the bar instead of drifting with the width of Git or quota labels. The clock is display-only—it is not a button and opens no popover.

## Settings

Open **Settings → Usage Tools → Date & Clock** (in **Settings → Usage Tools**, select the **Date & Clock** tab). The gear button in the bottom bar opens the **Usage Bottom Bar** tab; from there you can switch to **Date & Clock** with the tabs at the top of the settings page.

| Setting | Options | Default | What it does |
| --- | --- | --- | --- |
| Show clock (`clockVisible`) | On / Off | On | Shows or hides the clock. Turning it off hides the clock, stops its update timer, and hides the clock-specific settings below. |
| Show date (`clockShowDate`) | On / Off | On | Includes the date. If both **Show date** and **Show time** are off, the clock is not shown and a note explains: "Turn on date or time to show the clock." |
| Show time (`clockShowTime`) | On / Off | On | Includes the time. |
| Position (`clockPosition`) | Left / Center / Right | Center | Places the clock on the left, in the center, or on the right of the bottom bar. |
| Hour format (`clockHour12`) | 24-hour / 12-hour | 24-hour | Available when **Show time** is on. Also applies to the exact reset times in Usage Bottom Bar quota cards (hour and minute, with no seconds), even when the clock itself is hidden. |
| Clock precision (`clockTimeFormat`) | `HH:MM` / `HH:MM:SS` | `HH:MM` | Available when **Show time** is on. While visible, the clock updates at the next minute boundary in `HH:MM` and every second in `HH:MM:SS` (a small cushion ensures each tick runs after the boundary has passed). When only the date is shown, it refreshes each minute so the date changes after local midnight. |
| Date format (`clockDateFormat`) | Regional (locale default) (`regional`), `DD/MM/YYYY`, `MM/DD/YYYY`, `YYYY-MM-DD` | Regional (locale default) | Available when **Show date** is on. **Regional** formats the month, day, and year according to Desktop's language and region settings. |

With **Date format** set to `MM/DD/YYYY` at local time 14:35:42 on January 5, 2027:

```text
24-hour, HH:MM     01/05/2027 · 14:35
24-hour, HH:MM:SS  01/05/2027 · 14:35:42
12-hour, HH:MM     01/05/2027 · 02:35 PM
```

In 12-hour mode, midnight uses `12` with AM and noon uses `12` with PM. Period labels come from Desktop's language: in 24-hour locales such as Spanish that provide no day-period names, the clock falls back to the locale's AM/PM strings, producing for example `01/05/2027 · 02:35 p. m.` (and `a. m.` before noon).

The shared **Hour format** also shapes exact reset times in Usage Bottom Bar quota cards: short windows resetting today or on the next local calendar day show `Today at …` or `Tomorrow at …` (localized), while weekly, monthly, and longer-out resets show the weekday, date, and time such as `Tue, Jan 5 · 14:35`. Seconds are never shown in reset times.

## Behavior and independence

- **Works when Usage Bottom Bar is hidden.** Both tools share one bottom-bar slot. If Usage Bottom Bar is hidden, Date & Clock still appears on its own in the bottom bar, aligned left, center, or right according to **Position**.
- **Shares `preferences` safely and never fetches on ticks.** Clock options are stored under `clock*` keys in the shared `preferences` store; saving them merges only those keys and leaves Git and quota preferences untouched. Clock ticks only redraw the bar from already-loaded state—they never modify Git/quota settings or fire Git, quota, or other network requests, and Git/quota refreshes keep their own timers.
- **Fits narrow bars without overlap.** In a shared bar, flexible side content (Git and quota labels) gives up space first while the clock keeps a reserved width budget. Clock text uses tabular figures and stays on one line (`noWrap`) so digit changes do not make the layout jump, and `truncate` applies only when the remaining width budget is smaller than the text itself.
- **Local-only and timezone-aware.** The clock makes no network requests and reads no files or credentials. It derives local wall-clock time from Desktop's local timezone offset (including daylight-saving changes and half-hour offsets such as UTC+5:30) and uses Desktop's language for month, weekday, digit, and day-period names—falling back to the locale's AM/PM strings when a 24-hour locale has no day-period names. Changing Desktop's language refreshes the labels immediately.

## Preview and related guides

Open [`preview.html`](../preview.html) from a local checkout to try the interactive Date & Clock card in a browser. The card formats your browser's local clock to preview the settings and does not read your files, repositories, or accounts.

See [Usage Bottom Bar](usage-bottom-bar.md) for the shared bottom bar, the settings gear, Git/quota chips, and reset cards.
