import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  collection,
  doc,
  getDocs,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const members = [
  { id: "me", name: "陳怡安", initial: "怡", cls: "m1" },
  { id: "qing", name: "林子晴", initial: "晴", cls: "m2" },
  { id: "han", name: "王柏翰", initial: "翰", cls: "m3" },
  { id: "zhe", name: "李承哲", initial: "哲", cls: "m4" },
];
let weekOffset = 0;
let taskMode = "全部";
let activeView = "home";
let currentUser = null;
let tasks = [];
let events = [];
let stopTaskListener = null;
let stopEventListener = null;
let firebaseApp = null;
let auth = null;
let db = null;

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function weekDate(day) {
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) + weekOffset * 7);
  monday.setDate(monday.getDate() + day);
  return monday;
}

function plusDays(date, amount) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

function demoData() {
  const monday = weekDate(0);
  const dateFor = (offset) => dateKey(plusDays(monday, offset));
  const taskDue = (offset) => dateFor(offset);
  return {
    tasks: [
      { id: 1, title: "完成首頁介面提案", dueDate: taskDue(0), assignee: "me", status: "progress", kind: "team" },
      { id: 2, title: "整理使用者訪談回饋", dueDate: taskDue(0), assignee: "me", status: "todo", kind: "team" },
      { id: 3, title: "確認下週社群貼文排程", dueDate: taskDue(1), assignee: "me", status: "todo", kind: "personal" },
      { id: 4, title: "更新設計系統色彩規範", dueDate: taskDue(4), assignee: "me", status: "done", kind: "team" },
    ],
    events: [
      { id: 1, title: "產品週會", date: dateFor(1), start: 1, end: 2, startTime: "09:30", endTime: "10:30", people: ["me", "qing", "han"], reply: "pending", type: "purple" },
      { id: 2, title: "專注工作時間", date: dateFor(1), start: 4, end: 6, startTime: "13:00", endTime: "15:00", people: ["me"], reply: "accepted", type: "blue" },
      { id: 3, title: "設計提案討論", date: dateFor(2), start: 2, end: 3, startTime: "10:30", endTime: "11:30", people: ["me", "zhe"], reply: "accepted", type: "peach" },
      { id: 4, title: "產品設計同步", date: dateFor(3), start: 3, end: 4, startTime: "11:30", endTime: "12:30", people: ["me", "qing"], reply: "accepted", type: "green" },
      { id: 5, title: "設計回顧", date: dateFor(4), start: 5, end: 6, startTime: "13:30", endTime: "14:30", people: ["me", "han"], reply: "pending", type: "purple" },
    ],
  };
}

function member(id) {
  return members.find((person) => person.id === id) || members[0];
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2800);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function formatDue(dateString) {
  if (!dateString) return "未設定";
  const due = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(due.getTime())) return dateString;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = plusDays(today, 1);
  if (dateKey(due) === dateKey(today)) return "今天";
  if (dateKey(due) === dateKey(tomorrow)) return "明天";
  return `${due.getMonth() + 1} 月 ${due.getDate()} 日`;
}

function openModal(html) {
  $("#modal").innerHTML = html;
  $("#modalBackdrop").classList.add("open");
  $("#modalBackdrop").onclick = (event) => {
    if (event.target.id === "modalBackdrop") closeModal();
  };
  $("#modal").querySelector(".close")?.addEventListener("click", closeModal);
}

function closeModal() {
  $("#modalBackdrop").classList.remove("open");
}

function renderAccount() {
  const button = $("#accountBtn");
  if (!button) return;
  const today = new Date();
  const weekday = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"][today.getDay()];
  $("#dateGreeting").textContent = `${weekday}，${today.getMonth() + 1} 月 ${today.getDate()} 日`;
  if (currentUser) {
    const displayName = currentUser.displayName || currentUser.email?.split("@")[0] || "帳戶";
    button.textContent = [...displayName][0]?.toUpperCase() || "帳";
    button.title = `${displayName}（點選登出）`;
    button.setAttribute("aria-label", `${displayName}，點選登出`);
    members[0].name = displayName;
    members[0].initial = [...displayName][0] || "帳";
    $("#pageGreeting").textContent = `早安，${displayName} 👋`;
  } else {
    button.textContent = "登入";
    button.title = "登入以同步你的任務與行程";
    button.setAttribute("aria-label", "登入以同步你的任務與行程");
    members[0].name = "陳怡安";
    members[0].initial = "怡";
    $("#pageGreeting").textContent = "早安，怡安 👋";
  }
}

