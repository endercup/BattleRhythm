# BattleRhythm 開發日誌（Development Log）

### 版本號規範（`vA.B.C.D`）

本專案內部開發採用四碼版本格式 **`vA.B.C.D`**：

- **第 1 位（`A`）**：公開正式大版本（目前為 `0`）
- **第 2 位（`B`）**：內部測試大版本（目前為 `1`；未來對外發表正式大版本時將對外省略第 2 位，以 `vA.C.D` 呈現，但開發團隊內部仍保留完整四碼 `vA.B.C.D`）
- **第 3 位（`C`）**：功能增加等實際開發進度
- **第 4 位（`D`）**：小修改與小修正

自 `v0.0.0.0` 起算，第一個可實際執行、可遊玩的內部原型版本定義為 **`v0.1.0.0`**。

---

## `v0.1.8.1` — 2026-12-21（目前版本）
**主題：修正對戰中暫停修改自訂按鍵時軌道按鍵字母未即時重繪問題與靜態資源快取版本化**

### 主要變更
1. **對戰畫面即時重繪（含暫停中修改自訂按鍵）**（[main.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/main.ts)）
   - 抽出共用 `renderMatchSnapshot()` 與 `renderPausedMatchFrameIfActive()`：在對戰暫停選單開啟「自訂按鍵」修改 4K 軌道鍵或攻擊鍵（以及調整下落速度、Upscroll、打擊特效、語系、視覺參數或視窗縮放）時，立即重繪暫停中的對戰畫布，使判定槽 4 軌按鍵字母、倒數提示與 `[ATTACK]` 攻防鍵提示零延遲同步更新。
   - 開戰初始化 `launchEngineWithConfig()` 於畫布尺寸就緒後同步渲染首幀，確保轉場揭露即顯示最新自訂按鍵字母。
