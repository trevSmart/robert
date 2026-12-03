## <img src="resources/icons/robert-logo.png" alt="Robert logo" width="50" style="position: relative; margin-right: 10px; top: 4px;"/> Robert

**Robert** brings Jira Cloud and Rally project management into your editor. Track sprints, user stories, defects, and team workload without leaving VS Code — with dashboards, search, and analytics built for day-to-day delivery work.

Robert comes in two flavours with the same features: a **VS Code extension** and a **standalone desktop app** for people who don't use VS Code (see [Standalone desktop app](#standalone-desktop-app)).

---

## What you can do with Robert

### Home — your sprint at a glance

The Home view welcomes you with a personalized dashboard: current sprint countdown, a monthly calendar with active sprints and regional holidays, and quick access to sprint details.

![Home dashboard and sprint details](resources/screenshots/home-and-sprint-details.png)

Open any sprint to see resource allocation per team member, user stories with state and hours, and a clear picture of who is working on what.

### Portfolio — user stories and defects

Browse work by sprint or across the full backlog. Open any user story to see its description, assignment, estimates, and related records — tasks, defects, discussions, and revisions — all in one place.

![User story details](resources/screenshots/user-story-details.png)

### Search — find anything fast

Search across user stories, tasks, and other Jira issues. Results are grouped by type, with keyword highlighting so you can jump straight to the item you need.

![Search results](resources/screenshots/search.png)

### Metrics — project analytics

The Metrics view provides real-time insights from Jira: velocity trends, hours completed, work in progress, blocked items, next-sprint readiness, and defect trends by severity over the last 12 sprints.

![Project analytics](resources/screenshots/analytics.png)

### Team

See each team member's progress for the current or past sprints — completed hours, total allocation, and linked user stories — to balance workload and spot bottlenecks early.

### Library

Access built-in tutorials and guides to get the most out of Robert and Jira workflows.

---

## Getting started

### Requirements

- Visual Studio Code 1.105.1 or later
- A Jira Cloud account with an API token
- Your Jira project key (e.g. `DSS`)

### Install

1. Install **Robert** from the VS Code Extensions view, or install a `.vsix` package provided by your team.
2. Open the **Robert** panel from the activity bar (left sidebar).
3. On first launch, configure your Jira connection (see below).

### Open Robert

- Click the **Robert** icon in the activity bar, or
- Run **Robert: Open Main View** from the Command Palette (`Cmd+Shift+P` / `Ctrl+Shift+P`).

You can also open Robert in a full editor tab via **Open as Editor** in the panel toolbar or in the ⋮ menu at the right end of Robert's tab bar. The editor tab shows Robert's logo.

---

## Standalone desktop app

Robert is also available as a standalone desktop app (macOS, Windows, Linux) built from the same codebase as the extension. It offers the same views — Home, Portfolio, Team, Metrics, Search — in its own window.

- **Settings**: open **Settings…** from the app menu (`Cmd+,` / `Ctrl+,`). It is the same settings dialog as in the extension, with the same `robert.*` settings. Settings you leave unset follow the `ROBERT_*` environment variables, then the defaults; **Reset** next to a setting goes back to that behaviour. API tokens are stored encrypted with your operating system's keychain (on Linux without a keyring, provide them through `ROBERT_JIRA_API_TOKEN` / `ROBERT_RALLY_API_KEY` instead).
- **Reload data**: **View → Reload Data** (`Cmd+R` / `Ctrl+R`).
- **Back / forward**: `Cmd+[` / `Cmd+]` on macOS, `Alt+←` / `Alt+→` on Windows and Linux, plus mouse side buttons and trackpad swipes.
- **Logs**: **View → Show Logs**.

To run it from source or build installers:

```bash
npm install
npm run standalone:start     # build and launch
npm run standalone:package   # installers for your OS in dist/standalone/
```

See [docs/STANDALONE.md](docs/STANDALONE.md) for details.

---

## Configuration

Connect Robert to your Jira Cloud site once; settings are saved across sessions.

1. Open Robert's settings: **Settings** in the ⋮ menu at the right end of Robert's tab bar (also in an editor tab and in the standalone app), the gear in the Robert view title bar, or **Robert: Settings** in the Command Palette.
2. Choose where to save: **Workspace** (the default when a folder is open, so each workspace can connect to its own Jira or Rally project) or **User** (every workspace that does not override it).
3. Set:
   - **Jira Base URL** — e.g. `https://your-site.atlassian.net`
   - **Jira Email** — the email of your Atlassian account
   - **Jira Project Key** — the project you work on (e.g. `DSS`)
   - **API Token** — a token created at id.atlassian.com

Each change is saved on its own, in the same `settings.json` files VS Code's Settings editor uses (the dialog links to it). The API token is **not** a setting: it is stored in your OS keychain (VS Code `SecretStorage`) for that Jira site and account, so it never lands in `settings.json` or in a repository, and every workspace using the same connection shares it. **Robert: Set API Token** stores it from the Command Palette too. Tokens that older versions kept in `settings.json` are moved to the keychain automatically.

| Setting | Description |
|---------|-------------|
| Auto refresh | Keep data up to date automatically |
| Status bar | Hide the item, show "Robert" only, or include sprint days left (VS Code extension only) |
| Welcome animation | Play the intro video on first open after reload |
| Collaboration | Optional real-time collaboration features (requires server URL) |
| Debug mode | Verbose logging to the Robert output channel |

---

## Navigation

Robert is organized around five main areas:

| Tab | Purpose |
|-----|---------|
| **Home** | Calendar, sprint overview, and sprint detail panels |
| **Portfolio** | User stories and defects by sprint or full list |
| **Team** | Per-member workload and progress |
| **Metrics** | Velocity, readiness, and defect analytics |
| **Library** | Tutorials and onboarding content |

Use the search icon in the top bar to find work items across the project.

---

## Tips

- **Reload data** — use the refresh button in the panel toolbar or run **Robert: Reload**.
- **Status bar** — when enabled, shows how many days remain until the current sprint cutoff.
- **Output log** — if something looks wrong, open **View → Output → Robert** or run **Robert: Show Robert Output**.

---

## Troubleshooting

| Issue | What to try |
|-------|-------------|
| Blank or empty view | Run **Robert: Reload**, or restart VS Code |
| No data / connection errors | Check Jira base URL, email, API token, and project key in Settings |
| Stale information | Enable auto refresh, or use the reload button |
| Standalone app shows as "Electron" in the Dock | Launch it with `npm run standalone:start` / `standalone:dev` (not `electron` directly), or use a packaged build |
| Standalone app: no data | Open **Settings…** in the app menu and check the provider credentials; see **View → Show Logs** |

Enable **Debug mode** in Settings for more detail in the Robert output channel.

---

## License

See [LICENSE.md](LICENSE.md) for details.
