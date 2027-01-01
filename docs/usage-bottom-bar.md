# Usage Bottom Bar

The bottom bar shows the current Git branch, working tree status, confirmed AI usage quotas, and the optional [Date & Clock](date-clock.md). Open the Git branch for repository details, or select a provider to see its quota windows, reset countdowns, exact reset dates and times, and last refresh. Use the refresh button in a provider card to request an update.

Git space is allocated first to the branch name, then the uncommitted-changes dot, and only then the short commit hash when it fits without crowding the branch. The full branch name, commit hash, and commit subject remain available in the branch tooltip and in the Git panel.

## Settings

Open **Settings → Usage Tools → Usage Bottom Bar**, or select the gear in the bottom bar (when Git and usage items are shown).

| Group | What it controls |
| --- | --- |
| General | Show or hide Git and quota items in the bottom bar. The clock has its own **Show clock** setting and can stay visible when this option is off. |
| Providers | Enable Codex, Claude, and OpenCode Go individually. Only providers with confirmed quotas appear. |
| Appearance | Show or hide progress bars and chip reset countdowns, and choose used or remaining percentages. Provider cards always show each window's reset countdown and exact reset time when available. |
| Updates | Refresh every 1, 5, 10, or 15 minutes (default: 5). Optionally refresh the responding provider after a successful local turn, at most once a minute. |
| Notifications | Choose whether to warn at 80%, 90%, 95%, or 100% usage. |

## Reset times in provider cards

Each quota window with a known reset timestamp shows two lines below its progress bar:

- The existing countdown, such as `Resets in 2h 34m`.
- The exact local reset time: 5-hour and rolling windows show `Today at …` or `Tomorrow at …` when they cross midnight; weekly and monthly windows show the weekday, date, and time.

Exact reset times use hour and minute (no seconds) and follow the **Hour format** (12-hour or 24-hour) preference in [Date & Clock](date-clock.md), even when the clock itself is hidden. They use your computer's local time zone and update in the open card along with the countdown. Clock preference changes do not trigger Git queries or quota refreshes.

## Accounts and Git

Quotas come from local accounts, including in remote chats. A valid `0%` reading appears in the bar. If a refresh fails temporarily, the panel keeps the last reading and lets you retry.

- **Codex** uses the active paid ChatGPT plan in Codex CLI. Free and API-key accounts are hidden.
- **Claude** requires an Anthropic OAuth connection in OpenCode. The token goes only to Anthropic's usage endpoint. API keys do not provide this quota.
- **OpenCode Go** uses the local OpenCode service.
- **Git** uses read-only queries. Local projects require `git` on `PATH`. If the chat folder is outside a repository, the bar checks its direct children and groups multiple repositories in one panel. Remote chats use their server's VCS API.

Open [`preview.html`](../preview.html) to try the bar with sample data in a browser. The preview does not read your Git repositories or accounts.
