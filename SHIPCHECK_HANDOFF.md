# ShipCheck — 推廣交接清單（給星雲 Muse）

- **正式名稱**：`ShipCheck`
- **線上正式網址**：https://shipcheck-5mr3.onrender.com
- **GitHub Repo**：https://github.com/rexopsp-commits/shipcheck
- **一句話定位**：幫獨立開發者與 AI（Vibe-Code）建站者在上線前 3 秒做完 8 大項體檢，並直接生成可貼回 Cursor / Antigravity 的 **AI Fix Prompt**。

## 核心功能（目前 100% 免費試水溫）
1. **HTTP 狀態與 TTFB 速度檢查** + HTTPS 驗證
2. **安全標頭檢查**：HSTS、`X-Content-Type-Options`、Clickjacking 防護、`Referrer-Policy`
3. **SEO 與社群預覽卡片**：`<title>`、`meta description`、`viewport`、`og:title`、`og:image`、`canonical`
4. **無障礙與 HTML 衛生**：`<img>` 缺 `alt`、`<html lang>`、`target="_blank"` 缺 `rel="noopener"`
5. **混合內容與 404 壞鏈實測**：自動抽取頁面資源與連結實測是否回傳 404/5xx
6. **HTML 肥大度檢查**（>250 KB 警告）
7. **0–100 分數與等級（A+ ～ F）**
8. **一鍵複製 AI Fix Prompt**：把所有抓出來的問題轉成乾淨指令，直接貼給 AI 工程師修完。

## 隱私與安全賣點
- 免登入、免裝套件、不存使用者網址或掃描紀錄
- 內建 SSRF 防護（阻擋內網與本機位址掃描）

## 已知限制（推廣文案請如實說明）
- 目前託管於 **Render 免費方案**，閒置休眠後首次開啟會有約 30–50 秒冷啟動等待時間；若流量起來可隨時升級常駐方案。
