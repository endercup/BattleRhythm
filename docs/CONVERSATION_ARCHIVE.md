# BattleRhythm 完整開發對話歸檔（Conversation Archive）

本文件完整記錄專案自最初構想（`v0.0.0.0`）起，歷經原型設計、數值驗證、視聽體驗整改、`.osz` 匯入整合、osu! 4K Mania 難度／判定全面對齊與延遲／下落速度校準子視窗的完整需求演進、設計決策與問題排查歷程。

---

## 第一階段（`v0.0.0.0` → `v0.1.0.0`）：核心概念建立與可遊玩原型實作

### 使用者初始目標
開發一款結合 **傳統 4K Mania 音樂遊戲** 與 **Tetris 垃圾攻防概念** 的 1v1 競技音樂遊戲，核心理念為：「玩家不只是在演奏音樂，也在透過演奏改變對手接下來必須演奏的內容。」
關鍵設計訴求包含：
- Junk 必須真正插入共用四軌並具音樂性與獨立視覺／判定，以結束時分數決勝負。
- 攻擊連段以「獨立節奏點」計算（同時多押 = 1 單位），且必須避免「故意打 Great/Miss 來結算連段」的反直覺陷阱。
- 垃圾條需具延遲結算窗口與攻防抵銷優先順序（先抵銷自身 Queue，剩餘才送出）。
- 嚴格執行合併後譜面的物理限制（同軌最小間距、Hold 衝突、最大 NPS、Jack 上限、左右手負荷與預告時間）。
- 主動找出設計矛盾、建立無頭模擬器與平衡參數表，並產出可實際執行遊玩的原型。

### 環境檢查與技術選型
- 檢查開發環境：確認工作區為空，未安裝 Node/npm/Cargo/Godot，但具備 **Deno 2.9.7（TypeScript 6.0.3）** 與原生瀏覽器引擎。
- 決定採用 **零外部依賴 Deno + HTML5 Canvas 2D + Web Audio API**，並撰寫程序化立體聲 PCM 合成器產生三首原創電子樂曲與同步 4K 譜面（`Neon Pulse` 128 BPM、`Cyber Overdrive` 152 BPM、`Clockwork Tempest` 174 BPM）。

### 主動發掘的設計矛盾與系統解方
1. **防故意斷連（`attackCharge` 自動進位）**：將 `chartCombo`、`combatStreak`、`attackCharge`（小數）、`attackBank`（整數上限 20）分離，滿 `1.0` 自動進位為整數 AP；`Great/Good` 保留已存 AP 與進度，`Miss` 亦不扣減已存整數 AP。
2. **防循環膨脹（阻尼回饋證明）**：導入曲目密度標準化 `densityNorm`、連段倍率上限 `1.75x`（`45+`）與純 Junk `0.72x` 係數，使最壞循環增益 $G_{\text{loop}} \le 0.352 < 1.0$。
3. **計分模型悖論（C1 `leak_penalty` vs A / B）**：
   - 無頭模擬證明：模型 B（`junk_bonus`）下，Master 對戰 Ace 時 Ace 靠接 Junk 刷分導致分數膨脹至 `100.01%`，Master 勝率由 `94.4%` 暴跌至 `72.2%`。
   - 模型 A（`pure_pressure`）下，忽略 Junk 難以直接懲罰。
   - 採 **C1（`leak_penalty`）** 維持原譜 0–100% 純粹性，完美清除 Junk 無懲罰並反擊充能，漏接／失誤則扣減最終對戰總分。
4. **1:1 抵銷先手劣勢僵局**：初期模擬顯示單純 1:1 抵銷導致高達 `92.7%` 攻擊互相蒸發。引入 Tier 先手獎勵（Assault `+2`、Overdrive `+3`）後，促進進攻博弈且鏡像勝率維持 `50.0%`。
5. **Validator 與審計視窗偏差修正**：初期 216 場模擬發現 2 筆 `Merged difficulty 18.8 > 18.5` 違規，追蹤確認為即時驗證與賽後審計滑動視窗中心點偏移 `250ms` 所致；對齊後達成 **216 場 0 違規**。

### 首版成果（`v0.1.0.0`）
- 通過 10 項單元／整合測試、`deno task sim` 216 場模擬 0 違規，並於瀏覽器端到端驗證 Watch AI、`F2` Debug 沙盒注入 Overdrive 與 Junk 下落、及修正頂欄工具列遮擋問題。

---

## 第二階段（`v0.1.1.0`）：同曲譜面一致性疑問與音符配色修正

### 使用者回饋
> 「譜面是每次遊玩都隨機生成嗎？」
> 「我玩同一首歌的時候 每次藍色音符的地方都不一樣 而且也沒有白色音符 請檢查」

