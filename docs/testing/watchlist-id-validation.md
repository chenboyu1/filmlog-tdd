# 待看清單 IMDb ID 驗證：EP／BVA → 紅燈 → 綠燈

## 1. 需求

`addToWatchlist(輸入)` 目前不檢查內容，任何字串都會存入。需求：

- 接受的格式與「Add film」相同：`tt` 加 7 或 8 位數字，或 IMDb 影片網址；忽略前後空白與大小寫。
- 一律以小寫的 `tt…` ID 儲存。
- 其他輸入回傳 `{ ok: false, reason: 'invalid' }`，不寫入。
- 重複與已看過的判斷使用整理後的 ID。

## 2. 等價劃分（EP）

| 編號 | 類別 | 代表值 | 預期結果 |
|---|---|---|---|
| EP-WID-1 | 有效：單純 ID | `tt0468569` | 儲存 `tt0468569` |
| EP-WID-2 | 有效：IMDb 網址 | `https://www.imdb.com/title/tt0468569/` | 儲存 `tt0468569` |
| EP-WID-3 | 有效：大寫 | `TT0468569` | 儲存 `tt0468569` |
| EP-WID-4 | 有效：前後空白 | `  tt0468569  ` | 儲存 `tt0468569` |
| EP-WID-5 | 無效：空字串 | `""` | `invalid` |
| EP-WID-6 | 無效：只有空白 | `"   "` | `invalid` |
| EP-WID-7 | 無效：前綴錯誤 | `nm0000138` | `invalid` |
| EP-WID-8 | 無效：含非數字 | `tt04685a9` | `invalid` |
| EP-WID-9 | 無效：其他網站 | `https://www.themoviedb.org/movie/155` | `invalid` |
| EP-WID-10 | 整理後與待看清單重複 | `TT0468569` | `duplicate` |
| EP-WID-11 | 整理後已在已看清單 | `tt0468569` 的網址 | `already_watched` |

## 3. 邊界值分析（BVA）

有效的數字位數為 7～8。

| 編號 | 位數 | 測試值 | 預期結果 |
|---|---|---|---|
| BVA-WID-1 | 6（下限 − 1） | `tt123456` | `invalid` |
| BVA-WID-2 | 7（下限） | `tt1234567` | 儲存 |
| BVA-WID-3 | 8（上限） | `tt12345678` | 儲存 |
| BVA-WID-4 | 9（上限 + 1） | `tt123456789` | `invalid` |