2. **GitHub Pages 靜態資源版本參數防舊快取**（[index.html](file:///Users/hkg/Documents/BattleRhythm/public/index.html)）
   - 為 `style.css?v=0.1.8.1` 與 `app.js?v=0.1.8.1` 加上版本查詢參數，避免 GitHub Pages `max-age=600` 瀏覽器快取導致跨版本更新仍載入舊版 `app.js`。
3. **補齊判定槽按鍵渲染單元測試**（[keybinds_test.ts](file:///Users/hkg/Documents/BattleRhythm/tests/keybinds_test.ts)）
   - 新增 `drawAtomicReceptors` 畫布渲染測試與三語倒數提示插值測試，鎖定自訂按鍵字母與多字元字級縮放行為不迴歸。

### 驗證結果
- `deno task check`：0 錯誤
- `deno task test`：**42 passed / 0 failed**
- `deno task build`：`public/app.js` 同步重建完成

---

## `v0.1.8.0` — 2026-12-21
**主題：主音量設定控制與多聲道細部音量混音彈窗（Web Audio 獨立匯流排、各聲道試聽、混音預設與持久化）**

### 主要變更
1. **多聲道 Web Audio 混音匯流排與感知音量曲線**（[audio_mixer.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/audio_mixer.ts)、[audio_clock.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/audio_clock.ts)、[audio_synth.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/audio_synth.ts)）
   - 建立獨立 `AudioMixerBus`（`music`、`hitsound`、`combat`、`metronome` → `masterGain` → `destination`），將背景音樂、打擊音、攻防戰鬥音效與 120 BPM 校準節拍器全面納入即時混音路由，並於 `AudioContext` 運作中以平滑斜坡（`setTargetAtTime`）消除拖曳雜音。
   - 採用 `p^1.5` 感知音量曲線（0% 靜音、100% 滿額輸出），並於 [audio_synth.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/audio_synth.ts) 新增各聲道即時試聽音源（含主音量確認音、背景音樂和弦試聽、純淨打擊音、攻防「咔—啦！」撞擊音與木魚重拍音）。
2. **設定頁主音量直接調整與原生 `<dialog>` 細部音量混音彈窗**（[volume_modal.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/volume_modal.ts)、[index.html](file:///Users/hkg/Documents/BattleRhythm/public/index.html)、[style.css](file:///Users/hkg/Documents/BattleRhythm/public/style.css)、[main.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/main.ts)）
   - 解鎖「設定 → 音訊與延遲」的音量設定：設定頁可直接拖曳**主音量滑桿（0%–100%）**並一鍵靜音，下方提供「設定細部音量」按鈕與即時四聲道摘要，並同步於模擬對戰大廳與對戰暫停選單新增快捷入口。
   - 細部音量彈窗採原生頂層 `<dialog closedby="any">`（含 Safari 點擊外部關閉降級與跨瀏覽器自訂滑桿進度條），提供主音量與 4 個獨立聲道（背景音樂、打擊音效、攻防戰鬥音效、校準節拍器）的滑桿、個別靜音（打擊音靜音與全站 `Play Hitsounds` 單一真相來源雙向同步）、即時「試聽」按鈕、4 組混音預設（均衡／打譜專注／激戰衝擊／純享音樂）、恢復預設與 `localStorage` 自動持久化。
3. **三語系完整同步與版本更新**（[i18n.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/i18n.ts)、[index.html](file:///Users/hkg/Documents/BattleRhythm/public/index.html)）
   - 補齊 `EN / 繁中 / 简中` 全套音量與混音器翻譯，並推進第三位功能版本號至 **`v0.1.8.0`**。

### 驗證結果
- `deno task check`：0 錯誤
- `deno task test`：**40 passed / 0 failed**（含新增 [audio_mixer_test.ts](file:///Users/hkg/Documents/BattleRhythm/tests/audio_mixer_test.ts) 與 `i18n_test.ts`）
- `deno task build`：`public/app.js` 同步重建完成

---

## `v0.1.7.1` — 2026-12-21
**主題：自訂按鍵彈窗（4K 軌道＋攻擊鍵逐鍵錄製、五鍵互換與全介面即時同步）**

### 主要變更
1. **自訂按鍵核心與 `localStorage` 持久化**（[keybinds.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/keybinds.ts)、[main.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/main.ts)）
   - 支援完整自訂 4K 軌道鍵（預設 `D / F / J / K`）與攻擊／抵銷爆發鍵（預設 `Space`），以實體鍵碼 `KeyboardEvent.code` 運作，開啟中文輸入法時亦可精準綁定與操作。
   - 內建 5 鍵衝突自動互換（含軌道間與軌道／攻擊鍵互換）、系統保留鍵防護，以及 `DFJK` / `ASKL` / `ZX./` 快速預設與恢復預設功能。
2. **原生 `<dialog>` 自訂按鍵彈窗與逐鍵錄製**（[keybinds_modal.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/keybinds_modal.ts)、[index.html](file:///Users/hkg/Documents/BattleRhythm/public/index.html)、[style.css](file:///Users/hkg/Documents/BattleRhythm/public/style.css)）
   - 彈窗上方並列顯示 4 個軌道按鍵、正下方配置寬幅攻擊／抵銷鍵列，每顆按鍵皆附獨立「錄製」按鈕（點擊鍵帽亦可開始／取消錄製）。
   - 錄製中按 `Esc` 僅取消當前按鍵錄製而不關閉彈窗；待機狀態直接敲擊任一已綁定按鍵可即時亮燈測試手感。
3. **全站入口與實戰畫面即時同步**（[input_manager.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/input_manager.ts)、[atomic_painters.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/atomic_painters.ts)、[renderer.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/renderer.ts)、[scroll_modal.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/scroll_modal.ts)、[calibration_modal.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/calibration_modal.ts)、[i18n.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/i18n.ts)）
   - 解鎖「設定 → 遊戲與操控」的自訂按鍵入口，並同步新增於模擬對戰大廳與對戰暫停選單，完整支援 `EN / 繁中 / 简中` 三語。
   - 即時同步至對戰軌道判定槽按鍵標示、V3 中央攻防提示與開戰倒數提示、下落速度 4K 預覽軌道、120 BPM 延遲校準與標題頁鍵位摘要。

### 驗證結果
- `deno task check`：0 錯誤
- `deno task test`：**35 passed / 0 failed**（含新增 [keybinds_test.ts](file:///Users/hkg/Documents/BattleRhythm/tests/keybinds_test.ts) 與 `i18n_test.ts`）
- `deno task build`：`public/app.js` 同步重建完成

---

## `v0.1.7.0` — 2026-12-21
**主題：Chrono-Prism 定稿視覺系統（F1 × N1 × V3 × L3）、俄羅斯方塊式攻防打擊感與雙段零閃屏混合過渡動畫**

### 主要變更
1. **Chrono-Prism 定稿設計系統與 8 頁樹狀介面**（[DESIGN.md](file:///Users/hkg/Documents/BattleRhythm/DESIGN.md)、[visual_theme.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/visual_theme.ts)、[atomic_painters.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/atomic_painters.ts)）
   - 確立 `F1` 斜切裝甲框、`N1` 稜鏡切面 4K 音符／雙軌雷射長條／六角 Junk、`V3` 電競中央對撞塔、`L3` 動態斜刃樹狀主選單，以及 **左 1P 藍 (`#0ea5e9/#38bdf8`) × 右 2P 紅 (`#f43f5e/#ff3355`)** 雙陣營環境漸層與 `YOU` 歸屬切換。
   - 於 `[1.3.3]` 設定新增可即時微調之紅藍漸層強度、打擊震動強度、V3/V0 舞台佈局、N1/經典音符外觀與裝甲切角預設。
2. **俄羅斯方塊式三段打擊感與隨機偏上／偏下攻擊彈道**（[combat_impact.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/combat_impact.ts)、[audio_synth.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/audio_synth.ts)）
   - 完整三段攻防反饋：發射後坐力（`0ms`）→ 多條貝茲弧線彈道飛行（`210ms`）→ 立體聲雙音節「咔—啦！」撞擊音效＋方向性棋盤擊退＋高頻舞台微震＋碎晶爆散。
   - 升級 `computeBoltTrajectory` 以 `ef.id` 確定性隨機分布各波彈道於中線 `midY` 偏上與偏下區域（暫停與重播維持 bit-exact 一致），發射閃光與撞牆爆點精準對齊落點。
3. **兩段式零閃屏混合過渡動畫與彈窗過渡**（[page_transitions.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/page_transitions.ts)、[index.html](file:///Users/hkg/Documents/BattleRhythm/public/index.html)、[style.css](file:///Users/hkg/Documents/BattleRhythm/public/style.css)）
   - **主頁與全樹狀導航（`2.4×` `T1` 刀鋒光刃掃場，約 `840ms`）**：畫面一全程實心不動，斜切 Volt 光刃掃入中央 100% 滿版遮蓋後完成切頁並更新陣營漸層，飛離時只露出畫面二（零閃回、保留 `.l3-blade` 傾斜角）。
   - **開戰限定（`4.0×` `T4` 雙陣營藍紅裝甲快門，約 `1610ms`）**：進入對戰時由 1P 藍 × 2P 紅裝甲合門於中央重疊鎖定並閃出 Volt 雷射縫線，再雙開揭露滿版 V3 對戰舞台，中點鎖定架構預留為未來聯機配對緩衝掛鉤。
   - 同步補上設定 6 分頁切換與 3 組 F1 彈窗（暫停／下落速度／延遲校準）平滑進退場動畫與 `prefers-reduced-motion` 支援。

### 驗證結果
- `deno task build`、`deno task check`、`deno task test`：**29 passed / 0 failed**
- `impeccable detect --json public/index.html public/style.css`：**`[]`**（0 警告）
- 真實 Headless Chrome 實機驗證：`2.4× T1` 刀鋒、`4.0× T4` 雙陣營快門、彈窗與 V3 實戰對戰 Canvas 全部逐幀零閃回、0 Console 錯誤。

---

## `v0.1.6.1` — 2026-12-04
**主題：修正下落速度預覽軌道長按音符（Hold Note）按住後立刻消失的問題**

### 主要變更
- **長條按壓持續渲染與放開／超時判定**（[scroll_modal.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/scroll_modal.ts)）
  - 新增 `activeHoldsByLane` 追蹤預覽軌道中進行中的 Hold Note：按下起頭後音符頭固定於判定線、條身隨時間縮短並顯示發光 Sustain 光暈，不再於按下瞬間消失。
  - 放開按鍵（或滑鼠／觸控放開）時依尾端誤差觸發完成閃光＋`hit_hold_ok` 音效或提早斷裂紅閃＋`hit_hold_break` 音效；過時未放超過 `190ms` 亦會呈現琥珀超時提示並自動結束。
- **版本標章與日誌格式更新**：改採四碼內部版本格式 `vA.B.C.D`，大廳版本標章更新為 `v0.1.6.1`（[index.html](file:///Users/hkg/Documents/BattleRhythm/public/index.html)）。

### 驗證結果
- `deno task check`：0 錯誤
- `deno task test`：**23 passed / 0 failed**
- `deno task build`：`public/app.js` 打包完成（`309.99KB`）

### 2026-12-05 補充：路線圖定案、全文件同步與 Git 版控初始化
- **確立個人開發上線路線圖**（[ROADMAP.md](file:///Users/hkg/Documents/BattleRhythm/ROADMAP.md)）：定調「個人開發、無期限、非商業化、Web 優先正式版（`v1.0.0`）→ 桌面端（`v1.1.0+`）」，並採用「`CatalogProvider`（`catalog.json`）以 `.osz` 模擬官方曲庫、於公開發布前階段 5 一鍵替換為合法正式曲庫」的架構策略。
- **全文件基線同步**：全面更新 [README.md](file:///Users/hkg/Documents/BattleRhythm/README.md)、[ARCHITECTURE.md](file:///Users/hkg/Documents/BattleRhythm/ARCHITECTURE.md)、[GAME_DESIGN.md](file:///Users/hkg/Documents/BattleRhythm/GAME_DESIGN.md)、[BALANCE.md](file:///Users/hkg/Documents/BattleRhythm/BALANCE.md)（補上動態 OD 下的最新 216 場模擬結果）、[DESIGN_DECISIONS.md](file:///Users/hkg/Documents/BattleRhythm/DESIGN_DECISIONS.md) 與 [CONVERSATION_ARCHIVE.md](file:///Users/hkg/Documents/BattleRhythm/docs/CONVERSATION_ARCHIVE.md)。
- **初始化 Git 倉庫與 `.gitignore`**：建立 `main` 分支、排除 `.DS_Store`／`.zip` 備份／本地 `.osz` 測試包，建立 `v0.1.6.1` 基線提交與標籤（未更動應用程式碼與版本號）。

---

## `v0.1.6.0` — 2026-12-04
**主題：新增畫面內「下落速度調整視窗（含即時 4K 預覽軌道）」**

### 主要變更
1. **獨立下落速度調整小框子頁面**（[scroll_modal.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/scroll_modal.ts)、[index.html](file:///Users/hkg/Documents/BattleRhythm/public/index.html)、[style.css](file:///Users/hkg/Documents/BattleRhythm/public/style.css)）
   - 將大廳原本的滑桿替換為與「延遲校準」並排的入口按鈕（顯示目前 `ms` 與約當 `osu!mania` 速度），並同步於對戰暫停選單新增「調整下落速度」入口。
   - 視窗左側內建 **即時互動 4K Mania 預覽軌道**（含雙押、Hold 長條、Junk 音符，可切換 `120 / 150 / 180 BPM` 與暫停／繼續，並可直接按 `D / F / J / K` 試打觸發爆閃與打擊音）。
   - 右側提供 **`-50ms / -10ms / 數值 / +10ms / +50ms`** 對稱步進按鈕（範圍 `250..1200ms`）、`900 / 650 / 480 / 360ms` 常用預設按鈕、等效 osu! 速度與體感分級標籤（`Slow / Standard / Fast / Hyper`），以及雙向同步的 `Upscroll` 切換。
2. **三語系與狀態同步**（[i18n.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/i18n.ts)、[main.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/main.ts)）
   - 補齊 `EN` / `繁中` / `简中` 完整翻譯，並在對戰暫停調整後即時套用至進行中的畫面。

### 驗證結果
- `deno task check`：0 錯誤
- `deno task test`：**23 passed / 0 failed**
- `deno task build`：`public/app.js` 打包完成（`306.74KB`）

---

## `v0.1.5.1` — 2026-12-04
**主題：判定顯示名稱調整為 Pure Perfect / Perfect / Great / Good / Bad / Miss**

### 主要變更
- **僅調整顯示名稱，不更動任何動態 OD 判定邏輯**：將遊戲內與延遲校準視窗中的判定文字由 `MAX / 300 / 200 / 100 / 50 / MISS` 改回 `PURE PERFECT / PERFECT / GREAT / GOOD / BAD / MISS`（[renderer.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/renderer.ts)、[calibration_modal.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/calibration_modal.ts)）。
- 同步更新 `F2` 除錯沙盒時間窗標題（[debug_panel.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/debug_panel.ts)）與三語系戰果統計標籤 `PP / P / Gr / Gd / B / M`（[i18n.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/i18n.ts)）。

### 驗證結果
- `deno task check`：0 錯誤
- `deno task test`：**23 passed / 0 failed**
- `deno task build`：`public/app.js` 打包完成（`285.15KB`）

---

## `v0.1.5.0` — 2026-12-04
**主題：全面對齊 osu!mania 動態 OD 判定系統（單點／長條 1.5x 尾判）＋ 畫面內延遲校準試打視窗**

### 主要變更
1. **osu!mania 動態 OD 判定系統（單點 Tap ＋ 長條 LN 1.5x 尾判）**（[osu_judgement.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/osu_judgement.ts)、[judgement_engine.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/judgement_engine.ts)、[score_engine.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/score_engine.ts)）
   - 解析 `.osu` `[Difficulty]` 的 `OverallDifficulty`（未填時預設 `5`），並為內建譜面依星數自動推導 `OD 5.0–9.5`。
   - 依官方公式動態計算 6 階半寬時間窗：`MAX`（`22.4 - 0.6×OD` / `24.9 - 1.1×OD`）、`300`（`64 - 3×OD`）、`200`（`97 - 3×OD`）、`100`（`127 - 3×OD`）、`50`（`151 - 3×OD`）與提早空按 Miss 界線（`188 - 3×OD`）。
   - 長條（LN）升級為 **壓頭 ＋ 放尾雙重獨立計分（尾端採用 `1.5×` 寬容窗口）**：包含放尾過早中斷、超時未放（超過 `1.5×` `50` 視窗）自動 `HOLD MISS`、以及起頭 Miss 連動尾端失敗。
   - 同步對齊 Combo 保留規則（`MAX / 300 / 200 / 100 / 50` 皆維持原譜 Combo，僅 `MISS` 斷連）、官方準確率權重（`1 / 1 / 2/3 / 1/3 / 1/6 / 0`）、HUD 判定名稱與分層彩色即時誤差條（[hit_effects.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/hit_effects.ts)、[renderer.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/renderer.ts)）。
2. **畫面內小框子頁面：延遲校準與單條定拍試打視窗**（[calibration_modal.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/calibration_modal.ts)、[audio_synth.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/audio_synth.ts)、[index.html](file:///Users/hkg/Documents/BattleRhythm/public/index.html)）
   - 可由大廳或暫停選單開啟畫面內覆蓋視窗 `#calibration-modal`。
   - **雙延遲 `±1ms / ±10ms` 對稱步進按鈕**：提供**輸入延遲（Input Delay，`-300..+300ms`）**與**打擊音延遲（Hitsound Delay，`0..+200ms`）**調整；當打擊音開關關閉時，打擊音延遲區塊會自動暗化並停用所有按鈕與切換為鎖定徽章。
   - **單條 120 BPM 定拍試打軌道**：使用 Web Audio Lookahead 排程播放精準木魚節拍音與視覺下落單軌音符，按 `D / F / J / K / Space` 或點擊軌道即可即時顯示當次敲擊誤差（`±X.X ms`＋判定等級＋早／晚）、最近 16 次滾動平均、誤差散點條與一鍵「套用平均值」。

### 驗證結果
- `deno task check`：0 錯誤
- `deno task test`：**23 passed / 0 failed**（新增 [osu_judgement_test.ts](file:///Users/hkg/Documents/BattleRhythm/tests/osu_judgement_test.ts)）
- `deno task sim`：216 場模擬 **0 審計違規**
- `deno task build`：`public/app.js` 打包完成（`285.14KB`）

---

## `v0.1.4.0` — 2026-12-03
**主題：全面對齊 osu! 4K Mania 難度系統、單卡分組選曲與開發日誌／對話歸檔**

### 主要變更
1. **osu! 4K Mania 星數（Star Rating）與官方色譜系統**（[osu_difficulty.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/osu_difficulty.ts)）
   - 實作基於雙軌應力衰減（Individual Column Strain `0.125` + Overall Strain `0.30`、400ms 區間峰值排序衰減 `0.9`）的 4K 星數計算器 `calculateManiaStarRating`。
   - 對齊官方 6 階難度分級 `classifyOsuDifficulty`：
     - `Easy` (`< 2.00★`) / `Normal` (`2.00–2.69★`) / `Hard` (`2.70–3.99★`) / `Insane` (`4.00–5.29★`) / `Expert` (`5.30–6.49★`) / `Expert+` (`>= 6.50★`)。
   - 採用 osu!lazer / osu-web Gamma 2.2 RGB 線性插值官方色譜 `getStarRatingColor`（`#4290FB` → `#4FC0FF` → `#4FFFD5` → `#7CFF4F` → `#F6F05C` → `#FF8068` → `#FF4E6F` → `#C645B8` → `#6563DE` → `#18158E` → `#000000`）。
2. **一首歌只佔一格 × 難度圓點子按鈕**（[src/songs/index.ts](file:///Users/hkg/Documents/BattleRhythm/src/songs/index.ts)、[src/web/main.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/main.ts)、[public/style.css](file:///Users/hkg/Documents/BattleRhythm/public/style.css)）
   - 內建三首曲目各自擴充為 3 種難度（保留原旗艦譜面不變，額外衍生 Light 與 Heavy 譜面，共用同一合成音訊快取），並透過 `getSongGroups()` 將內建曲目與匯入的 `.osz` 多難度包整併為「**一首歌一張卡片**」。
   - 卡片布局依設計草圖調整：
     - **左上**：曲名、曲師／譜師與 `OSU! 4K` 標籤。
     - **左下**：僅顯示**該首曲目當下選中難度**的星數徽章、難度名稱、BPM、音符數與時長。
     - **右下**：依星數升序排列的 osu! 官方顏色圓點子按鈕，懸停顯示難度名稱與星數。
     - **選中外框**：選中曲目卡片後，外框與微光動態切換為「**當下選擇難度的 osu! 官方顏色**」。
3. **版本標示與文件歸檔**
   - 大廳標題列顯示版本徽章，建立 [DEVLOG.md](file:///Users/hkg/Documents/BattleRhythm/DEVLOG.md) 與完整對話歸檔 [CONVERSATION_ARCHIVE.md](file:///Users/hkg/Documents/BattleRhythm/docs/CONVERSATION_ARCHIVE.md)。

### 驗證結果
- `deno task check`：0 錯誤
- `deno task test`：**20 passed / 0 failed**（新增 [osu_difficulty_test.ts](file:///Users/hkg/Documents/BattleRhythm/tests/osu_difficulty_test.ts)）
- `deno task build`：`public/app.js` 打包完成（`252.55KB`）

---

## `v0.1.3.0` — 2026-12-03
**主題：osu! 4K Mania `.osz` 譜面包匯入與直接遊玩**

### 主要變更
1. **零依賴 ZIP（`.osz`）讀寫器**（[zip_reader.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/zip_reader.ts)）：解析 Central Directory，支援 Store 與原生 `DecompressionStream('deflate-raw')`（採 `Blob.stream().pipeThrough(...)` 避免 Deno/瀏覽器背壓死鎖），支援惰性讀取與大小寫無關路徑比對。
2. **osu! v14 4K Mania 解析器與 `.osz` 匯入器**（[osu_parser.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/osu_parser.ts)、[osz_importer.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/osz_importer.ts)）：僅保留 `Mode: 3` 且 `CircleSize: 4` 的 4K 譜面，套用官方軌道公式 `floor(x * 4 / 512)` 與 `type & 128` 長條解析、多段 BPM／拍號／Kiai 時間線、背景圖與音訊去重。
3. **引擎與 UI 整合**：升級 [chart_analyzer.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/chart_analyzer.ts)（多段 BPM 網格與滑動視窗）、[difficulty_analyzer.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/difficulty_analyzer.ts)（二分搜尋窗）、[osz_store.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/osz_store.ts)（IndexedDB 本地保存）與 Web Audio `decodeAudioData` 原曲播放；修正同包多難度 ID 碰撞與長曲名頂欄寬度重疊。

### 驗證結果
- `deno task test`：**17 passed / 0 failed**（新增 [osu_osz_test.ts](file:///Users/hkg/Documents/BattleRhythm/tests/osu_osz_test.ts)）；瀏覽器實測上傳 `sample_4k.osz`、WAV 解碼開打與重新整理持久化皆通過且 0 console 錯誤。

---

## `v0.1.2.0` — 2026-12-03
**主題：三語系切換（EN / 繁中 / 简中）、可回退新版打擊特效、獨立打擊音開關**

### 主要變更
1. **三語系完整本地化**（[i18n.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/i18n.ts)）：支援 `EN`、`繁中`、`简中` 即時切換與 `localStorage` 記憶，覆蓋大廳、Canvas HUD、暫停選單、`F2` 沙盒與戰果頁。
2. **模組化可回退打擊特效**（[hit_effects.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/hit_effects.ts)、[renderer.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/renderer.ts)）：提供 `enhanced`（判定點擴散光環、兩側／下方微粒火花、Hold 持續光暈、判定彈跳縮放、`早 EARLY / 晚 LATE` 即時誤差條）與 `classic`（原版極簡）雙模式熱切換。
3. **獨立打擊音系統**（[audio_synth.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/audio_synth.ts)、[judgement_engine.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/judgement_engine.ts)）：補上每軌獨立 `recentPopups` 並合成 `hit_pure` / `hit_perfect` / `hit_great` / `hit_good` / `hit_junk` / `hit_hold_ok` / `hit_hold_break`，搭配按鍵當下零幀延遲觸發與獨立開關。

### 驗證結果
- `deno task test`：**13 passed / 0 failed**（新增 [i18n_test.ts](file:///Users/hkg/Documents/BattleRhythm/tests/i18n_test.ts)）；瀏覽器驗證三語系切換、特效熱切換與 Junk 觸發正常。

---

## `v0.1.1.0` — 2026-12-03
**主題：選曲抽籤提示清晰化與 4K 白／藍經典高對比音符修正**

### 主要變更
- 針對「同首歌位置不同與缺乏白色音符」回饋：在倒數畫面中央顯示抽曲結果（`ROULETTE (YOUR PICK / BOT'S PICK)` 或 `LOCKED`），並將原譜面音符改為經典 4K Mania **白（D/K）－藍（F/J）－藍－白** 高對比配色。
- 新增原譜面跨隨機種子不變性單元測試（[core_rhythm_test.ts](file:///Users/hkg/Documents/BattleRhythm/tests/core_rhythm_test.ts)）。

### 驗證結果
- `deno task test`：**11 passed / 0 failed**。

---

## `v0.1.0.0` — 2026-12-03（首個可遊玩內部原型版本）
**主題：BattleRhythm 4K Mania × Junk Battle 核心玩法原型與平衡模擬驗證**

### 主要變更
1. **核心玩法架構**：建立零外部依賴的 Deno TypeScript 專案，實作硬體 Audio Clock 同步（[audio_clock.ts](file:///Users/hkg/Documents/BattleRhythm/src/web/audio_clock.ts)）、5ms 節奏點分組判定（[judgement_engine.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/judgement_engine.ts)）、連續自動結算 AP 資源與 FIFO 抵銷對列（[combat_engine.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/combat_engine.ts)）、10 項合併譜面物理限制（[generator_validator.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/generator_validator.ts)）、音樂性 Junk 生成器（[junk_generator.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/junk_generator.ts)）與確定性 Replay（[replay.ts](file:///Users/hkg/Documents/BattleRhythm/src/core/replay.ts)）。
2. **三首原創程序化立體聲合成曲目**：`Neon Pulse`（128 BPM）、`Cyber Overdrive`（152 BPM）、`Clockwork Tempest`（174 BPM）。
3. **無頭平衡模擬與關鍵修正**（[run_sim.ts](file:///Users/hkg/Documents/BattleRhythm/src/sim/run_sim.ts)）：
   - 跨 3 首曲目執行 216 場模擬，驗證 **C1（`leak_penalty`）** 優於 A／B 模型（防止 B 模型提供對手刷分超過 100%）。
   - 修正 `GeneratorValidator` 與 `auditMergedChart` 滑動視窗中心點不一致問題，達成 **216 場 0 違規**。
   - 加入 Tier 先手爆發加成（Assault `+2`、Overdrive `+3`）破解 1:1 抵銷僵局，`Ace vs Ace` 勝率達 **50.0%**。
4. **完整文件建立**：[README.md](file:///Users/hkg/Documents/BattleRhythm/README.md)、[GAME_DESIGN.md](file:///Users/hkg/Documents/BattleRhythm/GAME_DESIGN.md)、[ARCHITECTURE.md](file:///Users/hkg/Documents/BattleRhythm/ARCHITECTURE.md)、[DESIGN_DECISIONS.md](file:///Users/hkg/Documents/BattleRhythm/DESIGN_DECISIONS.md)、[BALANCE.md](file:///Users/hkg/Documents/BattleRhythm/BALANCE.md)、[ROADMAP.md](file:///Users/hkg/Documents/BattleRhythm/ROADMAP.md)。

### 驗證結果
- `deno task test`：**10 passed / 0 failed**；`deno task sim`：216 場模擬 **0 審計違規**；瀏覽器實測大廳、Watch AI、Junk 注入與 HUD 排版通過。

---

## `v0.0.0.0` — 2026-12-03
**主題：專案初始化與環境探測**

- 檢查工作區 `/Users/hkg/Documents/BattleRhythm`（初始為空目錄）與本機可用執行環境（確認 Deno `2.9.7` / TypeScript `6.0.3`、無 Node/npm），確立零依賴 Deno + Canvas 2D + Web Audio 技術路線與初代遊戲設計規格。
