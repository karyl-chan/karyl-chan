# `@karyl-chan/ui` 重構計畫：以 Master UI 為基底

`@karyl-chan/ui` 以 [Master UI](https://github.com/master-co/ui)（`@master/ui`）為基底重寫。
這份文件取代先前的「layout / provider / field / composite 四層」計畫；那份計畫的 Phase 1–2
不再進行，其中仍成立的需求已併入下面的元件清單。

## 原則

1. **外觀沿用 Master UI。** 表面與灰階配色、框線、陰影、字級、間距、動效全部用 Master UI 的 token 與數值；
   只有品牌色與狀態色換回 karyl 的色值，圓角整體縮小（見「配色與圓角」）。
2. **同類型元件以 Master UI 為準。** 按鈕、欄位、對話框、選單等的設計、框線、padding、margin
   一律照 Master UI 的樣式表，不另寫一份。
3. **包裝 Master UI 的原生元素與 CSS，不包裝它的 Vue 元件。** Master UI 的
   `frameworks/vue/*.vue` 不使用。元件直接輸出 Master UI 契約規定的原生標記
   （`<button class="btn">`、`<dialog class="dialog">`、`popover`），需要的話再掛
   `@master/ui/behaviors` 的行為腳本（只搬動 ARIA 屬性，與框架無關）。
4. **只在必要的介面維持輕包裝。** 一個元件保留下來，必須有 karyl 特有的行為：
   受控的開關狀態、手機改用底部 sheet、Promise 式確認、兩層分頁、URL 同步、
   Discord 動態頭像等。只是把 props 轉成 class 的元件一律移除，使用端直接寫 Master UI 標記。
5. **不考慮既有下游。** 重構期間不做相容層、不保留舊名稱。下游在重構完成、新版發布後，
   自行處理差異再升級。

## 套件形狀

| 項目 | 舊 | 新 |
| --- | --- | --- |
| 樣式 | `tokens.css`、`reset.css`、`use-drawer.css`、`use-popover.css`（原始碼直接發布） | `ui.css`：建置時由 Master CSS 編譯器產生的純 CSS，含 Master UI 主題（karyl 品牌與狀態色、圓角縮小）與選定元件的樣式表；`base.css`：Master CSS preset 的 base 層 |
| 使用端設定 | 匯入四份 CSS | 匯入 `@karyl-chan/ui/base.css` 與 `@karyl-chan/ui/ui.css`；不需要安裝或設定 Master CSS。使用指南：`packages/ui/README.md` |
| 圖示 | `@iconify/vue`（`material-symbols:*`，線上 API） | `@master/icons-vue`（內建於打包結果，離線可用） |
| 定位 | `@popperjs/core` | 原生 `popover` + CSS anchor positioning |
| 建置 | 無 | `pnpm --filter @karyl-chan/ui build` 產生 `dist/`；`prepack` 自動執行。需要 Node 24（`@master/css-compiler` 的要求） |

### CSS 載入路線

Master UI 的原始樣式表要靠 Master CSS 編譯器處理（`@theme`、`@mixin`、`@apply`）。
使用端（bot 前端、各 plugin）都沒有 Master CSS，所以由本套件在建置時編譯成純 CSS 發布，
做法與 Master UI 自己的 `standalone.css` 相同。

- `ui.css` 收錄 Master UI 全部的元件與 layout 樣式表（照 `master.css` 的匯入順序），建置時逐一核對每份 contract
  列出的 class 都有規則，少一個就建置失敗。Master UI 升級新增元件時自動跟上，不用維護清單。
- 需要 script 的元件，behavior 由 `@karyl-chan/ui/behaviors` 轉出（含型別），Vue 裡用 `useBehavior` 掛載；
  使用端不必直接依賴 `@master/ui`。用法見 `packages/ui/README.md`。
- `ui.css` 會註冊 Master UI 主題的所有 token 與 preset 的 `--spacing-*`、`--font-family-*`，
  使用端可以在自己的 CSS 直接用 `var(--color-surface-raised)`、`var(--spacing-md)` 等。
- 使用端可以在自己的模板直接寫 `ui.css` 收錄的 Master UI class（`btn btn-primary`、`badge`、`switch` …）。
- Master UI 的規則都在 `@layer components.ui`。使用端寫在 `@layer components` 或不在任何 layer 的規則都會蓋過它，不需要 `:deep` 或加長選擇器。
- `@master/ui` 以確切版本釘選；升級時檢查 playground 的外觀。

## 配色與圓角

淺色沿用 Master UI 預設的 Moonstone；深色的面板、線條、文字墨色改用 Discord 深色主題的色值
（設定面板的 `#1a1a1e` / `#202024`、欄位 `#1c1c20`、選中列 `#2e2e33`、較淡的分隔線，彈窗與 drawer 用 `#242428`
與頁面分層）。焦點、陰影與其餘 token 沿用 Master UI。高彩度的醒目色換回 karyl 舊 `tokens.css` 的值：

| Master UI token | karyl 值 |
| --- | --- |
| `--color-brand` / `-brand-ink` / `-brand-text` | Discord blurple `#5865f2` / 白 / `#4338ca`（深色 `#a5b4fc`） |
| `--color-info` / `-success` / `-warning` / `-danger` | 舊 `--link` / success / warn / `--danger` 色系 |

圓角整體縮小：每個元件的圓角都是「半徑 × `--corner-scale`」，外框的半徑又是「內容半徑 + 內距 ÷ scale」，
所以只把 `--corner-scale` 乘上 0.4（圓角 1 → 0.4，支援 `corner-shape: squircle` 的瀏覽器 1.6 → 0.64），
所有元件就一起變小，巢狀的圓角仍然對齊。膠囊形（`999px`）不受影響。要再調只改這一個係數。
彈窗與 drawer 例外：以 Master UI 公開的 `--dialog-radius` 放大到 `2rem`（乘上係數後約 12px 圓角、20px squircle），
讓浮在頁面上的面板圓一點。

Master UI 原本是單色介面：主要按鈕、開關、勾選、進度條都用墨色（`--color-surface-inverse`）。karyl 照 Discord
改成品牌色：`btn-primary` 套用 Master UI 給 `btn-brand` 的同一套 tone 配方（`--control-tone`）並以 `--color-brand`
上色；開啟的 `switch`、勾選的 `checkbox` / `radio`、`progress` / `progress-ring` 填品牌色，上面的勾、點與開關的
圓鈕用白色（`--color-brand-ink`）。停用（或忙碌中）的主要按鈕是半透明的品牌色（`opacity: .5`，同 Discord）；`btn-primary btn-danger` 不變，forced colors 仍用系統色。

深淺色切換沿用 `data-theme="light|dark"` 與 `useColorScheme()`。

## 元件清單

### 移除，改寫成 Master UI 標記

| 舊元件 | 改寫成 |
| --- | --- |
| `AppButton` | `<button class="btn">`；`variant`：primary → `btn-primary`、secondary → `btn`、ghost → `btn-quiet`、danger → `btn-primary btn-danger`；`size` → `btn-sm` / `btn-lg`；`loading` → `aria-busy="true"`；`block` → 使用端自己的寬度 |
| `AppBadge` | `<span class="badge">`；`tone` → `badge-info` / `-success` / `-warning` / `-danger`；`variant` outline → `badge-outline`、solid → `badge-ink`；`size="sm"` → `badge-sm` |
| `AppToggle` | `<input type="checkbox" role="switch" class="switch">`；`size="sm"` → `switch-sm` |
| `AppProgress` | `<progress class="progress">`；`size="sm"` → `progress-sm` |
| `AppMenuItem` | `<button class="menu-item" role="menuitem">`；`danger` → `menu-item-danger` |
| `AppSelect` | `AppPopover` 加 `same-width` |
| `reset.css` 的 `.btn-ghost` | `btn btn-quiet` |

### 保留的輕包裝

| 元件 | Master UI 基底 | 保留的 karyl 行為 |
| --- | --- | --- |
| `Stack` / `Cluster` / `Spacer` | Master CSS preset 的 `--spacing-*` | 由版面元件管理間距；`gap` 改吃 Master 的間距名稱（`3xs`…`5xl`） |
| `AppModal` | `<dialog class="dialog">`；手機用 `dialog-sheet dialog-swipe` + `dialog-handle`，`drawer` 行為讓它能往下滑關閉 | `visible` / `@close` 受控介面、`closeOnBackdrop`、`closeOnEscape`、`header` / `footer` slot、`size`（`sm` / `md` / `lg`） |
| `AppConfirmDialog`、`useConfirm` | `dialog dialog-sm` | Promise 式確認、`loading` / `error` / `progress`、載入中不可關閉 |
| `AppPopover` | `<div popover class="popover">` + anchor positioning | `v-model:open`、外部 `referenceEl`（元素或虛擬點）、`placement`、`sameWidth`、`closeOnContentClick`；手機改 `dialog-sheet` |
| `AppMenu` | `<div popover class="menu">` + `menu` 行為 | trigger slot、鍵盤操作（行為提供）、點選後關閉；手機改 `dialog-sheet`，項目沿用 menu 的字級與內距並對齊標題 |
| `AppSelectField` | 原生 `<select class="select">`；`filter` 時用 `combobox` + `listbox` 行為；手機上一律改成 `select` 樣式的按鈕（自帶下箭頭）開 `dialog-sheet`：sheet 內的 `listbox` 放在 dialog-body 裡，選項文字與標題對齊；`filter` 時上方是一般的 `input-group` 搜尋欄，由元件設定選項的 `hidden` 與 `aria-selected`（方向鍵、Enter 在欄位裡操作），否則用 `listbox` 行為 | 泛型值（數字、null）、分組、`filter`、手機 drawer（`drawerTitle`、`filterPlaceholder`）；`label` / `hideLabel` / `hint` / `error` 照 `AppTextField` |
| `AppTextField` / `AppTextArea` | `field` + `input` | `v-model` 修飾子、label / hint / error 的 ID 連結（hint、error 不再包在 `<label>` 內） |
| `AppTabs` / `AppTabsRouted` | `tabs`（primary）、`segmented`（pill）、直向 `tabs`（sidebar 子分頁）；手機改 `AppSelectField`，跟著開底部 sheet | 兩層分頁、鍵盤操作、`AppTabsRouted` 的 URL 同步 |
| `AppToast` + `useToastStore` | `toast-region` + `toast` + `toast` 行為 | store API、常駐通知只能按鈕關閉；新通知把 region 重新推到 top layer 頂端，蓋在 modal 之上，Esc 由行為轉交給下面的 modal |
| `AppItemCard` | `card card-flat` 裡放一列 `accordion`（`<details>` + `accordion-trigger` + `accordion-chevron` + `accordion-content`），依 Master UI「accordion 沒有底，放進 card」的指引；`leading` / `trailing` 疊在同一列、但在 summary 之外，按它們不會展開 | 左側色條、受控展開、`leading` / `title` / `trailing` / `footer`（`card-footer`）slot、內容展開時才掛載 |
| `UserAvatar` / `UserCard` / `UserItem` | `avatar` / `card` / `list-row` | Discord 動態頭像與橫幅的切換 |
| `UnreadPill` | `badge badge-sm badge-pill badge-ink`，底色換成 danger | 99+ 上限 |
| `Draggable` | 無樣式 | 拖曳與邊界吸附 |

### Composables

- **保留**：`useAppShell`、`useBreakpoint`、`useColorScheme`、`useConfirm`、`useFileDrop`、`useLongPress`、`useShiftKey`、`useToastStore`。
- **移除**：`useDrawer`、`usePopover`、`useClickOutsideStack`、`useScrollLock`、`useEscapeStack`、`lib/focus.ts`。原生 `<dialog>` 與 `popover` 已負責頂層、焦點鎖定、Escape 與點外關閉；
  疊在一起的 overlay 由瀏覽器依 top layer 順序先關最上層，不需要自己維護 Escape 堆疊。
- 這些 composable 都不靠模組層級的共用狀態運作，頁面上載入兩份套件（例如 Vite 開發模式的 dependency 預先打包）也不會壞：
  - `useConfirm()` 每次 `confirm()` 自己掛一個 `AppConfirmDialog`，關閉後卸載；不需要在 app 根部放 `GlobalConfirmDialog`。
    在元件 setup 裡呼叫時，確認框沿用該 app 的 context（provide、全域元件、設定），id 用自己的前綴，不會跟 app 的 `useId()` 撞號。
    同時問兩個問題時會疊起來，各自 resolve（舊版是新的取代舊的、舊的 resolve `false`）。
  - `useColorScheme()` 以 `<html data-theme>` 為準：ref 透過 MutationObserver 跟著屬性走，另一個分頁改了也會經 `storage` 事件同步。
  - `useToastStore` 是 pinia store，狀態在 pinia 實例上。
- `createVirtualElement` / `createVirtualElementFromEvent` 保留，供 `AppPopover` 的虛擬錨點使用。

## 瀏覽器基準

Master UI 需要 `light-dark()`、`oklch()`、`@layer`、CSS 巢狀、`:has()`、`popover`、`<dialog>`
（約 2024 年中以後的瀏覽器）。anchor positioning、`base-select`、`@starting-style`
是漸進增強：不支援時 popover 置中、下拉選單用平台原生清單、沒有進出場動畫。

## 進行方式

1. **重寫**（本分支）：建置、配色、元件、測試、playground（`packages/ui/playground`，`pnpm --filter @karyl-chan/ui dev`）。
2. **隔離下游**（獨立的 `chore` PR，先合併）：bot 前端與 plugin-example 原本用 `workspace:*`，改釘 npm 上的
   `@karyl-chan/ui@0.5.0`，重構不會讓它們的建置壞掉；它們之後自行遷移時再改回 `workspace:*`。
   拆開是為了讓重寫的 PR 不動到 `packages/bot`，release-please 才不會多開一個 bot 版本。
3. **發布**：release-please 依 `feat(ui)` 開出 0.6.0 的 release PR，由 owner 合併後發布。
4. **下游自行升級**：bot 前端、plugin-example、plugin-radio、plugin-xiangqi、plugin-quest-game、
   aktest，以及工作區外的使用端，各自照上面的對照表遷移。

### 下游遷移時要注意

- 匯入改成 `@karyl-chan/ui/base.css` + `@karyl-chan/ui/ui.css`，刪掉舊的四份 CSS。
- 舊 token（`--bg-surface`、`--text-muted`、`--border`、`--accent`、`--radius-*`、`--space-*` …）全部移除，改用 Master UI 的 token。
- 淺色的表面、灰階與文字色換成 Master UI 預設，深色換成 Discord 深色主題的面板色；品牌色（blurple）與狀態色維持 karyl 的色值。
- 直接改 ui 內部 class 的地方會失效：plugin-radio 的 `.app-btn--loading`、`.app-item-card__chevron`；
  bot 的 `:deep(.app-toggle)`、`:deep(.app-badge)`、`.mono :deep(input)`；aktest 的 `.closest(".app-popover-content")`。
- `AppModal` 的 `width`、`padding` props 移除，改用 `size` 與 Master UI 的 dialog 版面。
- 舊 drawer 的 `drawerPlacement`（top / left / right）不再提供，手機一律是底部 sheet；下游目前沒有用到。
- `AppItemCard` 的 `#title` 在 `<summary>` 裡，只放文字；按鈕、開關要放 `#trailing`。
- `icon` props（AppButton、AppBadge、AppMenuItem）隨元件移除；圖示改用 `@master/icons-vue`，加上 `class="icon"`。
- AppButton 的 `loading` 改成 `<button class="btn" aria-busy="true">` 並在按鈕裡放 `<span class="spinner spinner-inline" aria-hidden="true"></span>`：Master UI 的 `aria-busy` 只讓按鈕停止回應，不會自己畫 spinner。karyl 讓忙碌中的按鈕畫成同類按鈕的停用樣式（一般按鈕是平的凹槽、停用墨色；主要按鈕是半透明品牌色；spinner 跟著文字色），直到工作結束；它仍可聚焦，游標維持 `progress`。
- `AppTextField` 的 `muted`、`fullWidth` props 移除；`class` / `style` 落在外層 `field`，其餘屬性落在 `input`。
- `AppTabs` 新增 `variant`（`underline` 預設、`pill`）與 `label` / `subLabel`（tablist 的無障礙名稱）。
- `UserCard` / `UserItem` 的 BOT 標籤可用 `botLabel` 換字；`UserItem` 的 `active` 以 `aria-current` 表示，
  `click` 事件帶出原始的 `MouseEvent`（判斷修飾鍵、中鍵）。
- `AppMenu` / `AppPopover` 會在 `#trigger` 的第一個元素加上 `aria-haspopup`（`menu` / `dialog`，觸發元素自己寫了就保留）與 `aria-expanded`，使用端不用自己標。
- `GlobalConfirmDialog` 移除：刪掉 app 根部的 `<GlobalConfirmDialog />`，`useConfirm()` 的 `confirm()` 用法不變；
  `useConfirm()` 只回傳 `confirm`（`pending`、`handleConfirm`、`handleClose` 移除）。
- `useEscapeStack` 移除：bot 前端用到它的四個自製 overlay 改用原生頂層元件——`QuickSwitcher` 改 `AppModal`、
  `ImageLightbox` 改 `<dialog>`（可用 Master 的 `lightbox`）、`MessageContextMenu` 改 `AppMenu` 或指向游標的 `AppPopover`、
  `PinnedPanel` 改 `AppPopover` 或 `AppModal`。
- `useColorScheme()` 的 `colorScheme` 改為可寫的 computed，寫入等同 `setColorScheme()`。
- `packages/ui` 開啟 `noUncheckedIndexedAccess`：使用端開這個選項時，不會再從庫的原始碼冒出錯誤。
- `Stack` / `Cluster` 的 `gap` 改用 Master 的 spacing 級距（`2xs`…`5xl`），舊的數字級距失效。