function renderTasks() {
  const visible = tasks.filter((task) => taskMode === "全部"
    || (taskMode === "指派給我" ? task.kind === "team" : task.kind === "personal"));
  $("#taskCount").textContent = visible.filter((task) => task.status !== "done").length;
  $("#taskList").innerHTML = visible.slice(0, 5).map((task) => {
    const assignee = member(task.assignee);
    return `<div class="task-row"><button class="check ${task.status === "done" ? "done" : ""}" data-check="${task.id}" aria-label="切換完成狀態">${task.status === "done" ? "✓" : ""}</button><div class="task-copy"><div class="task-title ${task.status === "done" ? "done-text" : ""}">${escapeHtml(task.title)}</div><div class="task-meta"><span class="due">◷ ${escapeHtml(formatDue(task.dueDate))}</span><span class="status ${task.status === "progress" ? "progress" : task.status === "done" ? "done" : ""}">${task.status === "progress" ? "進行中" : task.status === "done" ? "已完成" : "未開始"}</span><span class="assignee"><i class="mini ${assignee.cls}">${escapeHtml(assignee.initial)}</i>${escapeHtml(assignee.name)}</span></div></div></div>`;
  }).join("") || '<div class="empty">目前沒有符合條件的任務</div>';
  const done = tasks.filter((task) => task.status === "done").length;
  $("#progressText").textContent = `${tasks.length} 項任務 · 完成 ${done} 項`;
  $("#progressFill").style.width = `${tasks.length ? Math.round(done / tasks.length * 100) : 0}%`;
}

function renderCalendar() {
  const names = ["一", "二", "三", "四", "五", "六", "日"];
  $("#weekHead").innerHTML = `<div></div>${names.map((name, index) => {
    const day = weekDate(index);
    const today = dateKey(day) === dateKey(new Date());
    return `<div class="day-head ${today ? "today" : ""}">${name}<strong>${day.getDate()}</strong></div>`;
  }).join("")}`;
  const rows = Array.from({ length: 10 }, (_, row) => `<div class="time-label">${String(row + 8).padStart(2, "0")}:00</div>${Array.from({ length: 7 }, () => `<div class="time-slot ${row === 9 ? "last" : ""}"></div>`).join("")}`).join("");
  $("#weekBody").innerHTML = rows;
  const monday = weekDate(0);
  const sunday = weekDate(6);
  $("#weekLabel").textContent = `${monday.getMonth() + 1} 月 ${monday.getDate()} 日 — ${sunday.getMonth() + 1} 月 ${sunday.getDate()} 日`;
  events.forEach((event) => {
    const eventDate = new Date(`${event.date}T00:00:00`);
    const dayIndex = Math.round((eventDate - monday) / 86400000);
    if (dayIndex < 0 || dayIndex > 6) return;
    const element = document.createElement("div");
    element.className = `event ev-${event.type}`;
    element.style.left = `calc(45px + (100% - 45px) / 7 * ${dayIndex} + 3px)`;
    element.style.width = "calc((100% - 45px) / 7 - 7px)";
    element.style.top = `${(event.start - 1) * 48 + 4}px`;
    element.style.height = `${Math.max(28, (event.end - event.start) * 48 - 6)}px`;
    const reply = event.reply === "pending" ? " · 待回覆" : "";
    element.innerHTML = `<b>${escapeHtml(event.title)}</b><span>${escapeHtml(event.startTime)}${reply}</span>`;
    element.title = `${event.title}${reply}`;
    element.addEventListener("click", () => openEventDetail(event.id));
    $("#weekBody").appendChild(element);
  });
  renderAgenda();
}