### 問題排查與修正
1. **譜面差異原因**：三首原曲譜面本身 100% 固定，但大廳預設開啟與對手的 **50/50 抽曲（Song Roulette）** 且抽完即進入遊戲畫面，導致有 50% 機率其實進入對手選的另一首歌。
   - 修正：於倒數畫面中央明確顯示本場曲名、BPM 與抽曲來源（`ROULETTE (YOUR PICK / BOT'S PICK)` 或 `LOCKED`），並新增單元測試驗證同曲不同隨機種子下原譜面完全一致。
2. **無白色音符原因**：內側兩軌原本使用淺天藍 `#e0f2fe` 配藍色邊框，與外側藍軌視覺過度接近。
   - 修正：改為經典 4K Mania **白（D/K）－藍（F/J）－藍－白** 高對比配色（含 Hold 長條區分）。

---

## 第三階段（`v0.1.2.0`）：三語系、可回退打擊特效與獨立打擊音

### 使用者整改要求
> 1. 加入語言選項 至少要有英文/繁中/簡中
> 2. 優化一下打擊特效 但要讓我看過之後有辦法決定要不要回退
> 3. 加入打擊音 並提供開關選項

### 實作與驗證
1. 建立 `src/web/i18n.ts` 完整翻譯 `en` / `zh-TW` / `zh-CN`（於大廳右上角及暫停選單即時切換），並新增字典鍵值一致性測試。
2. 建立 `src/web/hit_effects.ts` 封裝新版特效（四軌獨立爆閃光環、不遮擋音符的側／下微粒火花、Hold 光暈、彈跳字體與 `早 EARLY / 晚 LATE` 即時誤差條），並在 `BattleRenderer` 完整保留 `classic`（舊版極簡）路徑，大廳、工具列與 `F2` 沙盒皆可一鍵切換對比。
3. 擴充 `JudgementEngine.recentPopups` 解決和弦覆蓋問題，於 `AudioSynth` 實作 `hit_pure` / `hit_perfect` / `hit_great` / `hit_good` / `hit_junk` / `hit_hold_ok` / `hit_hold_break`，並與背景音樂靜音拆分為獨立開關。
4. 測試通過至 13 項並完成瀏覽器三語切換與特效／打擊音熱切換實測。

---

## 第四階段（`v0.1.3.0`）：osu! 4K Mania `.osz` 匯入與直接遊玩

### 使用者需求
> 「接下來你先去查osu!，osu的4k mania會有.osz包 裡頭有音樂，還有分析好的.osu資訊檔案 我最終要的是，我可以匯入.osz檔案 並直接遊玩」

### 實作與解決的技術問題
1. **格式研究與零依賴解壓**：確認 `.osz` 為標準 ZIP 封裝、`.osu` v14 `Mode: 3` 且 `CircleSize: 4` 為 4K Mania、欄位公式為 $\lfloor x \times 4 / 512 \rfloor$、長條為 `type & 128` 搭配 `endTime`。實作 `zip_reader.ts` 並解決 Deno Web Streams 先 `await writer.write()` 再讀 readable 導致的背壓死鎖問題（改用 `Blob.stream().pipeThrough(...)`）。
2. **多段 BPM 與大譜面效能**：升級 `ChartAnalyzer` 依 `[TimingPoints]` 紅／綠線生成多段 BPM 與 Kiai 網格，並將內部掃描改為滑動視窗與二分搜尋；調整 `GeneratorValidator` 對高密度社區譜面的合理上限。
3. **瀏覽器匯入體驗與 Bug 修復**：透過 IndexedDB（`osz_store.ts`）記憶匯入曲包、`decodeAudioData` 解碼 MP3/OGG/WAV 原曲並渲染暗化背景；於真實 `sample_4k.osz` 瀏覽器測試中揪出並修正「同包多難度共用 `BeatmapID` 導致卡片 ID 衝突」與「長曲名頂欄重疊進度條」兩項缺陷。

---

## 第五階段（`v0.1.4.0`）：全面對齊 osu! 4K 難度系統、單卡分組選曲與歸檔

### 使用者要求與設計草圖
> 改動：選曲難度
> 難度系統全面對齊osu 4k mania系統（包含難度、難度顏色等）
> 選曲時 改成「一首歌只佔一格，難度分成小子按鈕放在那一格裡面」
> 右下角是不同難度的選擇 左上側曲名和曲師依舊 然後左下原本顯示BPM時長和顆數的那個地方改成「當下選擇的難度的資訊」
> 選中之後 那一首歌的外框會變為「那一個難度的顏色」
> 另外 在開發日誌裡面標注這是第幾版 格式vX.X.X 從0.0.0開始算（我們開發的第一個版本是0.1.0）並且把這個對話從頭到尾都要重新記錄並歸檔

