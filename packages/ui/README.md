# @karyl-chan/ui 使用指南

karyl-chan 的 bot 前端與各 plugin webui 共用的 Vue UI。外觀與元件全部來自 [Master UI](https://ui.master.co)，
用它的預設主題：配色、圓角、陰影、字級、動效都是 Master UI 的值，本套件不另外定義。

**使用端不需要 Master CSS。**不用安裝 `@master/css`，也不用設定它的 Vite 插件或編譯器。Master UI 的樣式表已經在
本套件建置時編成純 CSS，需要 script 的元件，其 behavior 也由本套件轉出。

## 能用什麼

| 順位 | 你要的 | 用什麼 | 從哪裡來 |
| --- | --- | --- | --- |
| 1 | 本套件已經包好的元件：彈窗、確認框、浮層、選單、下拉欄位、通知、分頁、文字欄位、Discord 使用者顯示… | karyl 的 Vue 元件 | `@karyl-chan/ui` |
| 2 | 本套件沒有包、只是外觀的 Master UI 元件或 layout（按鈕、徽章、卡片、表格、清單…） | 直接寫它的 HTML 標記與 class | 樣式在 `@karyl-chan/ui/ui.css` |
| 3 | 本套件沒有包、需要 script 的 Master UI 元件（日曆、看板、樹狀選單、拖曳排序…） | 標記 + behavior | `@karyl-chan/ui/behaviors`，在 Vue 裡用 `useBehavior` 掛上 |
| — | 顏色、間距、字級 | CSS 變數 `var(--color-…)`、`var(--spacing-…)` | `ui.css` 已註冊全部 token |
| — | 圖示 | `@master/icons-vue` | 自己加依賴（見下方） |

**一律照順位：本套件有包的就用包好的元件，不要自己寫同一個 Master UI 元件的標記。**包裝元件裡有 karyl 的
行為與修正（手機改底部 sheet、受控狀態、無障礙屬性、各瀏覽器的問題），自己寫標記就全部少掉，而且各頁的行為會不一致。
**彈出類尤其如此**，見下一節。

反過來，本套件沒有包的元件，**不要**為了「統一」自己再包一層只是把 props 轉成 class 的元件，直接寫標記就好。

## 彈出類一律用包裝元件

彈窗、浮層、選單、下拉清單、確認框、通知這些會「彈出來」的介面，**一定要用本套件的元件**，不要直接寫 Master UI 的
`<dialog class="dialog">`、`<div popover class="popover">`、`<div popover class="menu">`、`toast-region` 標記，也不要
自己用 `popovertarget` / `commandfor` 開關它們。

| 要做的 | 用這個 | 不要直接寫 |
| --- | --- | --- |
| 彈窗、表單對話框 | `AppModal` | `<dialog class="dialog">` |
| 確認「要不要做」 | `useConfirm()` 的 `await confirm({...})`；需要載入中、錯誤訊息時用 `AppConfirmDialog` | 自己組 dialog + 兩個按鈕 |
| 點按鈕出現的浮層（分享、小表單、篩選） | `AppPopover`（`#trigger` slot） | `<div popover class="popover">` |
| 標題旁「這是怎麼運作的」說明 | `AppHelpTip`（`label` + 內文 slot） | 自己組 `AppPopover` + `?` 按鈕 |
| 右鍵選單（取代瀏覽器的右鍵選單；長按、ContextMenu 鍵、Shift+F10 也會開） | `AppContextMenu`（`target` + `on`，或自己呼叫 `openAt(event)`），項目同 `AppMenu` | `<div popover class="menu menu-context">` + 自己掛 `contextMenu()`、`AppPopover` 加自己寫的方向鍵 |
| 在指標位置出現的浮層（選取文字後的工具列） | `AppPopover` + `referenceEl`（用 `createVirtualElementFromEvent(event)` 建立） | 自己算座標的 `position: fixed` 浮層 |
| 滑過或聚焦連結時的預覽（票、使用者的摘要卡） | `AppHoverCard`（`#trigger` slot；多個觸發元素共用一張、或 `v-html` 內容用 `delegateRoot` + `delegateSelector`） | `<div popover="hint" class="popover">` + 自己寫 `interestfor` |
| 一個按鈕後面的幾個動作 | `AppMenu`，項目寫 `<button class="menu-item" role="menuitem">` | `<div popover class="menu">` |
| 從清單選一個值（可搜尋也是） | `AppSelectField`（`filter` 開啟搜尋） | `combobox` / `listbox` 標記、自製下拉 |
| 操作完成的通知 | `useToastStore().show(...)`，根部放一個 `<AppToast />` | `toast-region` 標記 |

為什麼一定要用包裝：

- **手機自動改成底部 sheet。**`AppModal`、`AppPopover`、`AppMenu`、`AppContextMenu`、`AppSelectField` 在手機寬度會變成可以往下滑
  關閉的底部 sheet，內容與桌面版相同。直接寫標記的話，手機上會是一個置中的小彈窗或貼在按鈕旁的浮層。
- **開關狀態和 Vue 同步。**`AppModal` 的 `visible`：Esc、點背景、往下滑都只發出 `close`，關不關由呼叫端決定
  （例如表單還沒存就不關），`visible` 一直是 true 就不會關。`AppPopover` 的 `v-model:open`：點外面或按 Esc
  被瀏覽器關掉時，狀態會同步回 `false`。直接寫標記時，瀏覽器自己開關它，Vue 的狀態就和畫面對不上。
- **已經修好的瀏覽器問題。**sheet 開在畫面外、拖到視窗外放開後打不開、按觸發鈕關不掉浮層又立刻重開、關閉動畫
  還沒播完內容就消失、確認框的 id 與 app 撞號……這些都在包裝元件裡處理掉了。
- **無障礙屬性與鍵盤。**觸發鈕會自動加上 `aria-haspopup` / `aria-expanded`；選單有方向鍵、Home / End、字母跳轉，
  關閉後焦點回到觸發鈕；下拉欄位有 label、hint、error 的關聯。
- **疊放順序。**通知永遠浮在彈窗之上，Esc 先關最上層。

Master UI 有、但本套件還沒有包的彈出元件，才直接寫標記：

| 元件 | 怎麼用 | 注意 |
| --- | --- | --- |
| `tooltip` | `interestfor` + `<div popover="hint" class="tooltip">`，不需要 script | 只能補充按鈕名稱，不能取代 `aria-label`；手機沒有 hover，不要把必要資訊只放在 tooltip |
| `coachmark` | 照合約標記 | 手機上不會變成 sheet |
| `lightbox` | 單張圖片放大看請用 `AppImageLightbox`；一組圖片輪播才寫 `<dialog class="lightbox">` | 同上；開關請自己同步 Vue 狀態 |
| `command`（指令面板） | `<dialog class="dialog command">` + `command` behavior | 同上 |

這些如果在專案裡會用到第二次以上，請在本套件新增包裝元件，而不是在各頁各寫一份。

## 安裝與設定

```bash
pnpm add @karyl-chan/ui
```

Peer dependencies：`vue` ≥ 3.5、`pinia` ≥ 3；用到 `AppTabsRouted` 才需要 `vue-router` ≥ 4。

要用圖示的話，自己加 `@master/icons-vue`。它是本套件的依賴，但 pnpm 不讓專案 import 沒列在自己
`package.json` 的套件：

```bash
pnpm add @master/icons-vue
```

在 app 進入點載入兩份樣式，只載一次，順序如下：

```ts
// main.ts
import '@karyl-chan/ui/base.css'; // reset 與基本排版（Master CSS preset 的 base 層）
import '@karyl-chan/ui/ui.css';   // Master UI 的主題、全部元件與 layout
```

到這裡就設定完了。

> 關於 `@master/css`：`@master/ui`（本套件的依賴）把 `@master/css` 列為 peer dependency。pnpm 預設
> （`auto-install-peers=true`）會自動裝上它，但執行時完全用不到：樣式已預先編好，behavior 也不 import 它。
> 如果你關了 auto-install-peers 而看到缺少 peer 的警告，可以在根目錄的 `package.json` 忽略它：
> `"pnpm": { "peerDependencyRules": { "ignoreMissing": ["@master/css"] } }`。

## 使用 karyl 的 Vue 元件

```vue
<script setup lang="ts">
import { AppModal, AppSelectField, Stack, useConfirm, useToastStore } from '@karyl-chan/ui';

const { confirm } = useConfirm();
const toast = useToastStore();

async function remove() {
    if (await confirm({ title: '刪除行為？', message: '無法復原。', confirmLabel: '刪除', confirmVariant: 'danger' })) {
        toast.show('已刪除', 'success');
    }
}
</script>
```

| 元件 | 用途 |
| --- | --- |
| `Stack` / `Cluster` / `Spacer` | 版面間距（`gap` 用 Master 的級距 `3xs`…`5xl`） |
| `AppModal` | 受控彈窗（`visible` + `@close`）；手機自動改成可下滑關閉的底部 sheet |
| `useConfirm` / `AppConfirmDialog` | `await confirm({...})` 回傳 `true` / `false`；不需要在根部放任何元件 |
| `AppPopover` / `AppMenu` | 錨定在觸發元素上的浮層與選單；手機改底部 sheet |
| `AppContextMenu` | 右鍵選單：在指標位置或元素中間開的 `menu`，有選單的鍵盤操作，關閉後焦點回到原元素；手機改底部 sheet；見下方「右鍵選單」 |
| `AppHoverCard` | 滑過與聚焦時的預覽（`popover="hint"` + `interestfor`）；見下方「滑過預覽」 |
| `AppHelpTip` | 標題旁的圓形 `?` 按鈕，點開是「這是怎麼運作的」說明（內文放 slot）；`label` 是說明的對象，用於按鈕的無障礙名稱（預設 `Help: <label>`，換語言用 `buttonLabel`）與手機 sheet 的標題 |
| `AppSelectField` | 下拉欄位（原生 select；`filter` 時可搜尋），支援 `label`、`hint`、`error`、`hideLabel`；選項的 `note` 是接在標籤後面的次要標註，不列入搜尋 |
| `AppTextField` / `AppTextArea` | 文字欄位，label、hint、error 都有無障礙關聯 |
| `AppTabs` / `AppTabsRouted` | 兩層分頁；手機放不下時橫向捲動，選中的分頁會保持在畫面內；`AppTabsRouted` 會同步到網址 |
| `AppToast` + `useToastStore` | 通知；app 根部放一個 `<AppToast />` |
| `AppDisabledReason` | 停用的按鈕旁顯示為什麼不能按（次要文字，以 `aria-describedby` 關聯） |
| `AppCopyButton` | 只有圖示的複製鈕（`value` + `label`；按鈕名稱預設 `Copy <label>`，換語言用 `buttonLabel`）：按下後圖示短暫換成勾，旁邊的 `role="status"` 說「已複製」或沒複製的原因，3 秒後清空，同一句再出現也會再播報；值含控制字元（換行、escape sequence）時不複製，免得貼到終端機執行和畫面不同的東西。各句字樣用 `copiedMessage`、`failedMessage`、`emptyMessage`、`controlCharactersMessage` 換；判斷邏輯另外匯出為 `copyRefusal` |
| `AppErrorNotice` | 留在原地的錯誤提示：一句原因（`message`）、下一步放 `#actions`（一個 `btn btn-xs` 或連結）、伺服器原文收合在 `detail`（切換字樣 `detailsLabel`，預設 "Details"）；toast 會自己消失、放不了按鈕，需要下一步的錯誤用這個 |
| `AppItemCard` | 可展開的設定卡片 |
| `AppCollapsible` | 可收合的區塊（側欄清單、資訊面板）：標題列是按鈕，收合時顯示 `count` 與 `alert` 徽章，`#end` 放標題列尾端的動作，`storageKey` 記住開合，`reveal()` 展開並把焦點移到標題列 |
| `UserAvatar` / `UserCard` / `UserItem` / `UnreadPill` | Discord 使用者顯示 |
| `AppPendingFiles` | 選了還沒送出的檔案：圖片是縮圖（本機 object URL，檔案離開清單或元件卸載時釋放），其他檔案是名稱與大小；各有移除鈕（`@remove(index)`）。放在 composer 裡時給它 `class="composer-attachments"` |
| `AppAttachmentList` | 已送出的附件（`items: AttachmentItem[]`）：`image` 的是縮圖，按下看大圖；其他檔案一列一個，名稱就是下載連結。`url` / `downloadUrl` 由使用端提供；`removable` + `busyId` 是移除鈕；`flag` 或 `#flag` slot 是旁邊的徽章 |
| `AppImageLightbox` | 一張圖片放大看（`visible` + `@close`，用 `AppModal` 做的）；預設 slot 是圖片下方的說明 |
| `formatFileSize` | 檔案大小的文字（`3.4 KB`、`4.2 MB`） |
| `useColorScheme` | 深淺色切換（`light` / `dark` / `system`），寫在 `<html data-theme>` |

欄位旁邊要放按鈕時用 `#append`（`AppTextField`、`AppTextArea`、`AppSelectField` 都有），不要自己用 `Cluster` 排：按鈕會和
輸入框在同一列，hint 與 error 在整列下方。

```vue
<AppTextField v-model="url" label="PR 網址" hint="或這個 repo 的 #12">
    <template #append><button type="submit" class="btn">連結</button></template>
</AppTextField>
```

按鈕停用時用 `AppDisabledReason` 寫出原因，不要用 `title` 或 tooltip：停用的按鈕不在焦點順序裡，鍵盤與觸控使用者看不到
tooltip，`title` 也不保證會顯示。`reason` 有值時原因以次要文字顯示在按鈕旁，slot 的 `describedby` 交給按鈕的
`aria-describedby`；`reason` 為空時什麼都不顯示。忙碌中（有 spinner）或原因已經寫在旁邊時不必再加。

```vue
<AppDisabledReason :reason="blocker" v-slot="{ describedby }">
    <button type="button" class="btn" :disabled="!!blocker" :aria-describedby="describedby">合併</button>
</AppDisabledReason>
```

```vue
<AppCollapsible ref="tickets" title="工作票" :count="items.length" :alert="waiting"
    :alert-label="(n) => `${n} 件等你處理`" storage-key="sidebar.tickets" :level="3">
    <template #end><RouterLink to="/tickets">全部</RouterLink></template>
    <ul class="list">…</ul>
</AppCollapsible>
```

`count` / `alert` 只在收合時出現；徽章的無障礙名稱預設是英文（`5 items`、`1 waiting for you`），用 `countLabel` /
`alertLabel` 傳入函式改寫。localStorage 被封鎖時，開合只在這次頁面內有效。展開時內容淡入、箭頭翻轉（120ms），
`prefers-reduced-motion` 時都不播放。

`AppPopover` / `AppMenu` 的 `#trigger` 會把 `aria-haspopup`、`aria-expanded` 與錨點放在 slot 的第一個元素上，所以觸發元素要是按鈕本身。
要用目前使用者（頭像、名稱）當觸發鈕時，用 `UserItem` 的 `as="trigger"`：根元素就是按鈕，傳給它的屬性（例如 `aria-label`）也落在按鈕上。

```vue
<AppMenu aria-label="帳號">
    <template #trigger><UserItem as="trigger" :name="me.name" :avatar-url="me.avatar" aria-label="帳號選單" /></template>
    <button type="button" class="menu-item" role="menuitem" @click="signOut">登出</button>
</AppMenu>
```

附件的文字預設是英文（`Remove …`、`View image …`），中文介面用 `label`、`removeLabel`、`viewLabel` 等 props 換掉：

```vue
<form class="composer">
    <AppPendingFiles
        class="composer-attachments"
        :files="files"
        label="要附上的檔案"
        :view-label="(name) => `查看圖片 ${name}`"
        :remove-label="(name) => `移除 ${name}`"
        close-label="關閉"
        @remove="(i) => files.splice(i, 1)"
    />
    <textarea class="composer-field" aria-label="訊息"></textarea>
    …
</form>

<AppAttachmentList :items="attachments.map((a) => ({
    id: a.id, name: a.name, size: a.size, image: a.kind === 'image',
    url: `/files/${a.id}`, downloadUrl: `/files/${a.id}?download=1`,
}))" />
```

### 右鍵選單

`AppContextMenu` 取代瀏覽器的右鍵選單。桌面是 Master UI 的 `menu menu-context`，開在指標的位置，碰到視窗邊緣會往內翻；
鍵盤開（ContextMenu 鍵、Shift+F10）時開在元素中間。打開後焦點移到第一個項目，方向鍵、Home、End、打字找項目都是
Master UI menu behavior 的操作；Esc、Tab、點外面或選了項目就關閉，焦點回到開選單的元素。手機寬度改成底部 sheet。

一份選單給清單的每一列用：`target` 是清單，`on` 是列的 selector。右鍵、長按（iOS 也可以）、ContextMenu 鍵、Shift+F10
都會開，列以外的地方保留瀏覽器自己的選單。列要能取得焦點（`tabindex="0"` 或本身是連結、按鈕）才收得到按鍵。
開給哪一列由 `@open` 與 slot 的 `item` 告訴你。

```vue
<ul ref="list">
    <li v-for="row in rows" :key="row.id" :data-id="row.id" tabindex="0">{{ row.name }}</li>
</ul>
<AppContextMenu :target="list" on="[data-id]" aria-label="這一列的動作" drawer-title="這一列" @open="current = $event.dataset.id">
    <button type="button" class="menu-item" role="menuitem" @click="rename(current)">重新命名</button>
    <hr class="menu-separator">
    <button type="button" class="menu-item menu-item-danger" role="menuitem" @click="remove(current)">刪除</button>
</AppContextMenu>
```

已經有自己的 `@contextmenu` 或按鍵處理時，改呼叫 exposed 的 `openAt(event, element?)`：有座標的滑鼠事件開在指標位置，
鍵盤事件或鍵盤觸發的 `contextmenu`（沒有座標）開在 `element`（預設是事件的 `currentTarget`）中間。

```vue
<a :href="url" @contextmenu="menu.openAt($event)">…</a>
<AppContextMenu ref="menu" aria-label="對話">…</AppContextMenu>
```

選了項目時，選單會先關、焦點先回到原元素，才執行項目自己的 `@click`，所以項目打開的對話框能保有它取得的焦點。

各元件的 props 寫在原始碼開頭的註解裡（`src/components/*.vue`）。

### 滑過預覽（`AppHoverCard`）

連結或按鈕在滑鼠滑過、鍵盤聚焦時顯示的預覽卡，例如票號 chip 滑過時顯示標題與狀態。用的是 Master UI `popover` 合約的
`popover="hint"` + 觸發元素上的 `interestfor`（interest invokers），由瀏覽器開關，不需要 script；觸控螢幕上是長按。

```vue
<AppHoverCard>
    <template #trigger><a :href="url" class="chip">#{{ ticket.number }}</a></template>
    <strong>{{ ticket.title }}</strong>
    <p>{{ ticket.state }}</p>
</AppHoverCard>
```

- **觸發元素要能自己運作。**`#trigger` 的第一個元素會被加上 `interestfor`，它必須是 `<a href>` 或 `<button>`。
  預覽只能是補充：不支援 interest invokers 的瀏覽器不會出現預覽，手機上也沒有 hover，所以不要把必要資訊或操作只放在預覽裡。
- **一張預覽給很多觸發元素共用**（清單、`v-html` 的 Markdown）：給 `delegateRoot`（容器元素）與 `delegateSelector`，
  容器底下符合的元素都會被加上 `interestfor`，之後換掉的內容也會。default slot 的 `trigger` 是目前指標或焦點所在的那一個
  （在瀏覽器顯示預覽之前就更新），依它渲染內容。只有一個在別處的觸發元素時用 `referenceEl`。

  ```vue
  <div ref="body" v-html="html" />
  <AppHoverCard :delegate-root="body" delegate-selector="a[data-ref]">
      <template #default="{ trigger }"><RefSummary v-if="trigger" :ref-id="trigger.dataset.ref" /></template>
  </AppHoverCard>
  ```

- **`fallback`**：瀏覽器沒有 interest invokers 時，改用指標（滑鼠、筆；不含觸控，點一下仍然只是跟著連結走）與焦點事件，
  在 `openDelay`（預設 500 ms）後呼叫 `showPopover()`、離開 `closeDelay`（預設 250 ms）後 `hidePopover()`，Esc 也會關。
  指標從觸發元素移進預覽時不會關。不開的話照 Master UI 合約，這種瀏覽器就不顯示預覽。
- `placement` 與 `AppPopover` 相同；`show`（帶觸發元素）、`hide` 事件；`hide()` 可以立即關掉。

## 直接使用 Master UI 元件

先確認本套件沒有包。以下 Master UI 元件已經有包裝，請用右邊的元件，不要自己寫它們的標記：

| Master UI 元件 | 用這個 |
| --- | --- |
| `dialog`（含手機的 `dialog-sheet`） | `AppModal`、`useConfirm` / `AppConfirmDialog` |
| `popover` | `AppPopover`；`popover="hint"` 的滑過預覽用 `AppHoverCard` |
| `menu` | `AppMenu`；`menu-context`（右鍵選單）用 `AppContextMenu` |
| `select`、`combobox`、`listbox`（表單裡選一個值） | `AppSelectField` |
| `toast` | `AppToast` + `useToastStore` |
| `alert` 顯示錯誤（`alert-danger`） | `AppErrorNotice` |
| `copy` 複製一個值（分支、路徑、commit） | `AppCopyButton`（拒絕含控制字元的值，狀態看得見） |
| `tabs`、`segmented` 當作頁內分頁（`role="tablist"`） | `AppTabs` / `AppTabsRouted` |
| `field` + `input` / `textarea` | `AppTextField` / `AppTextArea` |
| `avatar` 顯示 Discord 使用者 | `UserAvatar` / `UserItem` / `UserCard` |
| `accordion` 當作會收合的區塊（標題列要放數量、提醒或其他動作，或要記住開合） | `AppCollapsible`（一列列在原地展開的清單仍用 `accordion` / `AppItemCard`） |
| `composer-attachments` 裡的待送檔案 | `AppPendingFiles` |
| 單張圖片的 `lightbox` | `AppImageLightbox` |

（換頁用的連結式分頁不是 tablist，可以直接寫 `<nav>` 裡的 `tabs` + `RouterLink` 與 `aria-current="page"`。）

其他元件都是「原生元素 + class」，直接寫在模板裡就好：

```vue
<template>
    <button type="button" class="btn btn-primary">儲存</button>
    <span class="badge badge-success">啟用</span>
    <input type="checkbox" role="switch" class="switch" aria-label="通知">

    <div class="card">
        <div class="card-header"><h3 class="card-title">標題</h3></div>
        <div class="card-body">內容</div>
    </div>

    <div class="scroll-area" role="region" tabindex="0" aria-labelledby="runs-title">
        <table class="table table-sticky">
            <caption id="runs-title" class="table-title">執行紀錄</caption>
            …
        </table>
    </div>
</template>
```

**去哪裡查標記怎麼寫：**

- 文件：`https://ui.master.co/components/<名稱>`，例如 `/components/kanban`。
- 本機：`pnpm --filter @karyl-chan/ui dev` 後打開 <http://localhost:5190/gallery.html>，可以看到 155 個元件
  的樣子。這一頁只載入本套件的 CSS 與 behavior；範例沒有寫到的寬度、底與內距由
  `playground/gallery-stages.ts` 和 `gallery.css` 補上，可以照著看怎麼擺。
- 每個元件的「合約」（contract）寫明它的 class、該放在哪個元素、靠哪些 ARIA 屬性切換狀態、可以調的 CSS 變數，
  以及最小的正確標記（`example`）。

**寬度、底與內距由你的頁面給。**Master UI 的元件會撐滿所在的欄位，也不會替內容留白，直接把範例標記放進頁面會貼邊：

- `sheet`、`well`、`tray` 只有材質，沒有內容的內距（`card`、`dialog`、`popover` 才有）。
- `table`、`list`、`accordion` 沒有自己的底，要放進 `card` 或 `sheet`。`table` 的儲存格自帶左右內距，可以貼齊
  `sheet` 的邊；`list`、`accordion`、`checklist`、`data-list` 只有上下內距，左右要由外層給。
- `page`、`shell`、`auto-grid`、`bento`、`masonry` 只負責排列，裡面每一塊的底與內距自己加。
- 並排的 `chip`、`badge`、`avatar`、`btn` 之間的間距用 `Cluster`；上下堆疊用 `Stack`。

**狀態用原生屬性與 ARIA 表達，不用 class。**停用就寫 `disabled`；選中寫 `aria-selected` / `aria-current`；
展開寫 `aria-expanded`；忙碌寫 `aria-busy="true"`。例如忙碌中的按鈕：

```html
<button type="button" class="btn btn-primary" aria-busy="true">
    <span class="spinner spinner-inline" aria-hidden="true"></span>
    儲存中
</button>
```

### 圖示

```vue
<script setup lang="ts">
import TrashIcon from '@master/icons-vue/native/16/soft/trash';
</script>

<template>
    <button type="button" class="btn btn-quiet btn-square" aria-label="刪除">
        <TrashIcon class="icon" aria-hidden="true" />
    </button>
</template>
```

只有圖示的按鈕一定要有 `aria-label`。

## 需要 script 的元件

原生元素做不到的互動（自動完成、日曆、看板、樹狀選單、拖曳排序…），Master UI 用 behavior 補上。behavior
是一個函式：傳入元件的根元素就會掛上，回傳的函式用來卸除。它只會改 ARIA 屬性與 CSS 變數，畫面由 `ui.css` 負責。

| script | 元件 |
| --- | --- |
| 必要 | `command`、`calendar`、`kanban`、`sortable`、`tags`、`editable`、`otp`、`stepper`、`wheel`、`dial`、`splitter`、`compare`、`cropper`、`signature`、`color-picker`、`gradient`、`panel`、`cascader`、`transfer`、`copy`、`hold`、`pan-zoom` |
| 選用（沒有也能用，有了才有鍵盤操作等加強） | `tree`、`toolbar`、`chart`、`carousel`、`gantt`、`schedule`、`player`、`transcript`、`avatar`、`range`、`vote`、`table`、`navbar`、`password`、`suggest`、`emoji`、`qr`、`barcode`、`scroll-area`（`role="log"`）… |
| 已由包裝元件處理，**不要自己掛** | `menu`（`AppMenu`）、`contextMenu`（`AppContextMenu`）、`combobox` / `listbox`（`AppSelectField`）、`drawer`（`AppModal` 的手機 sheet）、`toast`（`AppToast`）、`tabs`（`AppTabs` 自帶分頁的鍵盤操作） |

在 Vue 裡用 `useBehavior` 掛上，元素出現時自動掛、元件卸載時自動卸：

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { useBehavior } from '@karyl-chan/ui';
import { calendar } from '@karyl-chan/ui/behaviors';

const root = ref<HTMLElement | null>(null);
const handle = useBehavior(root, calendar);
// handle.value?.value 是目前選中的日期。選好時根元素發出 change，event.detail.value 是選中的值
function onChange(event: Event) {
    const { value } = (event as CustomEvent<{ value: string | null }>).detail;
}
</script>

<template>
    <div ref="root" class="calendar" @change="onChange">…（照 calendar 的合約標記）</div>
</template>
```

要傳選項給 behavior 時，第二個參數傳一個函式：`useBehavior(root, (el) => kanban(el, { arrange }))`。

不在 Vue 裡（或想一次掛上整頁）的話，用 `attach(root)`：它會找出 `root` 底下所有需要 behavior 的元件並掛上，
回傳一個卸除全部的函式。

```ts
import { attach } from '@karyl-chan/ui/behaviors';
const detach = attach(document.querySelector('#settings')!);
```

behavior 的型別（例如 `KanbanValue`、`KanbanMove`）也從 `@karyl-chan/ui/behaviors` 匯出。

### behavior 與 Vue 的資料

有些 behavior 會自己搬動或新增 DOM 節點，這和 Vue 用 `v-for` 渲染同一批節點會互相衝突。規則是：

- **有提供交給框架處理的選項就用它**，資料由 Vue 管、畫面由 Vue 重畫：
  - `kanban(root, { arrange })`：behavior 不搬節點，改呼叫 `arrange(next)`，`next` 是每一欄的 `{ value, items }`
    （欄位與項目的 `data-value`）。你更新資料、等 Vue 畫完（回傳 `nextTick()`），behavior 才把焦點還回去並發出 `change`。
  - `sortable(root, { move })`：behavior 改呼叫 `move(from, to)`，由你調整陣列順序。
- **沒有這種選項的**（例如 `tags`、多選 `combobox` 的 chip），讓 behavior 管那一塊 DOM：Vue 不要用 `v-for`
  渲染它會改寫的部分，改由 behavior 回傳物件上的 `value` 讀寫，並監聽根元素的 `input` / `change` 事件。

看板的完整範例（已在 playground 實測，鍵盤搬移後 Vue 資料與畫面一致）：`playground/KanbanDemo.vue`。

```vue
<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { useBehavior } from '@karyl-chan/ui';
import { kanban, type KanbanValue } from '@karyl-chan/ui/behaviors';

const columns = ref([
    { key: 'todo', title: '待辦', tasks: [{ id: 'brief', title: '寫簡報' }] },
    { key: 'done', title: '完成', tasks: [] as { id: string; title: string }[] }
]);

async function arrange(next: KanbanValue) {
    const byId = new Map(columns.value.flatMap((c) => c.tasks).map((t) => [t.id, t]));
    columns.value = next.map(({ value, items }) => ({
        ...columns.value.find((c) => c.key === value)!,
        tasks: items.map((id) => byId.get(id)!)
    }));
    await nextTick();
}

const board = ref<HTMLElement | null>(null);
useBehavior(board, (root) => kanban(root, { arrange }));
</script>
```

## 樣式與主題

**用 token，不要寫死顏色。**`ui.css` 註冊了 Master UI 全部的 token，深淺色會自動切換：

```css
.my-panel {
    padding: var(--spacing-md);
    background: var(--color-surface-raised);
    color: var(--color-text-body);
    border: 1px solid var(--color-line-divider);
}
.my-hint { color: var(--color-text-muted); font-size: var(--font-size-secondary); }
```

常用的有：`--color-surface-*`（base、raised、inset、floating…）、`--color-text-*`（strong、body、muted、disabled）、
`--color-line-*`、`--color-brand`、`--color-info` / `success` / `warning` / `danger`、`--spacing-3xs`…`--spacing-5xl`、
`--font-size-*`、`--font-family-sans` / `mono`。

**單色介面。**Master UI 的主要按鈕、開關、勾選、進度條都是墨色，色相只用來表示狀態。品牌色 `--color-brand` 一個畫面只留給
一個重點（`btn-brand`、`banner-brand`）；不要拿它當一般的強調色。

**圓角。**自己畫的面板用 Master UI 的半徑與轉角形狀，才會和元件一致；裡面還有圓角時，外層是內層半徑加上內距：

```css
.my-panel {
    border-radius: calc(var(--radius-surface) * var(--corner-scale));
    corner-shape: var(--corner-shape);
}
```

半徑有 `--radius-chip`、`--radius-control-sm`、`--radius-control`、`--radius-control-lg`、`--radius-surface`。

**覆寫元件樣式。**Master UI 的規則都在 `@layer components.ui` 裡。你寫的規則只要不在 layer 裡（Vue 的
`<style scoped>` 就是），或寫在 `@layer components` 裡，都會蓋過它，不需要 `:deep` 或加長選擇器。
要調元件，優先用它合約裡列出的 CSS 變數（例如 `--dialog-radius`、`--table-sticky-top`），不要直接改它畫的
背景或邊框。

**深淺色。**用 `useColorScheme()` 切換；它把選擇寫在 `<html data-theme>` 並存進 localStorage。

## 沒有 Master CSS 時要注意的事

- **沒有 Master CSS 的 utility class。**Master UI 文件裡的 `p(0)`、`grow(1)`、`flex`、`gap:8` 這類寫法是 Master CSS
  的語法，在這裡不會生效。版面用 `Stack` / `Cluster`、Master UI 的 layout class（`page`、`shell`、`auto-grid`、
  `bento`、`masonry`、`breakout`、`sticky-stack`、`form`），或自己的 CSS 搭配 token。
- 唯一補上的 utility 是 `sr-only`（只給螢幕閱讀器讀的文字），因為 Master UI 的範例會用到它。
- **沒有 mixin。**合約裡列的 mixin（例如 `@apply --control-tone`）要靠 Master CSS 編譯器，使用端無法使用。
  需要同樣效果時，改用元件本身的 class 或 CSS 變數。
- 合約檢查工具 `master-ui check` 在 `@master/ui` 套件裡。要在自己的專案跑，可以把 `@master/ui` 加為 devDependency
  （版本與本套件相同），它同樣不需要 Master CSS。

## 開發本套件

- `pnpm --filter @karyl-chan/ui build`：產生 `dist/ui.css` 與 `dist/base.css`（需要 Node 24）。建置時會檢查每個
  Master UI 合約裡的 class 都有對應規則，少一個就失敗。
- `pnpm --filter @karyl-chan/ui dev`：playground（<http://localhost:5190>）與全元件 gallery（`/gallery.html`）。
  gallery 的主控台可以執行 `galleryReport()`，列出看起來沒有套到樣式的元件與 script 錯誤。
- 本套件沒有自己的主題檔，不要在這裡覆寫 Master UI 的 token；設計決策與遷移說明在 `docs/UI_ROLLOUT_PLAN.md`。
