# BattleRhythm 開發與上線路線圖（Development & Launch Roadmap）

## 專案定位與發布策略

- **目前內部基線版本**：**`v0.1.8.1`**（採用四碼內部版本格式 `vA.B.C.D`；未來對外發表正式大版本時對外省略第 2 位，例如內部 `v1.0.0.0` 對外呈現為 **`v1.0.0`**）。
- **開發模式**：**個人開發、無固定期限、目前不打算商業化**——不引入商城／金流／過度複雜的多區微服務，每個階段皆為「獨立可玩、可驗證」的完整里程碑。
- **發行順序**：**Web 優先正式上線（`v1.0.0`）**，穩定後再推出 **桌面端客戶端（`v1.1.0+`，Electron / Tauri）**。
- **樹狀 UI 頁面架構**：全遊戲採用「標題頁 → 主頁面（多人聯機／單人模式／設定）」嚴格樹狀層級導航，尚未實裝的功能統一灰化鎖定標註「即將推出」並隨各階段逐步解鎖（詳見 [UI_ARCHITECTURE.md](UI_ARCHITECTURE.md)）。
- **曲庫後置與抽象化原則**：
  - 在「系統功能完全達到正式版水準（Feature-Complete RC）」之前，透過統一的 **`CatalogProvider`（`catalog.json`＋`.osz` 驅動）**，於本地／私有測試環境使用 `.osz` 模擬官方曲庫，完整驗證遠端載入、星數池配對、天梯與伺服器端重演反作弊。
  - 在正式公開發布前（**階段 5**），將測試用 `.osz` 一鍵替換為 **100% 合法授權／原創曲庫**並重新產出 `catalog.json`，無須重寫任何遊戲引擎或連線邏輯。
  - 玩家本機匯入的 `.osz` 嚴格限定於客戶端本機使用（單機練習與「僅比對譜面 `SHA-256` 雜湊值」的私人房），**伺服器絕不託管、儲存或轉傳任何第三方未授權音檔**。

---

## 已完成里程碑（`v0.0.0.0` → `v0.1.8.1`）

### `v0.1.0.0` — 核心 4K Mania × Junk Battle 原型與模擬驗證（完成）
- 硬體鎖定 Web Audio 時鐘（`src/web/audio_clock.ts`）＋ `performance.now()` 按鍵事件時間戳校正。
- 4K 判定引擎（`src/core/judgement_engine.ts`）與 `5ms` Beat-Point 和弦分組。
- 音樂性 Junk 生成器（`src/core/junk_generator.ts`）＋ 10 項合併譜面物理限制驗證器（`src/core/generator_validator.ts`，216 場模擬 **0 審計違規**）。
- 連續自動結算 AP 戰鬥經濟（`src/core/combat_engine.ts`）、FIFO 抵銷佇列、Tier 先手加成（Assault `+2` / Overdrive `+3`）、阻尼反彈防護（$G_{\text{loop}} < 1.0$）與 Model C1（`leak_penalty`）計分模型。
- 3 首原創程序化立體聲合成曲（`Neon Pulse`、`Cyber Overdrive`、`Clockwork Tempest`）、確定性 Replay（`src/core/replay.ts`）與 `F2` 除錯平衡沙盒。

### `v0.1.1.0` — 選曲抽籤清晰化與經典 4K 配色（完成）
- 倒數畫面明確顯示抽曲結果（`ROULETTE (YOUR PICK / BOT'S PICK)` 或 `LOCKED`）。
- 原譜面改為經典高對比 4K 白（`D/K`）－藍（`F/J`）－藍－白配色，並補上跨隨機種子原譜不變性單元測試。

### `v0.1.2.0` — 三語系、可回退打擊特效與獨立打擊音（完成）
- 完整 `EN / 繁中 / 简中` 即時語系切換（`src/web/i18n.ts`）。
- 模組化可回退打擊特效 `Enhanced` vs `Classic`（`src/web/hit_effects.ts`），含判定光環、火花、Hold 光暈與即時早／晚誤差條。
- 獨立階層式打擊音（`src/web/audio_synth.ts`）與開關控制。

