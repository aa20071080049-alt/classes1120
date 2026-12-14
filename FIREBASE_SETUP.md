# Firebase 設定

- Firebase 專案：`classes1030-daylight`
- Web App：`classes1030-web`
- Firestore：Standard，`asia-east1`（台灣）
- Authentication：電子郵件／密碼
- Analytics：未啟用

## 資料與存取

登入者的資料儲存在 `users/{uid}/tasks` 和 `users/{uid}/events`。已發布的 [firestore.rules](./firestore.rules) 只允許登入者讀寫自己的任務和行程，並驗證欄位格式；其他路徑預設拒絕。

登入後第一次開啟會在該帳戶建立原型範例任務與行程。團隊成員與邀請目前仍是示範資料；不同帳戶之間不會共用資料。

## 前端設定

[firebase-config.js](./firebase-config.js) 含 Firebase Web App 設定。Web API key 是瀏覽器用的公開識別值，不是管理員金鑰。請勿將 Firebase 服務帳戶金鑰放入前端。

網站使用 Firebase 模組 SDK CDN，請透過 HTTPS 網站或本機 HTTP 開發伺服器開啟；直接用 `file://` 開啟時，瀏覽器可能會封鎖模組載入。

`firebase.json` 與 `.firebaserc` 可供 Firebase CLI 管理規則及專案。Firebase Console 中的規則已發布；重新修改規則時，請同步更新本機 `firestore.rules`。