function renderAgenda() {
  const selectedDate = weekOffset === 0 ? dateKey(new Date()) : dateKey(weekDate(0));
  const selected = new Date(`${selectedDate}T00:00:00`);
  const weekday = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"][selected.getDay()];
  $(".agenda-date").textContent = `${selected.getMonth() + 1} 月 ${selected.getDate()} 日，${weekday}`;
  const todaysEvents = events.filter((event) => event.date === selectedDate).sort((a, b) => a.start - b.start);
  $("#agendaList").innerHTML = todaysEvents.map((event) => `<div class="agenda-item"><div class="agenda-time">${escapeHtml(event.startTime)}</div><div class="agenda-bar ${event.type === "blue" ? "blue" : event.type === "peach" ? "orange" : ""}"></div><div class="agenda-info"><b>${escapeHtml(event.title)}</b><span>${event.people.length} 位參與者 · Studio North</span>${event.reply === "pending" ? '<span class="invite-chip">待回覆邀請</span>' : ""}</div></div>`).join("") || '<div class="empty">今天沒有安排，享受專注時光吧。</div>';
}

function setDemoData() {
  const demo = demoData();
  tasks = demo.tasks;
  events = demo.events;
  renderTasks();
  renderCalendar();
}

async function seedNewAccount(user) {
  const tasksRef = collection(db, "users", user.uid, "tasks");
  const eventsRef = collection(db, "users", user.uid, "events");
  const [taskSnapshot, eventSnapshot] = await Promise.all([getDocs(tasksRef), getDocs(eventsRef)]);
  if (!taskSnapshot.empty || !eventSnapshot.empty) return;
  const demo = demoData();
  const batch = writeBatch(db);
  demo.tasks.forEach((task) => {
    const reference = doc(tasksRef, String(task.id));
    const { id, ...record } = task;
    batch.set(reference, { ...record, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  });
  demo.events.forEach((event) => {
    const reference = doc(eventsRef, String(event.id));
    const { id, ...record } = event;
    batch.set(reference, { ...record, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  });
  await batch.commit();
}

function listenToUserData(user) {
  stopTaskListener?.();
  stopEventListener?.();
  const tasksRef = collection(db, "users", user.uid, "tasks");
  const eventsRef = collection(db, "users", user.uid, "events");
  stopTaskListener = onSnapshot(tasksRef, (snapshot) => {
    if (currentUser?.uid !== user.uid) return;
    tasks = snapshot.docs.map((item) => ({ id: Number(item.id), ...item.data() }));
    renderTasks();
  }, () => showToast("無法讀取任務資料，請檢查 Firestore 規則。"));
  stopEventListener = onSnapshot(eventsRef, (snapshot) => {
    if (currentUser?.uid !== user.uid) return;
    events = snapshot.docs.map((item) => ({ id: Number(item.id), ...item.data() }));
    renderCalendar();
  }, () => showToast("無法讀取行程資料，請檢查 Firestore 規則。"));
}

function openAuthForm(mode = "signin") {
  const isSignup = mode === "signup";
  openModal(`<div class="modal-head"><h3>${isSignup ? "建立 Daylight 帳戶" : "登入 Daylight"}</h3><button class="close" aria-label="關閉">×</button></div><form id="authForm"><div class="form-row ${isSignup ? "" : "hidden"}" id="displayNameRow"><label for="authName">顯示名稱</label><input id="authName" name="displayName" maxlength="40" autocomplete="name" placeholder="你的名稱"></div><div class="form-row"><label for="authEmail">電子郵件</label><input id="authEmail" name="email" type="email" required autocomplete="email" placeholder="you@example.com"></div><div class="form-row"><label for="authPassword">密碼</label><input id="authPassword" name="password" type="password" required minlength="6" autocomplete="${isSignup ? "new-password" : "current-password"}" placeholder="至少 6 個字元"></div><p class="auth-error" id="authError" role="alert"></p><div class="form-footer"><button class="secondary" type="button" id="authModeButton">${isSignup ? "已有帳戶？登入" : "建立帳戶"}</button><button class="primary" type="submit">${isSignup ? "建立帳戶" : "登入並同步"}</button></div></form>${isSignup ? "" : '<button class="link-button" type="button" id="resetPassword">忘記密碼？寄送重設連結</button>'}<p class="auth-note">登入後，你的行程與任務會儲存在自己的 Firebase 帳戶中。</p>`);
  $("#authModeButton").onclick = () => openAuthForm(isSignup ? "signin" : "signup");
  $("#resetPassword")?.addEventListener("click", async () => {
    const email = $("#authEmail").value.trim();
    if (!email) {
      $("#authError").textContent = "請先輸入電子郵件。";
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email);
      $("#authError").textContent = "已寄出密碼重設連結。";
    } catch (error) {
      $("#authError").textContent = authErrorMessage(error);
    }
  });
  $("#authForm").onsubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    const errorNode = $("#authError");
    errorNode.textContent = "";
    try {
      if (isSignup) {
        const credential = await createUserWithEmailAndPassword(auth, email, password);
        const displayName = String(form.get("displayName") || "").trim();
        if (displayName) await updateProfile(credential.user, { displayName });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
      closeModal();
    } catch (error) {
      errorNode.textContent = authErrorMessage(error);
    }
  };
}

function authErrorMessage(error) {
  const messages = {
    "auth/email-already-in-use": "這個電子郵件已註冊，請直接登入。",
    "auth/invalid-credential": "電子郵件或密碼不正確。",
    "auth/invalid-email": "請輸入有效的電子郵件地址。",
    "auth/weak-password": "密碼至少需要 6 個字元。",
    "auth/operation-not-allowed": "Firebase 尚未啟用電子郵件／密碼登入。",
    "auth/too-many-requests": "嘗試次數過多，請稍後再試。",
  };
  return messages[error.code] || "登入失敗，請確認網路連線後再試。";
}

function taskForm() {
  if (!currentUser) return openAuthForm();
  openModal(`<div class="modal-head"><h3>新增任務</h3><button class="close">×</button></div><form id="taskForm"><div class="form-row"><label>任務名稱</label><input name="title" required maxlength="120" placeholder="例如：完成首頁介面提案" autofocus></div><div class="form-cols"><div class="form-row"><label>任務類型</label><select name="kind"><option value="personal">個人任務</option><option value="team">團隊任務（原型）</option></select></div><div class="form-row"><label>負責人</label><select name="assignee">${members.map((person) => `<option value="${person.id}" ${person.id === "me" ? "selected" : ""}>${escapeHtml(person.name)}</option>`).join("")}</select></div></div><div class="form-cols"><div class="form-row"><label>截止日期</label><input name="dueDate" type="date" value="${dateKey(new Date())}" required></div><div class="form-row"><label>進度狀態</label><select name="status"><option value="todo">未開始</option><option value="progress">進行中</option><option value="done">已完成</option></select></div></div><p class="auth-note">任務會同步至你的帳戶。團隊指派目前僅供原型展示。</p><div class="form-footer"><button type="button" class="secondary" id="cancelModal">取消</button><button class="primary" type="submit">建立任務</button></div></form>`);
  $("#cancelModal").onclick = closeModal;
  $("#taskForm").onsubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const taskId = Date.now();
    const task = { id: taskId, title: String(form.get("title")).trim(), dueDate: String(form.get("dueDate")), assignee: String(form.get("assignee")), status: String(form.get("status")), kind: String(form.get("kind")) };
    try {
      const { id, ...record } = task;
      await setDoc(doc(db, "users", currentUser.uid, "tasks", String(taskId)), { ...record, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      closeModal();
      showToast("任務已儲存並同步");
    } catch {
      showToast("任務儲存失敗，請確認 Firebase 設定。");
    }
  };
}

function eventForm() {
  if (!currentUser) return openAuthForm();
  openModal(`<div class="modal-head"><h3>新增行程</h3><button class="close">×</button></div><form id="eventForm"><div class="form-row"><label>行程名稱</label><input name="title" required maxlength="120" placeholder="例如：產品週會"></div><div class="form-cols"><div class="form-row"><label>日期</label><input name="date" type="date" value="${dateKey(new Date())}" required></div><div class="form-row"><label>行程類型</label><select name="type"><option value="purple">團隊會議</option><option value="blue">專注時間</option><option value="peach">討論</option><option value="green">其他</option></select></div></div><div class="form-cols"><div class="form-row"><label>開始時間</label><input name="startTime" type="time" value="10:00" required></div><div class="form-row"><label>結束時間</label><input name="endTime" type="time" value="11:00" required></div></div><div class="form-row"><label>邀請參與者（原型成員）</label><div class="invite-list">${members.filter((person) => person.id !== "me").map((person) => `<label class="invite-person"><input type="checkbox" name="people" value="${person.id}"><i class="mini ${person.cls}">${person.initial}</i><span>${person.name}</span></label>`).join("")}</div></div><p class="auth-note">行程會同步至你的帳戶；團隊邀請目前僅供原型展示。</p><div class="form-footer"><button type="button" class="secondary" id="cancelModal">取消</button><button class="primary" type="submit">建立行程</button></div></form>`);
  $("#cancelModal").onclick = closeModal;
  $("#eventForm").onsubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const startTime = String(form.get("startTime"));
    const endTime = String(form.get("endTime"));
    if (endTime <= startTime) {
      showToast("結束時間必須晚於開始時間");
      return;
    }
    const start = Math.max(1, Math.min(10, Number(startTime.slice(0, 2)) - 7));
    const end = Math.max(start + 1, Math.min(11, Number(endTime.slice(0, 2)) - 7));
    const eventId = Date.now();
    const eventData = {
      id: eventId,
      title: String(form.get("title")).trim(),
      date: String(form.get("date")),
      start,
      end,
      startTime,
      endTime,
      people: ["me", ...form.getAll("people").map(String)],
      reply: "accepted",
      type: String(form.get("type")),
    };
    try {
      const { id, ...record } = eventData;
      await setDoc(doc(db, "users", currentUser.uid, "events", String(id)), { ...record, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      closeModal();
      showToast("行程已儲存並同步");
    } catch {
      showToast("行程儲存失敗，請確認 Firebase 設定。");
    }
  };
}

function openEventDetail(id) {
  const event = events.find((item) => item.id === Number(id));
  if (!event) return;
  const eventDate = new Date(`${event.date}T00:00:00`);
  const people = event.people.map((personId) => {
    const person = member(personId);
    const response = personId === "me" ? (event.reply === "declined" ? "已婉拒" : "已接受") : event.reply === "pending" ? "待回覆" : "示範成員";
    return `<div class="invite-person"><i class="mini ${person.cls}">${escapeHtml(person.initial)}</i><span>${escapeHtml(person.name)}</span><small class="response ${response === "已接受" ? "accept" : ""}">${response}</small>${personId === "me" && event.reply === "pending" ? `<button class="response accept" data-reply="accepted" data-id="${event.id}">接受</button><button class="response decline" data-reply="declined" data-id="${event.id}">婉拒</button>` : ""}</div>`;
  }).join("");
  openModal(`<div class="modal-head"><h3>${escapeHtml(event.title)}</h3><button class="close">×</button></div><p class="auth-note">${eventDate.getMonth() + 1} 月 ${eventDate.getDate()} 日 · ${escapeHtml(event.startTime)}–${escapeHtml(event.endTime)}</p><div class="invite-list">${people}</div><div class="form-footer"><button class="secondary close">關閉</button></div>`);
  $$("[data-reply]").forEach((button) => {
    button.onclick = async () => {
      try {
        await updateDoc(doc(db, "users", currentUser.uid, "events", String(button.dataset.id)), { reply: button.dataset.reply, updatedAt: serverTimestamp() });
        closeModal();
        showToast(button.dataset.reply === "accepted" ? "已接受行程" : "已婉拒行程");
      } catch {
        showToast("更新失敗，請稍後再試。");
      }
    };
  });
}

function viewChange(view) {
  activeView = view;
  $$(".nav-item").forEach((node) => node.classList.toggle("active", node.dataset.view === view));
  if (view === "home") location.hash = "";
  if (view === "calendar") { location.hash = "calendar"; showToast("目前顯示週曆"); }
  if (view === "tasks") { location.hash = "tasks"; $("#taskList").scrollIntoView({ behavior: "smooth", block: "center" }); }
  if (view === "team") {
    openModal(`<div class="modal-head"><h3>Studio North 團隊</h3><button class="close">×</button></div><p class="auth-note">目前資料會儲存在登入者自己的帳戶。成員清單和邀請功能仍是原型示範。</p><div class="invite-list">${members.map((person) => `<div class="invite-person"><i class="mini ${person.cls}">${escapeHtml(person.initial)}</i><span>${escapeHtml(person.name)}</span><small>${person.id === "me" ? "目前帳戶" : "示範成員"}</small></div>`).join("")}</div>`);
  }
  if (view === "inbox") { showToast("收件匣目前為原型示範"); $("#notifPanel").classList.add("open"); }
  if (view === "settings") {
    openModal(`<div class="modal-head"><h3>帳戶與通知</h3><button class="close">×</button></div><p class="auth-note">通知設定目前為原型示範。</p><label class="invite-person"><input type="checkbox" checked><span>系統內通知</span></label><label class="invite-person"><input type="checkbox" checked><span>電子郵件通知</span></label><div class="form-footer"><button class="primary close">完成</button></div>`);
  }
}

function wireUi() {
  $("#newTaskBtn").onclick = taskForm;
  $("#newEventBtn").onclick = eventForm;
  $("#taskList").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-check]");
    if (!button || !currentUser) return;
    const task = tasks.find((item) => item.id === Number(button.dataset.check));
    if (!task) return;
    const status = task.status === "done" ? "todo" : "done";
    try {
      await updateDoc(doc(db, "users", currentUser.uid, "tasks", String(task.id)), { status, updatedAt: serverTimestamp() });
      showToast(status === "done" ? "任務已完成 🎉" : "已恢復為未開始");
    } catch {
      showToast("更新失敗，請稍後再試。");
    }
  });
  $("#prevWeek").onclick = () => { weekOffset -= 1; renderCalendar(); };
  $("#nextWeek").onclick = () => { weekOffset += 1; renderCalendar(); };
  $("#todayBtn").onclick = () => { weekOffset = 0; renderCalendar(); };
  $("#taskFilter").onclick = () => {
    taskMode = taskMode === "全部" ? "指派給我" : taskMode === "指派給我" ? "個人任務" : "全部";
    $("#taskFilter").textContent = `${taskMode}⌄`;
    renderTasks();
  };
  $("#notifBtn").onclick = () => $("#notifPanel").classList.toggle("open");
  $("#accountBtn").onclick = async () => {
    if (currentUser) {
      try { await signOut(auth); showToast("已登出"); }
      catch { showToast("登出失敗，請再試一次。"); }
      return;
    }
    if (!auth) return showToast("Firebase Web App 尚未完成設定。");
    openAuthForm();
  };
  $("#allTasksBtn").onclick = () => viewChange("tasks");
  $("#calendarViewBtn").onclick = () => showToast("目前為週檢視");
  $$(".nav-item[data-view]").forEach((node) => node.addEventListener("click", () => viewChange(node.dataset.view)));
  $("#searchInput").addEventListener("input", (event) => {
    const queryText = event.target.value.trim().toLowerCase();
    const box = $("#searchResults");
    if (!queryText) { box.classList.remove("open"); return; }
    const matches = [...tasks.map((task) => ({ title: task.title, kind: "任務" })), ...events.map((item) => ({ title: item.title, kind: "行程" }))]
      .filter((item) => item.title.toLowerCase().includes(queryText));
    box.innerHTML = matches.length ? matches.slice(0, 6).map((item) => `<div class="result">${item.kind} · ${escapeHtml(item.title)}</div>`).join("") : '<div class="result">找不到相關項目</div>';
    box.classList.add("open");
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest("#notifBtn,#notifPanel")) $("#notifPanel").classList.remove("open");
    if (!event.target.closest(".search,.search-results")) $("#searchResults").classList.remove("open");
  });
}

function onUserChanged(user) {
  currentUser = user;
  renderAccount();
  if (!user) {
    stopTaskListener?.();
    stopEventListener?.();
    stopTaskListener = null;
    stopEventListener = null;
    setDemoData();
    return;
  }
  void seedNewAccount(user).then(() => {
    if (currentUser?.uid === user.uid) listenToUserData(user);
  }).catch(() => {
    if (currentUser?.uid !== user.uid) return;
    showToast("無法載入雲端資料，請確認 Firestore 規則已發布。");
    setDemoData();
  });
}

wireUi();
const configured = Boolean(firebaseConfig.apiKey && firebaseConfig.appId && firebaseConfig.messagingSenderId);
if (configured) {
  firebaseApp = initializeApp(firebaseConfig);
  auth = getAuth(firebaseApp);
  db = getFirestore(firebaseApp);
  onAuthStateChanged(auth, onUserChanged);
} else {
  setDemoData();
}