### `v0.1.3.0` — osu! 4K Mania `.osz` 匯入與多段 BPM 支援（完成）
- 零依賴 ZIP 讀寫器（`src/core/zip_reader.ts`）與 osu! v14 4K Mania 解析器（`src/core/osu_parser.ts`、`src/core/osz_importer.ts`）。
- 支援多段 BPM／拍號／Kiai 時間線（`src/core/chart_analyzer.ts`）、IndexedDB 本地保存（`src/web/osz_store.ts`）、Web Audio `decodeAudioData()` 原曲播放與背景圖暗化渲染。

### `v0.1.4.0` — osu! 4K 星數難度系統與單卡分組選曲（完成）
- 實作雙軌應力衰減 4K 星數計算（`src/core/osu_difficulty.ts`）、官方 6 階分級（`Easy` 至 `Expert+`）與 osu!lazer Gamma-2.2 官方色譜。
- 內建 3 首曲目各自擴充為 3 種難度（共 9 張譜面），整合為「一首歌一張卡片＋右下角彩色難度圓點＋選中難度色外框」。

### `v0.1.5.0` & `v0.1.5.1` — osu!mania 動態 OD 判定與延遲校準視窗（完成）
- 全面對齊 osu!mania 動態 OD 6 階判定系統（`src/core/osu_judgement.ts`）：依 `.osu` `OverallDifficulty`（內建譜面依星數映射 `OD 5.0–9.5`）動態計算時間窗，支援長條（LN）壓頭＋`1.5×` 放尾雙重獨立計分、超時斷尾與起頭 Miss 連動。
- 畫面內延遲校準子視窗（`src/web/calibration_modal.ts`）：120 BPM 單條定拍試打軌道、即時敲擊誤差與平均值套用、`±1ms / ±10ms` 輸入延遲（`-300..+300ms`）與打擊音延遲（`0..+200ms`）對稱步進器。
- 保留動態 OD 判定不變，將顯示名稱統一為 `Pure Perfect / Perfect / Great / Good / Bad / Miss`。

### `v0.1.6.0` & `v0.1.6.1` — 下落速度即時預覽視窗、版本規範與 Git 基線（完成）
- 畫面內下落速度調整子視窗（`src/web/scroll_modal.ts`）：左側即時可試打 4K 預覽軌道（含雙押、Hold 長條持續按壓與放尾判定、Junk 音符、120/150/180 BPM 切換、Upscroll 同步），右側 `±10ms / ±50ms` 步進（`250..1200ms`）與等效 osu! 速度換算。
- 確立四碼內部版本規範 `vA.B.C.D`、完成全文件同步、建立 `.gitignore` 並初始化 Git 倉庫基線（`23/23` 測試通過、216 場模擬 `0` 違規）。

### `v0.1.7.0` — Chrono-Prism 定稿視覺系統、三段攻防打擊感與 2.4×/4.0× 混合過渡（完成）
- 完成 Chrono-Prism `F1 × N1 × V3 × L3` 樹狀 UI 與左右紅藍陣營舞台（`DESIGN.md`、`src/web/visual_theme.ts`、`src/web/atomic_painters.ts`），並提供即時視覺微調控制。
- 實作俄羅斯方塊式三段打擊感（發射後坐力 → 隨機偏上／偏下弧線彈道 → 立體聲「咔—啦！」撞擊音效、棋盤擊退與可調高頻微震，`src/web/combat_impact.ts`）。
- 實作兩段式零閃屏混合過渡動畫（主選單與全導航 `2.4× T1` 刀鋒掃場 ＋ 開戰限定 `4.0× T4` 藍紅裝甲雙開快門預留配對緩衝 ＋ F1 彈窗進退場，`src/web/page_transitions.ts`）。

### `v0.1.7.1` — 自訂 4K 與攻擊按鍵彈窗（逐鍵錄製、五鍵互換與全介面同步）（完成）
- 實作原生 `<dialog>` 自訂按鍵彈窗（`src/web/keybinds.ts`、`src/web/keybinds_modal.ts`），上方並列 4 個軌道鍵、正下方配置攻擊／抵銷鍵（預設 `Space`），皆提供獨立錄製按鈕、5 鍵衝突自動互換、即時敲擊亮燈測試、`DFJK / ASKL / ZX./` 預設與 `localStorage` 持久化。
- 解鎖設定與大廳／暫停選單入口，並同步更新 `InputManager`、判定槽按鍵標示、V3 攻防／倒數 HUD、下落速度 4K 預覽軌道與延遲校準視窗。