### 實作成果
1. 建立 [osu_difficulty.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/osu_difficulty.ts)：實作基於欄位／整體應力衰減的 4K 星數計算、官方 6 階門檻（`Easy / Normal / Hard / Insane / Expert / Expert+`）與 osu!lazer Gamma 2.2 官方漸層色譜。
2. 整合 `SongGroup` 分組：將三首內建曲目各擴充為 3 個難度，並將同包 `.osz` 多難度摺疊為單一曲目卡片，左上顯示曲名與曲師、左下即時顯示選中難度的星數／BPM／顆數／時長、右下呈現對應顏色的難度圓點子按鈕，選中外框套用該難度官方色彩。
3. 建立版本化開發日誌 [DEVLOG.md](file:///Users/hkg/Documents/BattleRhythm/DEVLOG.md) 與本對話歸檔文件。

---

## 第六階段（`v0.1.5.0`）：osu!mania 動態判定全面對齊與延遲校準子視窗

### 使用者詢問與需求
> 「告訴我現在的所有跟判定有關的數值和標準」
> 「將音符（單點/長條）判定全面對齊osu mania（動態計算）
> 另外 增加一個類似彈出式視窗（不是理論上的彈出 就是在畫面上顯示小框子頁面）
> 這個頁面會用來調整延遲 包括輸入延遲 打擊音延遲（若有開啟 若關閉則暗化不給調整） 要放上單條定拍供試打 試打的時候要提供即時延遲數字
> 調整級距的方式是+-1ms/+-10ms的左右兩側按鈕 中間顯示目前數值」

### 實作成果
1. **osu!mania 動態 OD 判定（[osu_judgement.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/osu_judgement.ts)）**：從 `.osu` 的 `OverallDifficulty`（內建譜面依星數自動映射 `OD 5.0–9.5`）動態計算 `MAX / 300 / 200 / 100 / 50 / MISS` 視窗，並實作 `1.5×` 長條（LN）壓頭放尾雙重判定（含過早放開／超時未放自動斷裂與計分連動），以及官方準確率權重與 `50` 維持 Combo 規則。
2. **畫面內延遲校準子視窗（[calibration_modal.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/calibration_modal.ts)）**：於大廳與暫停選單皆可開啟，內含 Web Audio Lookahead 排程的 **120 BPM 單條定拍試打軌道**、即時敲擊誤差數字與平均值套用、`±1ms / ±10ms` 對稱步進調整器（Input Delay `-300..+300ms`、Hitsound Delay `0..+200ms`），並在打擊音關閉時將打擊音延遲區塊暗化鎖定。
3. **驗證**：通過 `deno task check`、`deno task test`（23 passed / 0 failed）、`deno task sim`（216 場 0 違規）與瀏覽器端到端實測。

---

## 第七階段（`v0.1.5.1`）：判定顯示名稱調整為文字階層

### 使用者要求
> 「小改動 把MAX30020010050改回PurePerfect/Perfect/Great/Good/Bad/Miss 但只要改名稱 不要改判定」

### 實作成果
- 保留 osu!mania 動態 OD 時間窗、1.5× 長條尾判、Combo 與計分權重不變，僅將顯示標籤改回 `PURE PERFECT / PERFECT / GREAT / GOOD / BAD / MISS`（更新 [renderer.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/renderer.ts)、[calibration_modal.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/calibration_modal.ts)、[debug_panel.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/debug_panel.ts)、[i18n.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/i18n.ts) 與版本號 `v0.1.5.1`）。
- 通過 `deno task check`、`deno task test`（23 passed / 0 failed）與 `deno task build`（`285.15KB`）。

---

## 第八階段（`v0.1.6.0`）：下落速度調整子視窗

### 使用者要求
> 「把原本是下落速度的地方 也放一個跟延遲一樣的調整頁面」

### 實作成果
- 建立 [scroll_modal.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/scroll_modal.ts)，將大廳滑桿改為與延遲校準相同的入口按鈕，於大廳及暫停選單皆可開啟 `#scroll-modal`。
- 視窗具備左側 **可即時試打的 4K 預覽軌道**（支援 `120 / 150 / 180 BPM`、Hold 與 Junk 預覽、Upscroll 即時翻轉）、右側 **`±10ms / ±50ms` 對稱調整按鈕**、`900 / 650 / 480 / 360ms` 預設與約當 osu!mania 速度換算。
- 通過 `deno task check`、`deno task test`（23 passed / 0 failed）、`deno task build`（`306.74KB`）與瀏覽器端到端實測。

---

## 第九階段（`v0.1.6.1`）：修復下落速度預覽長條（Hold Note）按下即消失問題與四碼版本規範重整

### 使用者回饋與版本規範更新
> 「小問題要修 在下落速度設定的預覽中 如果遇到長按音符並長按的話 不會持續而是會直接消失 修他」
> 「修改一下DEVLOG 紀錄方式為x.x.x.x 第一位代表公開正式大版本 第二位代表內部測試大版本 第三位代表功能增加等實際開發進度 第四位代表小修改小修正 例如現在就應該是v0.1.6.1 可遊玩的內部原型版本定義為 v0.1.0.0 之後對外發表正式大版本時會省略第二位 但依舊在開發團隊內部顯示」

### 實作與驗證
- 更新 [scroll_modal.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/scroll_modal.ts)：加入 `activeHoldsByLane` 長條持續狀態，壓住 Hold 時將音符頭釘選於判定線並隨時間縮短條身與顯示發光 Sustain 光暈；放開時依尾端時機觸發完成或斷尾反饋與對應音效，超時未放（`> 190ms`）則呈現琥珀警告並自動斷尾。
- 全面重整 [DEVLOG.md](file:///Users/hkg/Documents/BattleRhythm/DEVLOG.md)、本歸檔與 [index.html](file:///Users/hkg/Documents/BattleRhythm/public/index.html) 為四碼內部版本格式 **`vA.B.C.D`**（`v0.0.0.0` → `v0.1.0.0` → `v0.1.6.1`，並註明對外發表正式大版本時對外省略第 2 位但內部保留完整四碼）。
- 通過 `deno task check`、`deno task test`（23 passed / 0 failed）與 `deno task build`（`309.99KB`）。


---

## 第十階段（`v0.1.6.1` 延伸）：上線路線圖規劃、曲庫策略定案、全文件同步與 Git 初始化

### 使用者詢問與產品決策（2026-12-05）
> 「規劃接下來本專案到實際遊戲上線的路線圖」
> 「我想先問一下 那osu是怎麼解決曲庫問題的」
> 「總之 優先web發布 之後再編寫桌面端electron之類的；曲庫來源 我想先等我把所有東西都弄好之後（指已經可以當成正式版發布 但缺曲庫） 在正式版發布前再來處理 在那之前就全面使用osz去模擬官方曲庫；我是個人開發 沒有實際期限 我不打算商業化（目前來說）」
> 「全面更新ROADMAP和README 然後把Git弄好 同步所有文件 就這樣」

### 討論與定案重點
1. **osu! 曲庫策略借鏡與版權紅線**：分析 osu!「前期 UGC＋DMCA 避風港、後期 Featured Artist 付費授權」的歷史演進，確立 BattleRhythm 的合規邊界——伺服器絕不託管未授權 `.osz`，私人房採本機匯入＋譜面 `SHA-256` 雜湊比對。
2. **個人非商業上線路線圖定案**：
   - **Web 優先上線（`v1.0.0`）**，穩定後於 **階段 7（`v1.1.0+`）** 封裝桌面端（Electron / Tauri）。
   - 導入 **`CatalogProvider` + `catalog.json` 抽象層**：階段 1–4 使用本地／私有 `.osz` 模擬官方曲庫並完成所有連線、天梯與 Replay 反作弊系統；**階段 5（正式發布前）**再以 CC-BY／獨立與 BMS 曲師非商業授權曲目一鍵替換。
3. **全文件同步與 Git 初始化**：
   - 建立 `.gitignore`（排除 `.DS_Store`、`*.zip`、`*.osz`、`catalog_dev/` 與本機資料庫等）。
   - 全面重寫 [ROADMAP.md](file:///Users/hkg/Documents/BattleRhythm/ROADMAP.md) 與 [README.md](file:///Users/hkg/Documents/BattleRhythm/README.md)，並同步 [ARCHITECTURE.md](file:///Users/hkg/Documents/BattleRhythm/ARCHITECTURE.md)、[GAME_DESIGN.md](file:///Users/hkg/Documents/BattleRhythm/GAME_DESIGN.md)、[BALANCE.md](file:///Users/hkg/Documents/BattleRhythm/BALANCE.md)（更新為動態 OD 實測 216 場模擬數據）、[DESIGN_DECISIONS.md](file:///Users/hkg/Documents/BattleRhythm/DESIGN_DECISIONS.md) 與 [DEVLOG.md](file:///Users/hkg/Documents/BattleRhythm/DEVLOG.md)。
   - 初始化 Git 倉庫（`main` 分支）並建立 `v0.1.6.1` 基線提交與標籤。
