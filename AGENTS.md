# Robert - Agent Context Guide

Aquest document proporciona context complet del projecte Robert per agents IA, assegurant una comprensió ràpida i precisa de l'estructura, funcionalitat i arquitectura del projecte.

## 📋 Resum Executiu

**Robert** és una eina interna que integra Jira Cloud i Rally (gestió de projectes Agile) en una interfície React per visualitzar i gestionar projectes, sprints, usuaris i issues.

Es distribueix en **dues versions que es mantenen en paral·lel a partir del mateix codi**:
1. **Extensió de VS Code** (`src/extension.ts`): la UI viu dins d'un webview de VS Code.
2. **App d'escriptori standalone** (Electron, `src/standalone/main.ts`): la mateixa UI en una finestra pròpia, per a qui no fa servir VS Code. Vegeu la secció «🖥️ Versió Standalone (Electron)» més avall i [docs/STANDALONE.md](docs/STANDALONE.md).

### Informació Clau del Projecte
- **Nom**: Robert
- **Versió**: vegeu `version` a `package.json` (la comparteixen les dues versions)
- **Publisher**: trevSmart
- **Tipus**: VS Code Extension + app d'escriptori Electron
- **Tecnologies**: TypeScript, React, Vite, Electron, Jira Cloud REST API v3, Rally WSAPI
- **Repositori**: https://github.com/trevSmart/robert.git

## 🏗️ Arquitectura del Projecte

### Estructura de Directoris

```
Robert/
├── src/                          # Codi font TypeScript
│   ├── extension.ts              # Punt d'entrada de l'extensió de VS Code
│   ├── RobertWebviewProvider.ts  # Gestor de webviews
│   ├── SettingsManager.ts        # Gestió de configuració
│   ├── ErrorHandler.ts           # Gestió d'errors centralitzada
│   ├── libs/jira/                # Integració amb Jira Cloud REST API
│   ├── libs/rally/               # Integració amb Rally
│   ├── libs/provider/            # Selecció del provider actiu (Jira / Rally)
│   ├── standalone/              # Host de l'app d'escriptori (Electron)
│   ├── templates/               # Plantilles HTML per webviews
│   ├── types/                   # Definicions de tipus TypeScript
│   ├── utils/                   # Utilitats compartides
│   └── webview/                 # Components React per webviews
├── out/                         # Codi compilat JavaScript
├── resources/                   # Recursos (icones, imatges)
├── scripts/                     # Scripts auxiliars (p. ex. standalone-launch.cjs)
├── docs/STANDALONE.md           # Documentació de l'app standalone
├── electron-builder.yml         # Empaquetat de l'app standalone
├── dist/                        # Paquets VSIX i dist/standalone/ (instal·ladors)
└── tmp/                         # Fitxers temporals
```

### Components Principals

#### 1. **Extension Entry Point** (`src/extension.ts`)
- Punt d'activació de l'extensió
- Registra comandaments i webview providers
- Gestiona l'estat global de Jira (`jiraData`)
- Implementa status bar amb tooltip interactiu
- Detecta mode debug automàticament

