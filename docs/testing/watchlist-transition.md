# 「願望清單與狀態轉移機制」功能：軟體測試紀錄

分支：`feat/watchlist-transition`

## 1. 目前狀態

### 1.1 CI 結果

GitHub Actions，commit `b81803c`：[執行紀錄](https://github.com/chenboyu1/filmlog-tdd/actions/runs/47319046182)，兩個 job 皆通過。

| 項目 | 結果 |
|---|---|
| Lint、型別檢查、Build | 通過 |
| 單元＋整合測試（Vitest） | **418 / 418 通過**（24 個測試檔），其中本功能新增 57 個 |
| E2E 測試（Puppeteer） | **16 / 16 通過**，其中本功能新增 2 個 |
| 覆蓋率 Statements | 97.88%（973 / 994），下限 95% |
| 覆蓋率 Branches | 94.35%（669 / 709），下限 90% |
| 覆蓋率 Functions | 98.83%（338 / 342），下限 95% |
| 覆蓋率 Lines | 98.99%（790 / 798），下限 95% |

覆蓋率是整個專案的數字，不是只計算本功能。

### 1.2 待看清單畫面的紅燈與綠燈

| 階段 | commit | 單元＋整合 | E2E |
|---|---|---|---|
| Red | `b1b699a` | 9 失敗、409 通過 | 2 失敗、14 通過 |
| Green | `b81803c` | 418 通過 | 16 通過 |

## 2. 功能範圍

| 檔案 | 內容 |
|---|---|
| `src/services/watchlist.ts` | 讀取、新增、移除待看清單；`markAsWatched` |
| `src/hooks/useLibrary.ts` | 同時管理已看與待看清單，數量由清單推算 |
| `src/components/Header.tsx` | To Watch 數量標記 |
| `src/components/ToWatchSection.tsx` | 待看清單畫面、「Mark as watched」與「Remove」按鈕 |
| `src/components/PlanFilmDialog.tsx` | 搜尋電影並加入待看清單 |
| `src/hooks/useMovies.ts` | 新增 `receiveMovie`，接收從待看清單移入的電影 |

待看清單存在 `localStorage` 的 `filmlog:watchlist`，已看清單沿用 `filmlog:movies`。

## 3. 狀態轉移

一部電影有三種狀態：不在清單、待看、已看。

| 目前狀態 | 操作 | 結果 | 測試 |
|---|---|---|---|
| 不在清單 | 加入待看 | 待看 | WL-5 |
| 待看 | 再次加入 | 拒絕（`duplicate`） | WL-7 |
| 已看 | 加入待看 | 拒絕（`already_watched`） | WL-8 |
| 待看 | 移除 | 不在清單 | WL-10 |
| 不在清單 | 移除 | 視為成功，資料不變 | WL-11 |
| 待看 | 標記已看 | 已看 | TR-1、LIB-4 |
| 不在待看 | 標記已看 | 失敗（`missing`），不寫入 | TR-10、LIB-10 |
| 同時在兩份清單（過期資料） | 標記已看 | 只清掉待看項目，保留原紀錄 | TR-13、LIB-11 |
| 待看 | 標記已看，但存檔失敗 | 維持待看 | TR-15、TR-16、LIB-9 |

## 4. 測試案例

### 4.1 服務層（`src/services/watchlist.test.ts`）

| 類別 | 編號 | 驗證重點 |
|---|---|---|
| 讀取 | WL-1～4 | 空清單、損毀資料、儲存空間被封鎖、不影響已看清單 |
| 新增 | WL-5～9 | id 與日期、重複、已看過、存檔失敗 |
| 移除 | WL-10～12 | 只移除指定項目、已不存在、存檔失敗 |
| 轉移 | TR-1～9 | 搬移、id、欄位保留與預設值、總數不變、讀取最新資料 |
| 不重複 | TR-10～14 | 找不到、重複點擊、同時呼叫、過期項目、逐一搬移 |
| 失敗處理 | TR-15～17 | 兩邊存檔失敗、還原、儲存空間被封鎖 |

### 4.2 Hook（`src/hooks/useLibrary.test.ts`）

| 編號 | 驗證重點 |
|---|---|
| LIB-1～3 | 載入狀態、載入失敗、只載入一次 |
| LIB-4～8 | 跨清單搬移、保留 OMDb 資料、數量同步、不重複 |
| LIB-9～11 | 失敗、找不到、早已看過 |
| LIB-12～14 | 連點只執行一次、失敗後可重試、同時搬移不同電影 |

### 4.3 頁首（`src/components/Header.watchlist.test.tsx`）

HDR-1～5：兩個數量各自正確、不互換、顯示 0、跟著更新、保留觀看時數。

### 4.4 畫面整合測試（`src/components/Watchlist.integration.test.tsx`）

| 編號 | 驗證重點 |
|---|---|
| WLI-1～2 | 空清單、顯示已存的電影與數量 |
| WLI-3～4 | 搜尋加入、兩份清單中的電影不可重選 |
| WLI-5～6 | 標記已看後兩邊同步、重新開啟後仍在 |
| WLI-7 | 存檔失敗時顯示訊息，資料不動 |
| WLI-8 | 移除不會變成已看 |
| WLI-9 | 用「Add film」記錄待看電影時，從待看清單移除 |

### 4.5 E2E（`e2e/watchlist.e2e.ts`）

| 編號 | 驗證重點 |
|---|---|
| E2E-11 | 加入待看、標記已看，重新整理後仍在 |
| E2E-12 | 390px 手機：不橫向溢出、頁首標記不換行、文字對比 ≥ 4.5:1 |

## 5. 植入錯誤檢查

在暫時副本中植入錯誤，確認測試會失敗（只執行服務與 Hook 的測試，使用暫代的測試執行器，不是 Vitest）。

| 植入的錯誤 | 抓到的測試 |
|---|---|
| 拿掉存檔失敗時的還原 | TR-16 |
| 拿掉連點防護 | LIB-12 |
| 拿掉重複檢查 | TR-13 |

## 6. 已知限制

- 「Add film」後若待看清單存檔失敗，該片會同時留在兩份清單；之後按「Mark as watched」可清掉。
- 現有畫面的「Add to watchlist」按鈕與「Your watchlist is empty」指的是已看清單，容易和 To Watch 混淆。
- 待看清單不受搜尋、篩選與排序影響。
- 版面只由 E2E 自動量測，尚未人工目視檢查。

## 7. 開發方式說明

- 先寫測試，再寫實作。儲存、`useLibrary` 與頁首的三個實作 commit 是完成後才拆分的，時間戳記不代表逐步開發的順序；待看清單畫面則是先推送失敗測試、由 CI 確認紅燈後才寫實作。
- 測試與實作由 AI（Claude）協助撰寫。

## 8. 如何執行

```bash
npm install
npm test
npm run lint
npm run build
npm run test:e2e
```
