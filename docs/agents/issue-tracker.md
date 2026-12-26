# 票與工作流程：ADP

票與工作都在 ADP 的「Karyl Chan」專案。不開 GitHub issue,也不用 `.scratch/` 之類的本機草稿目錄。

- **開票**:發現的 bug、想法、調整，用 ADP 開成 Backlog 票(`workItem.create`)。
- **讀票**:用 ADP 讀票(`workItem.get`),不用 `gh issue`。
- **開發**:Agent 由 ADP 派工，在 ADP 建的 worktree 分支上開發與測試。
- **合併**:由 ADP 處理(之後可能經 GitHub PR 交付，由 ADP 開 PR)。Agent 不自己開 PR、不自己合併。
- **依賴**:票之間的依賴用 ADP 的 blocked by(`workItem.setBlockedBy`)。
- **等人處理**:掛 ADP 的 `需人處理`(hold)label。沒有 `needs-triage` 之類的 label 分流。

## 不變的部分

release-please、CI(`.github/workflows`)、conventional commits 照舊；release PR 由 owner 合併並發佈。

## 當 skill 說「發佈到 issue tracker」或「讀相關的票」

在 ADP 的 Karyl Chan 專案開票或讀票。