#### 2. **Webview Provider** (`src/RobertWebviewProvider.ts`)
- Implementa `WebviewViewProvider` i `CustomTextEditorProvider`
- Gestiona múltiples tipus de webviews:
  - Activity bar view (vista lateral)
  - Custom editor (pestanya d'editor)
  - Separate panel (finestra independent)
- Suporta navegació entre vista principal i configuració
- Persistència d'estat per webview

#### 3. **Settings Manager** (`src/SettingsManager.ts`)
- Singleton per gestionar configuració persistent
- Integració amb VS Code Configuration API
- Validació automàtica de settings
- Suport per settings de Jira (email, API token, base URL, project key)

#### 4. **Error Handler** (`src/ErrorHandler.ts`)
- Gestió centralitzada d'errors
- Logging estructurat al canal "Robert"
- Decoradors per maneig automàtic d'errors
- Captura d'errors globals (unhandled rejections, exceptions)

#### 5. **Jira Integration** (`src/libs/jira/`)
- **jiraServices.ts**: Funcions per consultar Jira Cloud API
  - `getProjects()`: Obtenir projectes
  - `getUsers()`: Obtenir usuaris
  - `getUserStories()`: Obtenir user stories
- **utils.ts**: Utilitats per configuració i queries de Jira
- Cache intel·ligent per optimitzar crides API

## 🔧 Configuració i Settings

### Settings Disponibles

| Setting | Tipus | Default | Descripció |
|---------|-------|---------|------------|
| `robert.apiEndpoint` | string | `https://your-site.atlassian.net` | Endpoint API |
| `robert.refreshInterval` | number | `30` | Interval refresc (5-3600s) |
| `robert.theme` | string | `auto` | Tema (`auto`, `light`, `dark`, `high-contrast`) |
| `robert.autoRefresh` | boolean | `true` | Refresc automàtic |
| `robert.notifications` | boolean | `true` | Notificacions |
| `robert.debugMode` | boolean | `false` | Mode debug |
| `robert.advancedFeatures` | boolean | `false` | Funcions avançades |
| `robert.maxResults` | number | `100` | Màxim resultats (10-1000) |
| `robert.timeout` | number | `5000` | Timeout peticions (1000-60000ms) |
| `robert.jiraBaseUrl` | string | `https://jiracloudab.atlassian.net` | URL base de Jira Cloud |
| `robert.jiraEmail` | string | `""` | Email del compte Atlassian |
| `robert.jiraProjectKey` | string | `""` | Clau o claus del projecte Jira, separades per comes (`DSS, ABC`); buit = tots els projectes |
| `robert.rallyProjectName` | string | `""` | Nom o noms del projecte Rally, separats per comes (obligatori amb provider `rally`) |

### Multiprojecte
- `robert.jiraProjectKey` i `robert.rallyProjectName` accepten diversos projectes separats per comes. `src/libs/provider/projectScope.ts` els interpreta (`parseProjectList`) i guarda la combinació triada al selector de la barra de navegació (`workspaceState`, clau `robert.activeProject`: `null` = tots els configurats, o una llista que n’inclou un subconjunt; un string antic es llegeix com a un sol projecte). Si la selecció inclou tots els projectes configurats, es desa com a `null` per no canviar la clau de cache.
- El selector global és un menú de caselles: es pot marcar qualsevol combinació; els canvis s’apliquen un sol cop en tancar el menú (clic a fora o Escape), no a cada clic. El text es mesura a `src/webview/utils/projectScopeSelection.ts` (`commitSelection` desa `null` quan hi són tots).
- Amb un sol projecte configurat el selector també surt a la barra, però només el nomena (sense desplegable). Sense cap projecte configurat amb Rally no surt.
- **Mode lloc (Jira, `robert.jiraProjectKey` buit)**: el selector llista tots els projectes del lloc Jira, no només els configurats. La llista la carrega `getSiteProjectList()` (`src/libs/jira/jiraServices.ts`, `/rest/api/3/project/search`, 100 per pàgina, màxim 1000 = `SITE_PROJECTS_MAX`) i es desa en memòria a `src/libs/provider/siteProjects.ts` (`SiteProject {key, name}`), lligada a la connexió (`jiraBaseUrl|jiraEmail`); `getSiteProjects()` és `null` fins que es carrega o si és d'una altra connexió. `loadSiteProjectsIfNeeded()` (`src/libs/provider/index.ts`) només actua amb Jira, sense projectes configurats i llista no carregada; un error es registra com a avís i mai trenca la càrrega de dades. `clearAllJiraCaches` reinicia la llista.
- En mode lloc la selecció es desa a `workspaceState`, clau `robert.activeSiteProjects` (separada de `robert.activeProject`: en buidar el setting es comença a Tots els projectes, i en tornar a configurar projectes es recupera la selecció configurada). Mentre la llista no s'ha carregat (o si la càrrega falla), la selecció del lloc compta com a «Tots» (mai es consulta sense validar); la selecció desada es conserva i s'aplica quan arriba la llista. Si hi ha una selecció desada i la llista encara no hi és, `hasPendingSiteSelection()` fa que `handleLoadIterations` i `prefetchJiraData` esperin la llista abans de carregar els sprints (si no, es carreguen en paral·lel). En carregar-se la llista, `reconcileSiteSelection()` (cridat per `loadSiteProjectsIfNeeded`) treu les claus que el lloc ja no té i desa el resultat (tots o cap → `null`). Si la connexió Jira canvia mentre es carrega la llista, el resultat es descarta (`setSiteProjects(projects, connection)`), i si el lloc té més de 1000 projectes es registra un avís. «Tots» manté el JQL `project is not EMPTY`. `getSelectableProjects()` (`projectScope.ts`) retorna els configurats o, en mode lloc, els del lloc.
- El payload de l'abast (`getProjectScopeState`, `iterationsLoaded`, `projectScopeChanged`) porta `source: 'configured' | 'site'` i `names` (clau → nom). Els projectes del lloc no tenen color desat: la UI els dona un color derivat del hash de la clau, i `setProjectPresentation` no fa res en mode lloc.
- UI: amb més de 8 projectes (cerca a partir de 9, `PROJECT_SEARCH_THRESHOLD`) el menú té un camp de cerca per clau o nom; es mostra el nom del projecte al costat de la clau. En mode lloc la fila «All projects» no té marcadors i, amb tots marcats, un clic en un projecte deixa només aquell. El peu mostra «Choose projects...» (obre Settings › Provider enfocant el setting) en lloc de «Customize...». Previsualització: `?projectScope=site`.
- Desar `robert.jiraProjectKey` (o `robert.provider`) al diàleg de settings ja refresca l'abast: `robert.jira*`/`robert.rally*` són `connectionKeys` (`src/extension.ts`, `standalone/main.ts`) i programen `reloadExtension` → `prefetchJiraData` (carrega la llista del lloc) → missatge `refresh` → `loadIterations`, la resposta del qual (`iterationsLoaded`) porta `projectScope`.
- Rally no canvia: el nom del projecte continua sent obligatori i el selector no surt sense projectes.
- Amb un sol projecte en vista (configurat o triat al selector) no es repeteix el projecte a cada fila: les taules amaguen la columna Project, i favorits, recents, cerca i capçaleres de detall només mostren el `ProjectChip` d'un registre d'un altre projecte. `src/webview/utils/projectsInView.ts` (`useSoleProject`, `needsProjectColumn`, `projectWorthShowing`) ho decideix; `readProjectScope` l'alimenta. Quan es mostra, el projecte va abans del codi de l'ítem (primera columna de les taules).
- «Customize...» enllaça a Settings › Provider: `showSettings` accepta `section` i `focusSettings` (claus de setting; enfoca la primera que es mostri).
- Si a la barra hi ha espai, el selector s'eixampla fins al nom sencer (sostre 640px, `projectSelectorMaxWidth` a `src/webview/utils/projectSelectorWidth.ts`). Per sota de 180px lliures es queda a 180px i les pestanyes passen a l'overflow.
- Un canvi de selecció recarrega les dades i es queda a la vista actual (`navigationAfterProjectChange`): no reobre l'sprint actual, i un detall de user story o de defecte torna a la seva llista.
- En llegir l'abast (`getActiveProjects`, `getProjectScopeState`), la selecció desada es talla contra els projectes seleccionables del provider actiu (els configurats o, en mode lloc Jira, els del lloc). Un projecte eliminat o un canvi Jira/Rally no es continua consultant; en tornar al provider anterior, el subconjunt es recupera.
- Els serveis llegeixen l'abast a cada crida: Jira amb `projectJql()` (`project in (...)`), Rally amb `getProjectScopeQuery()` (OR de `Project = /project/<oid>`). Les consultes per id d'una user story (tasks, detall) fan servir tots els projectes configurats (`getProjectIds('configured')`).
- Les caches que no filtren per projecte porten el prefix `projectScopeKey()`.
- La UI envia `setActiveProject`; el host respon a totes les vistes amb `projectScopeChanged`, i cada vista torna a carregar les dades. `iterationsLoaded` i el preload porten `projectScope: { source, projects, active, colors, customColors, names }`. Un canvi només d'ordre o de color (`setProjectPresentation`) es difon igual, sense recarregar les dades.
- Cada projecte configurat té un color de la paleta de projectes: `src/libs/provider/projectColors.ts` li assigna l'índex menys usat i el desa a `globalState` (`robert.projectColors`, clau `<provider>:<projecte>`), així que el conserva entre sessions. La UI el resol amb `src/webview/utils/projectColors.ts` (paleta `PROJECT_PALETTE`; els projectes no configurats fan servir un hash del nom) i el mostra amb `ProjectChip` / `ProjectMarker` (`src/webview/components/common/ProjectChip.tsx`), també al selector de projecte. «Customize...» al selector obre un diàleg per reordenar els projectes i fixar un color propi: l'ordre es desa a `robert.projectOrder` (per provider) i el color a `robert.projectCustomColors` (hex, mateixa clau `<provider>:<projecte>`), i té prioritat sobre l'índex de la paleta. L'ordre del selector no canvia la clau de cache (`projectScopeKey` segueix l'ordre del setting).

### Persistència
- Settings es guarden als `settings.json` de VS Code. El diàleg de settings propi de Robert (`robert.openSettings`, compartit amb l'app standalone) escriu a nivell **Workspace** per defecte, o **User** si es tria. Els canvis es queden al diàleg fins que es prem **Save** (els de tots dos nivells, i també els tokens); **Cancel** els descarta, i tancar-lo amb canvis pendents (Esc, ×, clic a fora) ho pregunta abans. Save només escriu els camps modificats, un per un, i els tokens després dels settings, perquè vagin a la connexió que mostra el diàleg. La lògica és a `src/webview/utils/settingsDrafts.ts`.
- Tots els settings es poden desar a nivell User o Workspace. Si mai se'n declara un amb `"scope": "application"`, el diàleg el mostra només de lectura a Workspace, amb l'enllaç «Edit in User».
- Els tokens API (`jiraApiToken`, `rallyApiKey`) **no són settings**: es guarden al clauer del sistema (`context.secrets` / `SecretStore` a l'app) per connexió, via `src/settings/CredentialStore.ts`. Els tokens que versions antigues deixaven al `settings.json` es migren automàticament (`src/settings/legacyCredentialMigration.ts`).

### Resolució de Configuració (Prioritat)

L'extensió resol la configuració en aquest ordre:

1. **VS Code Settings** (prioritat alta) - Configuració de l'usuari en VS Code
2. **Variables d'Entorn** (prioritat mitjana) - Variables del sistema (per a agents IA i CI/CD)
3. **Valors per Defecte** (prioritat baixa) - Defaults de l'extensió

Això permet que les agències IA configuren la connexió a Jira sense modificar fitxers de configuració de VS Code.

### Variables d'Entorn Suportades

Per a entorns de testing automatitzat i agentes IA:

```bash
# Jira Configuration
export ROBERT_JIRA_EMAIL="you@example.com"
export ROBERT_JIRA_API_TOKEN="your-api-token"
export ROBERT_JIRA_BASE_URL="https://your-site.atlassian.net"
export ROBERT_JIRA_PROJECT_KEY="DSS"

# Extension Settings
export ROBERT_DEBUG_MODE="true"
export ROBERT_AUTO_REFRESH="true"
export ROBERT_COLLABORATION_ENABLED="false"
```

**Documentació completa**: [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md)

**Guia per a Agentes IA**: [test/AI_AGENT_TESTING.md](test/AI_AGENT_TESTING.md)

## 🎯 Funcionalitats Principals

### 1. **Integració Jira**
- Connexió amb Jira Cloud REST API v3 (fetch natiu, Basic auth)
- Consulta de projectes, usuaris i user stories
- Cache intel·ligent per optimitzar rendiment
- Validació de configuració abans de crides API

### 2. **Interfície Webview**
- **Vista Principal**: Mostra informació de Jira amb el logo de Robert
- **Vista Configuració**: Gestió de settings amb validació
- **Vista Logo**: Pantalla amb el logo de Robert
- Suport per múltiples contexts (activity bar, editor, panel)

### 3. **Gestió d'Errors**
- Logging centralitzat al canal "Robert"
- Maneig d'errors amb fallback automàtic
- Notificacions d'error a l'usuari
- Stack traces detallats per debugging

### 4. **Status Bar**
- Item de status bar amb estats dinàmics
- Tooltip interactiu amb controls
- Comandaments per obrir panells

## 🛠️ Tecnologies i Dependències

### Core Dependencies
- **@types/vscode**: Tipus per VS Code API
- **typescript**: Compilador TypeScript

### Frontend Dependencies
- **react**: Framework UI
- **react-dom**: Renderitzat React
- **@types/react**: Tipus React
- **vite**: Build tool per webviews
- **@vitejs/plugin-react**: Plugin React per Vite

### Development Dependencies
- **@ESLint**: Linter i formatter
- **@vscode/vsce**: Packaging tool per extensions
- **electron**: Runtime de l'app standalone (només devDependency; no entra al VSIX)
- **electron-builder**: Empaquetat de l'app standalone (dmg/zip, nsis, AppImage)

## 📝 Comandaments Disponibles

### Comandaments Principals
- `robert.helloWorld`: Missatge de benvinguda
- `robert.openView`: Obrir vista Robert
- `robert.openMainView`: Obrir vista principal
- `robert.openSettings`: Obrir configuració
- `robert.openExtensionSettings`: Obrir configuració extensió
- `robert.showOutput`: Mostrar canal sortida Robert
- `robert.showPanelIfHidden`: Mostrar panell si està ocult


## 🐛 Debugging i Logging

### Canal de Sortida "Robert"
Any action performed by our extension must be logged to the "Robert" Output channel. Any errors or warnings must also be registered in the "Robert" Output channel.

A l'app standalone el mateix canal s'escriu a `<userData>/logs/robert.log` (menú View → Show Logs); des del codi font també surt pel terminal.
```
[Robert] ℹ️ INFO in Context:
[Robert] Time: 2024-01-15T10:30:00.000Z
[Robert] Message: Description
[Robert] ---
```

### Mode Debug
- Detecció automàtica de mode desenvolupament
- Logging verbose quan està habilitat
- Informació detallada d'extensió
- Focus automàtic al canal de sortida

### Tipus de Logs
- **INFO**: Informació general
- **WARNING**: Advertències
- **ERROR**: Errors amb stack trace
- **VIEW CREATED**: Creació de webviews
- **VIEW DESTROYED**: Destrucció de webviews

## 📦 Build i Packaging

### Scripts Disponibles
- `npm run compile`: Compilar TypeScript i formatar codi
- `npm run build:webview`: Construir webviews amb Vite
- `npm run watch`: Watch mode per desenvolupament
- `npm run lint`: Linting i formatatge
- `npm run package`: Generar paquet VSIX
- `npm run package:patch`: Incrementar versió i empaquetar
- `npm run standalone:build`: Compilar TypeScript + webview per a l'app standalone
- `npm run standalone:start`: Build + arrencar l'app standalone des del codi font
- `npm run standalone:dev`: Arrencar l'app standalone sense recompilar
- `npm run standalone:package`: Generar els instal·ladors de l'app standalone a `dist/standalone/`

### Build Process
1. **TypeScript Compilation**: `tsc -p ./`
2. **Webview Build**: `vite build` (React components)
3. **Linting**: `eslint --fix .`
4. **Packaging**: `vsce package --out dist/` (extensió) · `electron-builder --config electron-builder.yml` (standalone)

## 🎨 Interfície d'Usuari

### Webviews React
- **MainWebview.tsx**: Vista principal amb informació Jira
- **SettingsWebview.tsx**: Gestió de configuració
- **LogoWebview.tsx**: Pantalla amb el logo de Robert

### Templates HTML
- **mainWebview.html**: Template principal
- **settingsWebview.html**: Template configuració
- **logoWebview.html**: Template logo

### Recursos
- **robert-logo-simple.png**: Logo de Robert per a l'activity bar
- **robert-logo.png**: Logo de Robert (rajola fosca amb el monograma en gradient): marketplace, icona de l'app standalone (Windows/Linux) i totes les webviews (landing, pantalla del logo, About). És l'únic logo de color; no n'hi ha cap versió clara.
- **robert-logo-macos.png**: Icona de l'app standalone a macOS (mateix logo amb el marge de les icones de macOS)

## 🔒 Seguretat i Configuració

### API Keys
- Els tokens API de Jira i Rally es guarden al clauer del sistema: `SecretStorage` (extensió) o `<userData>/secrets.json` xifrat via `safeStorage` (app standalone), indexats per connexió (lloc Jira + email, instància Rally)
- El diàleg de settings mai rep el valor d'un token, només si està desat
- No es loggeja ni es mostra en plain text
- Validació abans d'utilitzar

### Configuració Jira
- URL base de Jira Cloud (HTTPS obligatori)
- Nom projecte per filtrar dades
- Timeout configurable per peticions

## 🚀 Desplegament

### Desenvolupament
1. `npm install`: Instal·lar dependències
2. `npm run watch`: Mode desenvolupament
3. F5 per executar Extension Development Host

### Producció
1. `npm run compile`: Compilar codi
2. `npm run build:webview`: Construir webviews
3. `npm run package`: Generar VSIX
4. `vsce publish`: Publicar a marketplace

### App standalone
1. `npm run standalone:start` per desenvolupar-la (equivalent a F5 per l'extensió)
2. `npm run standalone:package` per generar els instal·ladors del sistema operatiu actual a `dist/standalone/` (sense signar per defecte)

## 🖥️ Versió Standalone (Electron)

Robert es distribueix en **dues versions que s'han de mantenir totes dues**: l'extensió de VS Code i una aplicació d'escriptori standalone (Electron). Comparteixen tot el codi de producte; la versió standalone només afegeix un "host" a `src/standalone/` que fa el paper de VS Code.

- **Entrada**: `src/standalone/main.ts` (l'extensió continua sent `src/extension.ts`).
- **Shim de `vscode`**: `src/standalone/host/vscodeShim.ts` implementa el subconjunt de l'API de VS Code que fa servir el backend (configuració, output channel, `globalState`, notificacions, `openExternal`, comandes). `installVscodeModule.ts` fa que `require('vscode')` el retorni.
- **Webview**: `ElectronWebview.ts` implementa `vscode.Webview` sobre una `BrowserWindow`; `preload.ts` exposa `acquireVsCodeApi()` a la UI React.
- **Settings**: el mateix diàleg React que l'extensió (`src/webview/components/settings/`), generat a partir de `contributes.configuration` del `package.json`, sense nivell workspace; es desen a `<userData>/settings.json`. Els tokens van a `<userData>/secrets.json` xifrats (`safeStorage`, `host/SecretStore.ts`). Només es desen els camps modificats, en prémer **Save**; els no configurats segueixen les variables `ROBERT_*` i després el default, i el botó **Reset** elimina un valor explícit. Sense clauer real (Linux amb backend `basic_text`) no es desen tokens: cal fer servir variables d'entorn.
- **Precedència (les dues versions)**: valor configurat explícitament > variable `ROBERT_*` > default del `package.json`. `SettingsManager` llegeix els valors explícits amb `inspect()` (`readExplicit()`), perquè `get()` retorna el default del manifest i amagaria les variables d'entorn.
- **Scripts**: `npm run standalone:start` (build + arrencada), `npm run standalone:dev`, `npm run standalone:package` (instal·ladors a `dist/standalone/`).
- **Arrencada en desenvolupament**: `scripts/standalone-launch.cjs` treu `ELECTRON_RUN_AS_NODE` de l'entorn (els terminals de VS Code el defineixen) i, a macOS, executa Electron des d'una còpia del bundle anomenada "Robert" amb la icona de Robert (a `node_modules/.cache/robert-standalone/`), perquè el Dock i el menú no mostrin "Electron". Arrencar directament amb `electron out/src/standalone/main.js` funciona, però amb nom i icona d'Electron.
- **Nom de l'app**: el nom és "Robert" (`productName` a `electron-builder.yml`, `APP_NAME` a `main.ts`, appId `com.trevsmart.robert`). També dona nom al directori de perfil i a l'element del clauer de macOS on `safeStorage` guarda la clau dels tokens. Si es canvia, es perden els settings i els tokens desats.
- **Actualitzacions**: l'app no s'actualitza sola; avisa quan hi ha una versió nova i obre la descàrrega de l'instal·lador (igual a macOS i Windows, sense signatura). Publicar una GitHub Release amb el tag = versió del `package.json` dispara `.github/workflows/release-standalone.yml`, que hi adjunta els `.dmg` (arm64 i x64) i l'`.exe`. Lògica a `src/standalone/updateCheck.ts`; menú «Check for Updates…». Vegeu «Releases and updates» a [docs/STANDALONE.md](docs/STANDALONE.md).
- **Perfil aïllat**: `ROBERT_STANDALONE_USER_DATA=<dir>` fa servir un altre directori de dades (útil per a proves).

### Regles per mantenir les dues versions

1. La lògica de producte va sempre al codi compartit (`src/webview/**`, message handlers, `src/libs/**`), mai a `src/standalone/` ni només a `src/extension.ts`.
2. Si el codi compartit comença a fer servir una API nova de `vscode`, cal afegir-la al shim (o fer-ne un no-op / error clar) i ampliar `src/standalone/host/sharedCodeOnShim.test.ts`.
3. Si la UI fa servir una variable CSS `--vscode-*` nova, cal afegir-la a les dues paletes de `src/standalone/host/theme.ts` (el test `host.test.ts` falla si en falta alguna).
4. Els settings nous es declaren com sempre al `package.json` (el diàleg de settings es genera a partir d'aquí); només si de debò no poden variar per workspace, posa'ls `"scope": "application"`. Els secrets mai són settings: es desen amb `CredentialStore`.
5. Comprova els canvis a les dues versions (F5 per l'extensió, `npm run standalone:start` per l'app).

Documentació completa: [docs/STANDALONE.md](docs/STANDALONE.md)

## Cursor Cloud specific instructions

Scope: the main product is the VS Code extension (root `package.json`). `server/` is an **optional** collaboration backend (Express + WebSocket + PostgreSQL, disabled by default via `robert.collaboration.enabled`, with a deployed prod instance at `https://robert-8vdt.onrender.com`); it is not needed to develop/run the extension and requires a PostgreSQL DB to run locally.

Dependencies are installed automatically by the startup update script (`npm install` at repo root). Node 22 is used (matches `.github/workflows/copilot-setup-steps.yml`).

Standard commands (see root `package.json` scripts; do not duplicate here):
- Lint: `npm run lint`. Build (dev): `npx tsc -p ./` then `npm run build:webview` (or `npm run compile:fast`). Avoid `npm run compile` for a quick build — it also runs `format` + `lint:fix` which currently fail on pre-existing lint errors.
- Unit tests: `npm test` (vitest). VS Code integration tests: `npm run test:vscode` (downloads VS Code to `.vscode-test/`, runs headless under the existing `DISPLAY`).

Known-baseline failures (pre-existing in committed code, NOT environment problems — do not treat as regressions you must fix unless asked): `npm run lint` reports ~50 errors / ~190 warnings (React hooks / react-compiler rules), and `npm test` has 2 failing tests in `test/SettingsManager.test.ts` (mock `createOutputChannel` lacks `.error()`).

Running the extension in a GUI (headless desktop is available on `DISPLAY=:1`): there is no system `code` binary, but `npm run test:vscode` downloads one to `.vscode-test/vscode-linux-x64-<ver>/code`. Launch the Extension Development Host with:
`DISPLAY=:1 .vscode-test/vscode-linux-x64-<ver>/code --no-sandbox --disable-gpu --user-data-dir=/tmp/vscode-user --extensions-dir=/tmp/vscode-ext --extensionDevelopmentPath="$PWD" "$PWD/test-workspace"`
The `dbus`/`gpu` errors it prints are harmless in this sandbox. Build the webview (`npm run build:webview`) before launching or the side panel renders blank.

Network egress caveat (important): the Cloud Agent sandbox enforces an outbound allowlist. `github.com` (git) is reachable, but external HTTPS to `*.atlassian.net` and the collaboration server `robert-8vdt.onrender.com` may be blocked. In that case the "Robert" output channel showing Jira connection errors is a network restriction, not a bad API token or extension bug.