### `v0.1.8.0` — 主音量設定與多聲道細部音量混音彈窗（完成）
- 建立多聲道 Web Audio 混音匯流排（`src/web/audio_mixer.ts`）並全面接管 `AudioClock` 與 `ProceduralAudioSynth` 輸出（`主音量` ＋ `背景音樂`、`打擊音效`、`攻防戰鬥音效`、`校準節拍器` 四組獨立聲道），採用 `p^1.5` 感知曲線與即時平滑增益斜坡。
- 於「設定 → 音訊與延遲」提供主音量滑桿與靜音直接控制，並於設定頁、模擬對戰大廳與對戰暫停選單提供原生 `<dialog>` 細部音量混音彈窗（`src/web/volume_modal.ts`），支援各聲道獨立滑桿／靜音／即時試聽、4 組混音預設（均衡／打譜專注／激戰衝擊／純享音樂）與 `localStorage` 持久化。

### `v0.1.8.1` — 修正對戰中自訂按鍵即時重繪與靜態資源快取版本化（完成）
- 修正對戰暫停期間修改自訂按鍵（及下落速度、Upscroll、打擊特效、語系、視窗縮放）時畫布未即時重繪之問題，立即更新軌道判定槽 4 鍵字母與攻防提示。
- 為 `public/index.html` 靜態資源加入版本參數防舊快取，並補齊判定槽按鍵渲染與三語倒數提示單元測試。

---

## 後續上線路線圖（階段 1 → 階段 7）

### 階段 1｜工程底座、單機完整體與曲庫抽象層（`v0.1.7.0` – `v0.1.9.x`）
**目標**：將單機手感與功能補齊至 4K 音遊標準，並建立「用 `.osz` 模擬官方曲庫」的底層載入管線。

1. **自動化工程底座**
   - 建立 GitHub Actions CI：每次 push 自動執行 `deno task check`、`deno task test`、`deno task build`，於 release 分支執行 `deno task sim`。
2. **4K 玩家核心手感客製**
   - **自訂鍵位系統**（重構 `src/web/input_manager.ts` 與 `src/web/renderer.ts`）：自由綁定 4 軌按鍵、攻擊鍵與快速重開鍵，內建 `DFJK` / `ASKL` / `ZX./` 預設組。
   - **獨立音量與曲目預聽**（`src/web/audio_clock.ts`、`src/web/audio_synth.ts`）：主音量／音樂／打擊音／戰鬥音效獨立滑桿；選曲卡片點選時自動播放高潮段預聽（讀取 `.osu` `PreviewTime`）。
   - **視覺可讀性設定**：背景暗化比例滑桿、軌道寬度與判定線高度微調、基礎音符外型切換（Bar / Circle / Arrow）。
3. **單機遊玩閉環**
   - **單人自由練習模式（Solo / Practice）**：純打譜無 Junk 干擾、支援 `0.75×–1.25×` 變速與快速重開。
   - **60 秒互動式新手教學**：實際引導「累積 AP → 按 `Space` 抵銷來襲 → 反擊送出 Junk」。
   - **本機成績與 Replay 管理**：於 IndexedDB 儲存各譜面最高分、準確率、評級（`SS/S/A/B/C/D`）與 `FC/AP` 標章，支援 Replay JSON 匯出／匯入觀看。
4. **官方曲庫抽象層（`CatalogProvider` + `catalog.json`）**
   - 建立統一曲庫清單格式 `catalog.json`（含 `songId`、允許難度、星數分級、`chartHash`、`PreviewTime`、曲包 URL）與按需下載快取層（整合 `src/web/osz_store.ts`）。
   - 明確區分「模擬官方池曲目」與「玩家本機匯入曲目」，開發期直接放入私有 `.osz` 驅動全流程。

**完成標誌（Exit Criteria）**：將測試 `.osz` 放入私有目錄產生 `catalog.json` 後，大廳可按需載入、預聽、自由改鍵練習並持久化本機成績與 Replay；CI 常駐綠燈。

---

