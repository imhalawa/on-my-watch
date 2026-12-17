# on-my-watch

[![Tests](https://github.com/imhalawa/on-my-watch/actions/workflows/tests.yml/badge.svg)](https://github.com/imhalawa/on-my-watch/actions/workflows/tests.yml)

![on-my-watch: observability at your fingertips](assets/banner.svg)

on-my-watch is a [Claude Code mod](https://code.claude.com/docs/en/plugins/mods/overview): a notification pane for your Datadog queries and GitHub pull requests. It runs your queries, compares each value with the line you set, and tells you when one crosses it.

## Features

- Alerts on your own Datadog queries over logs, traces and metrics.
- Every pull request on your repositories, with its CI status and reviews.
- Runs on a schedule, even with Claude Code closed.
- Desktop notifications on macOS, Linux and Windows. Mute them any time.
- Every run kept in History, 30 days by default.
- No Claude tokens until you press **Investigate** on a problem.

## Why

AI tools have made writing and shipping code faster than reviewing and watching it. A change can reach a shared environment and slowly make things worse, and the person who made it may not find out for a while.

Monitors are the right tool for failures you already know about. Each one has an owner, a threshold, alert routing and an on-call rotation behind it, which is why adding one takes care. Before that point there is usually a simpler question: what does this service look like right now, after my change? on-my-watch is for that question. It runs your own Datadog queries on a schedule, in a pane next to your work, and tells only you what it finds.

It does not replace monitoring:

- Nothing it finds pages anyone. Notifications go to your desktop and nowhere else.
- It reads Datadog with your own `pup` sign-in, so it sees only what you can already see.
- A query that keeps proving useful belongs in a monitor. One that doesn't can be changed or deleted without a review.

[architecture.md](architecture.md) explains how it works, why it costs no Claude tokens, and how Claude can help you set it up.

## Requirements

- macOS, Linux or Windows, with Python 3.
- [`pup`](https://github.com/DataDog/pup), the Datadog CLI, signed in with `pup auth login`. It runs your queries.
- [`gh`](https://cli.github.com), the GitHub CLI, signed in with `gh auth login`. It lists pull requests, CI status and reviews.
- On Linux, `notify-send` for notifications.

When a tool is missing or signed out, the pane says what to do.

## Quick start

1. Install the plugin:
   ```
   /plugin marketplace add imhalawa/on-my-watch
   /plugin install on-my-watch@on-my-watch
   ```
2. Run `/on-my-watch:doctor` and answer its questions. It writes `~/.on-my-watch/config.json` for you. To write it by hand instead, copy [`config.example.json`](config.example.json) there.
3. Run `/on-my-watch:watch` (or `/watch`) and `/on-my-watch:prs`, then press ↻ in each pane.
4. Optional: run the checks on the config's schedule with `python3 <plugin folder>/bin/schedule.py install`. It uses launchd on macOS, your crontab on Linux and Task Scheduler on Windows. `uninstall` removes it.

## Commands

| Command | Does |
|---|---|
| `/on-my-watch:watch` (or `/watch`) | Opens the Watch pane only |
| `/on-my-watch:prs` | Opens the Pull requests pane only |
| `/on-my-watch:config` | Opens the Config pane only |
| `/on-my-watch:doctor` | Sets up, edits and checks `~/.on-my-watch/config.json` with Claude. Replaces `/on-my-watch:configure`. |

A pane stays open between sessions until you close it. A new session opens only the panes you left open.

## Panes

### Watch

![Watch: one card per repository and environment; each query with its last runs, since when, and which way it moves](assets/screens/watch.svg)

- Each card is one repository in one environment, such as `Checkout · Production`. Its rows are grouped by service.
- A row is a query that crossed its alert line: priority, label and value, with its last 12 runs as a small chart, since when it has been over, and whether it went up or down since the last run. A query that wasn't over in the last run says new.
- The value links to the query in Datadog, pinned to the window that was checked.
- The most urgent card comes first.
- Dropdowns filter by priority, repository and environment.
- The window dropdown in the header checks a different window at once. Scheduled runs keep the config's window. A row's chart only compares runs of the same window.
- Narrow panes keep one line per query and give the chart a line of its own under it.
- Each row can turn its own notifications off and on.
- **Investigate** opens a new Claude session in the same folder with one query's problem: a desktop Code session from the desktop app, a Terminal window from the terminal (macOS).

### History

![History: past runs by day, with their problem counts](assets/screens/history.svg)

- Past runs by day, with their problems per label.
- Reopen any run, with its links pinned to the window it checked.

### Pull requests

![Pull requests: what needs you first, each saying who it waits on, with size, idle time, CI and reviews](assets/screens/pull-requests.svg)

- Every pull request on your repositories, by any author.
- Filter by Open, Merged or Closed, over a span of up to a month.
- **Group by repository** or one list. **Hide bots** hides the accounts in `bots`.
- CI status and reviewers' pictures, with a check on those who approved.

### Config

![Config: the quick settings and the schedule](assets/screens/config.svg)

- Quick settings: Datadog site, window, history, environment groups, bots, panes and notifications.
- Environment groups and bots are chips on the desktop: × takes one out, **+ add** adds one.
- Repositories and queries live in `config.json`: **Open in editor** opens it, and its `$schema` gives your editor checks and completion. Or ask Claude to change them.
- **Save changes** checks the config against the schema first and keeps the old file as `config.json.bak`.
- **Discard** drops your changes. **Reload** reads a config edited by hand.
- Schedule: a frequency with **Use work hours**, or a cron line. Set it for all queries or for one.
- Pause and resume scheduled runs. An installed schedule is updated to match.
- **Mute all** silences every notification, scheduled ones included, until you unmute.

### In the terminal

![The Watch pane in a dark terminal, docked beside Claude: block-character charts, words for marks, a letter per control](assets/screens/terminal-watch.svg)

![The Pull requests pane in a dark terminal: what needs you first, who each waits on, size and idle time](assets/screens/terminal-pull-requests.svg)

- The same panes, drawn in text: charts in block characters, priorities and marks as words.
- Each control has a letter to press, shown before it: `r` refreshes, `h` opens History.
- Values and titles open in your browser when pressed, so a terminal without links never prints a long URL.

### Notifications

![Desktop notifications from on-my-watch, each with the lighthouse icon](assets/screens/notifications.svg)

- One for each new entry over its line, each open pull request whose CI turns red, and each time `pup` or `gh` needs you.
- Sent by the schedule, whether Claude Code is open or not, on macOS, Linux and Windows.
- **Mute all** in Config silences them; each Watch row's bell turns its own off.

## Config

The config is a list of GitHub repositories. Each one holds the queries that watch its services:

```
config.json
├── repos: one per GitHub repository (owner/name)
│   ├── name: what the panes show, such as Checkout
│   ├── pull requests: every PR on the repository, by any author
│   └── queries
│       ├── service: groups the rows inside a card
│       ├── env: one card per repository and environment
│       └── label, query, alert line
└── environments: optional groups for Watch's filter
```

`repos` lists each repository by its GitHub `owner/name`, with the name you want to see and its queries. Each query names the service it watches. List a repository once, and within it use each combination of service, env and label once:

```json
"repos": [
  {
    "repo": "acme/checkout-api",
    "name": "Checkout",
    "queries": [
      { "service": "API", "label": "Errors", "env": "Production", "priority": 1, "source": "logs",
        "query": "service:checkout-api env:production status:error",
        "alert": { "above": 20 } }
    ]
  }
]
```

That entry reads `Checkout › API: Production - Errors`. Pull requests show once per repository, under its name. A repository with `"watch_only": true` is left out of Pull requests. A repository with no queries shows only there.

| Query field | Meaning |
|---|---|
| `service` | The service the query watches, as you want to see it. The pane groups rows by it. |
| `label` | What the query watches, such as Errors, Warnings or a name of your own |
| `env` | The environment the entry shows under. The query itself decides which data it reads. |
| `priority` | `1` (High, red), `2` (Medium, yellow), `3` (Low, grey), `4` or `5` (grey, shown as P4, P5). The pane has five levels, each with its own icon. Each has its own icon. Cards and rows sort by it. |
| `source` | `logs`, `traces` or `metrics` |
| `query` | The full Datadog query, run exactly as written |
| `alert` | `above`, `below` or both. Every condition given must hold. |
| `schedule` | Optional cron line for this query alone. Without it, the top-level `schedule` applies. |
| `compute` | For logs and traces. Default `count`, for example `percentile(@duration, 95)` |
| `reduce` | For metrics. Default `avg`; also `sum`, `max`, `min`, `last` |
| `notify` | `false` keeps the entry in the pane only |
| `investigate` | Optional `prompt` and `problem` templates for this query's Investigate. Each one overrides the general one in [Investigate prompt](#investigate-prompt); one left out uses the general one. |

Top-level fields:

| Field | Meaning |
|---|---|
| `provider` | Where the queries run. Only `datadog` exists today, and it is the default |
| `site` | Datadog only: your site, such as `datadoghq.com` |
| `schedule` | Cron line for the checks |
| `pullRequestsSchedule` | Optional cron line for pull requests. Without it, `schedule` applies. |
| `window` | How far back each check looks, for example `1h` |
| `repos` | The repositories and their queries, described above |
| `environments` | Optional groups that Watch's filter shows as one, such as `{ "Production": ["Production", "Canary"] }`. Each query keeps its own `env`. Watch's filter, the query form's Environment list and the Config counts all use it. |
| `panes` | `{ "watch": false }` or `{ "pull_requests": false }` turns a pane off |
| `ranges` | The range each pane starts on, such as `{ "watch": "15m", "pull_requests": "today" }`. Watch starts on the config's `window` and Pull requests on `3d` by default. A pick in a pane holds until the session ends or this changes. |
| `panesSchedule` | Optional cron line for when the open panes read the newest runs, such as `* 9-17 * * 1-5`. Every minute by default. `/watch` always reads them. |
| `historyDays` | How many days of runs to keep. 30 by default. |
| `bots` | The GitHub usernames that **Hide bots** hides. `["dependabot"]` by default. |
| `notify` | `{ "watch": true, "pull_requests": true }`. Sends one desktop notification for each new entry over its line, each open pull request whose CI turns red, and each time `pup` or `gh` needs you. It works from the schedule with Claude Code closed. |
| `investigate` | `{ "session": "current" }` investigates in the session you are in instead of a new one. `{ "skill": "triage" }` runs your own skill with the problem, as `/triage <problem>`. `prompt` and `problem` set the message it sends. See [Investigate prompt](#investigate-prompt). |

[`config.schema.json`](config.schema.json) describes all of it. The checker refuses a config that breaks the schema and says where, so an unknown field, a missing label or a priority of 0 is caught before anything runs. `python3 bin/on_my_watch.py validate` checks yours. Point `$schema` at the file and your editor checks it as you type. See [`config.example.json`](config.example.json) for a full example.

### Investigate prompt

Investigate sends Claude a message about the problems it was pressed on. `investigate.prompt` sets the whole message. `investigate.problem` sets one line, which is repeated once per problem into `{{problems}}`. Each template left out sends today's text.

```json
"investigate": {
  "prompt": "Investigate {{name}} ({{repo}}) in {{env}}, from {{from}} to {{to}}.\n{{problems}}\nQuery Datadog with pup first. Do not write tests.",
  "problem": "- {{priority}} {{service}}: {{label}} is {{value}} ({{alert}}). {{source}} query `{{query}}`. Datadog: {{link}}"
}
```

A query can have its own `investigate` with `prompt`, `problem` or both. Each one it sets replaces the general one for that query's problem. The one it leaves out comes from the general `investigate`.

| Variable | In | Value |
|---|---|---|
| `{{name}}` | both | The repository's name from the config, such as Checkout |
| `{{repo}}` | both | The repository, as `owner/name` |
| `{{env}}` | both | The query's `env` |
| `{{window}}` | `prompt` | The config's `window`, such as `1h` |
| `{{checkedAt}}` | `prompt` | When the check ran |
| `{{from}}`, `{{to}}` | `prompt` | The start and end of the window the check counted |
| `{{problems}}` | `prompt` | Every problem line, one per line |
| `{{priority}}` | `problem` | `P1` to `P5` |
| `{{service}}` | `problem` | The query's `service` |
| `{{label}}` | `problem` | The query's `label` |
| `{{value}}` | `problem` | The number the check found, such as `666` |
| `{{alert}}` | `problem` | The alert line it crossed, such as `above 19` |
| `{{source}}` | `problem` | `logs`, `traces` or `metrics` |
| `{{query}}` | `problem` | The query, as written in the config |
| `{{link}}` | `problem` | The query in Datadog, opened on the checked window |

In `prompt`, `{{name}}`, `{{repo}}` and `{{env}}` are the first problem's. A variable with no value is filled with nothing. A name that is not in the table, such as `{{lnk}}`, stays as written, so a typo shows in the message.

## Files

Everything lives in `~/.on-my-watch/`: `config.json`, every run in `history.db` (SQLite), and `run.log` from scheduled runs.

## Development

```
python3 -B -m unittest discover -s tests
claude plugin test .
claude plugin validate .
```

## License

[MIT](LICENSE)

## Providers

on-my-watch asks a provider for one number per query and a link to it, and checks the number against the query's alert line. Everything that knows a tool lives in one file under `bin/providers/`: Datadog, through `pup`, is `datadog.py`. To add another source, write a file with the functions listed in `bin/providers/__init__.py`, register it there and in the schema's `provider` list.