### 階段 2｜WebSocket 即時 1v1 私人房（`v0.2.0.0` – `v0.2.3.x`）
**目標**：完成 BattleRhythm 最核心的賣點——**雙人真人即時 1v1 連線對戰**。

1. **Deno WebSocket 遊戲伺服器**（將 `src/server/dev_server.ts` 演進為正式 `src/server/` 服務）
   - 房間建立、6 碼邀請碼與直連 URL、房主管理、雙方 Ready 鎖定、選曲輪盤／房主鎖曲與觀戰位（Spectator）。
2. **低延遲確定性同步協議**
   - **NTP 風格 RTT 時鐘握手**：開局前校正延遲，雙方於對齊時間戳同步啟動 `AudioClock` 倒數。
   - **伺服器權威戰鬥佇列**：客戶端即時回報事件，伺服器權威裁定 `AttackPacket` 先後順序、FIFO 抵銷與 `settleAtMs`，僅廣播精簡封包標頭與確定性 `seed`，雙方本地以 `MatchEngine` 生成 100% 一致的 Junk。
   - **對手迷你棋盤即時串流**：以 `10–15 Hz` 節流同步對手分數、Combo、AP 條、來襲佇列與按鍵光效。
3. **雙軌選曲與連線容錯**
   - 同時支援「模擬官方曲庫（遠端拉取）」與「本機 `.osz` 雜湊配對（比對譜面 `SHA-256`，雙方本機皆持有同一譜面始可開局，伺服器不傳音檔）」。
   - 處理短暫斷線重連寬限、分頁切出保護、中途跳房棄權判負與平手結算。

**完成標誌（Exit Criteria）**：在模擬 `120ms RTT + 30ms jitter` 條件下連續完成多場雙端 1v1 對戰，雙方生成的 Junk 音符 ID／時間／軌道 100% 一致，無音畫漂移或房態死鎖。

---

### 階段 3｜帳號體系、快速／天梯配對與 Replay 反作弊（`v0.2.4.0` – `v0.2.7.x`）
**目標**：從「約朋友開房」升級為完整線上競技架構。

1. **零門檻帳號與輕量資料庫**
   - 訪客免註冊即可暢玩單機與私人房；支援 **Discord / Google OAuth** 一鍵綁定升級為正式帳號，同步個人設定、戰績與積分。
   - 導入輕量低維護資料庫（SQLite / Turso / Deno KV 或 PostgreSQL 擇一）。
2. **快速配對與天梯排位（Ranked 1v1）**
   - 導入 **Glicko-2 / Elo** 積分段位與 **依段位對應星數區間的抽歌池**（避免新手抽到高星圖）。
   - 支援快速對戰（BO1）與天梯正式賽（BO3 選歌／輪盤）。
   - **防冷場排隊機制**：顯示即時在線／排隊人數，等待超過門檻秒數時可選擇先與同段位 Bot 熱身或進公開房。
3. **伺服器端無頭 Replay 反作弊驗證**
   - 對局結束由客戶端上傳精簡 `ReplayData`，伺服器直接呼叫現有 `src/core/replay.ts` 無頭重演：核對最終分數／AP／抵銷結果是否一致，並統計誤差分佈攔截非人類零誤差腳本與竄改封包。
4. **戰績、排行榜與重播分享**
   - 簡易個人戰績頁、全球天梯排行榜，以及點開網址即可直接觀看整場 1v1 重播的 Replay 分享連結。

**完成標誌（Exit Criteria）**：天梯配對 → 開打 → 伺服器無頭重演驗分 → 更新積分與榜單端到端閉環穩定運作，竄改分數測試封包 100% 被攔截。

---

### 階段 4｜產品化 UI、跨瀏覽器 QA 與真人封測（`v0.3.0.0` – `v0.3.5.x`）
**目標**：達成**「功能與體驗 100% 達到正式版水準，僅剩將測試 `.osz` 換成合法正式曲庫」**（Feature-Complete RC）。

1. **產品級 UI/UX 收斂**
   - 依據 [UI_ARCHITECTURE.md](UI_ARCHITECTURE.md) 完成樹狀 UI 架構的視覺與互動打磨（`標題頁 → 主頁面〔多人聯機（自由對戰／天梯對戰／私人房間）／單人模式（一般練習／模擬對戰）／設定〕`）；將 `F2` 除錯沙盒、計分模型 A/B 與進階除錯項收斂至「設定 → 系統與進階／開發者模式」。
   - 強化戰鬥視覺與回饋：Overdrive 來襲預警、抵銷能量對撞演出、戰果頁加入 **Hit Error 誤差直方圖**與分數差時間軸曲線。
2. **跨瀏覽器與效能穩定化**
   - 實測 Chrome、Edge、Firefox、Safari（macOS / Windows）與 60–240Hz 螢幕表現。
   - 處理 Safari `decodeAudioData` 不支援 OGG 的友善提示與相容策略，以及多曲切換後的 `AudioBuffer` 記憶體回收。
3. **真人小圈子封測與戰鬥平衡校準**
   - 維持私有部署（使用模擬 `.osz` 曲庫），邀請 10–30 位朋友／4K 音遊同好實打 1v1，依據**真人視讀壓力與 `Space` 心理博弈**實戰數據微調 `src/config/balance.ts`。

**完成標誌（Exit Criteria）**：4 大主流瀏覽器 0 Console 錯誤、無 P0/P1 阻斷性 Bug、戰鬥節奏經真人封測確認具高度競技樂趣。

---

### 階段 5｜正式曲庫替換（上線前最後拼圖，`v0.4.0.0` – `v0.4.x`）
**目標**：將測試用 `.osz` 完整替換為 **100% 合法可公開發布的正式曲庫**。

1. **非商業專案合法曲庫籌備（首批目標 12–20+ 首）**
   - 來源組合：精選 **CC-BY / CC-BY-NC** 獨立電音、直接聯繫 **BMS / 獨立曲師**取得非商業署名授權、精修現有 3 首原創曲作為招牌紀念曲。
   - 依階段 4 封測數據精準配置各星數段（`1.5★ Easy` 至 `7.5★+ Expert+`），曲長控制在適合 1v1 競技的 `90–130 秒`。
   - 統一轉出 **MP3 / AAC（M4A）** 確保全瀏覽器（含 Safari）原生可播，補齊封面圖與手工精修多階難度譜面。
2. **一鍵切換與合規清倉**
   - 移除所有測試用 `.osz`，換入正式曲包並重新生成正式 `catalog.json`，檢查公開部署中 **0 未授權資產**。
   - 補上曲庫授權鳴謝頁（Credits & Licenses）與精簡隱私／使用說明。

**完成標誌（Exit Criteria）**：官方池 100% 合法無版權風險，全曲庫在 Chrome/Safari/Firefox 播放與評星、配對、重演驗證全數通過。

---

### 階段 6｜Web 正式公開上線（對外 **`v1.0.0`**／內部 `v1.0.0.0`）
**目標**：穩定面向公眾開放遊玩。

- 正式網域＋HTTPS / WSS 部署：靜態前端與音源檔案部署至 CDN／物件儲存（如 Cloudflare Pages / R2），Deno WebSocket 服務部署至低成本雲端節點（如 Fly.io 或 Deno Deploy），搭配基本錯誤日誌與資料庫每日備份。
- 進行短期公開測試（Open Beta）確認真實流量穩定度後，正式切版 **`v1.0.0`**。
- 同步上架 **itch.io（Web 版）** 並於音遊社群發布收集玩家回饋。

---

### 階段 7｜桌面端客戶端封裝（上線後 `v1.1.0+`）
**目標**：於 Web `v1.0.0` 穩定後，為重度 4K 音遊玩家提供更一致且低延遲的本機體驗。

- **框架選型（Electron / Tauri）**：
  - **Electron** 內建統一版本 Chromium，可確保所有平台擁有一致的 Web Audio 管線與 OGG 解碼能力，並能微調音訊緩衝延遲（安裝包較大）；**Tauri** 體積輕巧但依賴系統 WebView。開發時將實測音訊延遲後拍板。
- **桌面端專屬強化**：
  - 直接掃描並索引本機 osu! `Songs/` 資料夾（免逐檔手動匯入 `.osz`）。
  - 完整離線單機遊玩、大容量本機 Replay 庫與更極致的高更新率低延遲體驗。
