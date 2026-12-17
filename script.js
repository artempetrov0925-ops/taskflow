"use strict";

const form = document.querySelector("#composer");
const titleInput = document.querySelector("#title");
const category = document.querySelector("#category");
const sorting = document.querySelector("#sorting");
const searchInput = document.querySelector("#query");
const clearSearch = document.querySelector("#clear");
const notifications = document.querySelector("#notifications");
const emptyAction = document.querySelector("#emptyAction");
const list = document.querySelector("#tasks");
const filters = document.querySelectorAll("[data-filter]");
const cancel = document.querySelector("#cancel");
const themeButton = document.querySelector("#theme");
const warning = document.querySelector("#warning");
const taskKey = "taskflow.tasks";
const themeKey = "taskflow.theme";

let filter = "all";
let editingId = null;
const due = document.querySelector("#due");
const dayFilter = document.querySelector("#dayFilter");
const planner = document.querySelector("#planner");
const analytics = document.querySelector("#analytics");
let today = localDate(new Date());
let selectedDay = "";
let dueDate = "";
let tasks = loadTasks();
let draft = null;
let deletionOrder = [];

function createTask(title, category, done = false) {
  const id = crypto.randomUUID?.() || Date.now() + "-" + Math.random();
  return { id, title, category, done, dueDate: "" };
}

function loadTasks() {
  try {
    const saved = localStorage.getItem(taskKey);
    if (saved === null) {
      return [
        createTask("Подготовить презентацию проекта", "work"),
        createTask("Записаться на тренировку", "personal"),
        createTask("Пройти урок по JavaScript", "study"),
        createTask("Обновить макет главной страницы", "work"),
        createTask("Купить продукты на ужин", "personal", true),
        createTask("Составить план на неделю", "work", true)
      ];
    }
    const data = JSON.parse(saved);
    if (!Array.isArray(data)) throw new Error("Ожидался список");
    const ids = new Set();
    const validTasks = [];
    for (const task of data) {
      if (!isValidTask(task) || ids.has(task.id)) continue;
      // Задачи из предыдущей версии не содержат даты.
      if (!validDate(task.dueDate)) task.dueDate = "";
      ids.add(task.id);
      validTasks.push(task);
    }
    if (validTasks.length !== data.length) {
      warning.textContent = "Повреждённые записи пропущены. При следующем изменении сохранятся только корректные задачи.";
    }
    return validTasks;
  } catch {
    warning.textContent = "Не удалось прочитать задачи. При сохранении новый список заменит прежние данные.";
    return [];
  }
}

function isValidTask(task) {
  return task && typeof task.id === "string" && task.id.trim() &&
    typeof task.title === "string" && task.title.trim() &&
    task.title.length <= titleInput.maxLength && !/[\r\n]/.test(task.title) &&
    typeof task.done === "boolean" &&
    ["", "work", "personal", "study"].includes(task.category);
}

function save(key, value) {
  try {
    localStorage.setItem(key, value);
    if (key === taskKey) warning.textContent = "";
  } catch {
    warning.textContent = "Браузер не смог сохранить изменения. После перезагрузки они могут исчезнуть.";
  }
}

function applyTheme(light) {
  document.documentElement.classList.toggle("light", light);
  themeButton.querySelector("use").setAttribute("href", light ? "#moon" : "#sun");
  themeButton.title = light ? "Тёмная тема" : "Светлая тема";
  themeButton.setAttribute("aria-label", themeButton.title);
}

try {
  applyTheme(localStorage.getItem(themeKey) === "light");
} catch {
  applyTheme(false);
}

themeButton.onclick = () => {
  const light = !document.documentElement.classList.contains("light");
  applyTheme(light);
  save(themeKey, light ? "light" : "dark");
};

// Список и хранилище меняются сразу. Анимируем только представление.
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const duration = 320;
const progressButton = document.querySelector("#openProgress");
const arcs = analytics.querySelectorAll("circle:not(.track)");
const legend = analytics.querySelectorAll("#legend button");
const center = analytics.querySelector(".center");
const breakdown = document.querySelector("#breakdown");
const groupTasks = document.querySelector("#groupTasks");
const names = ["Выполненные", "Активные", "Просроченные"];
const counters = ["total", "active", "done", "overdueCount"].map(id => document.getElementById(id));
const progressValue = document.querySelector("#progress");
const ring = document.querySelector("#ring");
let groups;
let pinned = -1;
let preview = -1;
let displayed;
let target;
let statsFrame;
let centerFrame;

function roll(element, value) {
  const lower = Math.floor(value);
  if (!element.firstElementChild) {
    element.classList.add("rolling");
    element.replaceChildren(document.createElement("i"));
  }
  const digit = element.firstElementChild;
  if (digit.textContent !== String(lower)) {
    digit.textContent = lower;
    digit.dataset.next = lower + 1;
  }
  digit.style.transform = "translateY(" + (lower - value) * 100 + "%)";
}

function paintStats(values) {
  displayed = values;
  counters.forEach((element, index) => roll(element, values[index]));
  counters[3].hidden = values[3] === 0;
  progressValue.textContent = Math.round(values[4]) + "%";
  ring.style.setProperty("--value", values[4] + "%");

  // В SVG длина окружности равна 100, поэтому доли задают размеры дуг.
  let offset = 0;
  arcs.forEach((arc, i) => {
    const share = values[4 + i];
    const gap = Math.min(0.7, share / 8, (100 - share) / 8);
    arc.style.strokeDasharray = (share - gap) + " 100";
    arc.style.strokeDashoffset = -offset;
    arc.style.display = share > 0 ? "" : "none";
    offset += share;
    const count = [values[2], values[1] - values[3], values[3]][i];
    roll(legend[i].querySelector("span"), Math.max(0, count));
    legend[i].querySelector("b").textContent = Math.round(share) + "%";
  });
  if (!centerFrame) updateCenter();
}

function updateStats() {
  const time = document.querySelector(".date time");
  time.dateTime = today;
  time.textContent = asDate(today).toLocaleDateString("ru-RU", {
    weekday: "long", day: "numeric", month: "long"
  });
  groups = [[], [], []];
  for (const task of tasks) {
    const index = task.done ? 0 : overdue(task) ? 2 : 1;
    groups[index].push(task);
  }
  const total = tasks.length;
  const done = groups[0].length;
  const late = groups[2].length;
  const shares = groups.map(group => total ? group.length * 100 / total : 0);
  const next = [total, total - done, done, late, ...shares];
  counters[3].title = "Просрочено: " + late;
  counters[3].setAttribute("aria-label", counters[3].title);
  document.querySelector("#remaining").textContent = total
    ? "Выполнено: " + done + "  ·  Осталось: " + (total - done)
    : "Пока нет задач";
  if (analytics.open) showGroup();
  if (target && next.every((value, i) => target[i] === value)) return;

  // При повторном действии продолжаем с текущего кадра, а не с начала.
  target = next;
  cancelAnimationFrame(statsFrame);
  if (!displayed || reducedMotion.matches) {
    paintStats(next);
    return;
  }
  const start = displayed;
  const started = performance.now();
  function frame(now) {
    const t = Math.max(0, (now - started) / duration);
    if (t >= 1) {
      paintStats(next);
      return;
    }
    const ease = 1 - (1 - t) ** 3;
    paintStats(start.map((value, i) => value + (next[i] - value) * ease));
    statsFrame = requestAnimationFrame(frame);
  }
  statsFrame = requestAnimationFrame(frame);
}

reducedMotion.onchange = () => {
  if (!reducedMotion.matches) return;
  cancelAnimationFrame(statsFrame);
  cancelAnimationFrame(centerFrame);
  centerFrame = null;
  paintStats(target);
};

function visibleTasks() {
  const query = searchInput.value.trim().toLowerCase();
  // Сортируем копию, чтобы сохранить исходный порядок добавления.
  const result = tasks.filter(task => {
    if (selectedDay && task.dueDate !== selectedDay) return false;
    if (!task.title.toLowerCase().includes(query)) return false;
    if (filter === "active") return !task.done;
    if (filter === "done") return task.done;
    return true;
  });
  if (sorting.value === "old") result.reverse();
  if (sorting.value === "abc") result.sort((a, b) => a.title.localeCompare(b.title, "ru"));
  return result;
}

function fillDetails(details, task) {
  const badge = details.querySelector(".badge");
  if (task.dueDate) {
    const time = details.querySelector("time");
    time.hidden = false;
    time.dateTime = task.dueDate;
    time.textContent = shortDate(task.dueDate);
    if (overdue(task)) {
      time.classList.add("overdue");
      time.title = "Просрочено";
      time.setAttribute("aria-label", "Просрочено, " + time.textContent);
    }
  } else if (!task.category) {
    details.hidden = true;
  }
  badge.hidden = !task.category;
  if (task.category) {
    badge.classList.add(task.category);
    badge.textContent = category.querySelector('[value="' + task.category + '"]').textContent;
  }
}

function renderTask(task, index) {
  const row = document.querySelector("#row").content.firstElementChild.cloneNode(true);
  const checkbox = row.querySelector("input");
  const edit = row.querySelector(".edit");
  const remove = row.querySelector(".delete");

  row.querySelector(".task span").textContent = task.title;
  checkbox.checked = task.done;
  fillDetails(row.querySelector(".details"), task);
  edit.setAttribute("aria-label", "Редактировать " + task.title);
  remove.setAttribute("aria-label", "Удалить " + task.title);

  checkbox.onchange = () => {
    task.done = checkbox.checked;
    commit(task.done ? "Задача выполнена" : "Задача снова активна");
    focusRow(index, "input");
  };
  edit.onclick = () => startEdit(task);
  remove.onclick = () => {
    if (editingId === task.id) endEdit();
    // Общий порядок нужен, если несколько удалений отменяют в разной последовательности.
    if (!notifications.querySelector(".undo")) deletionOrder = [...tasks];
    tasks = tasks.filter(item => item.id !== task.id);
    commit("Задача удалена. Удаление можно отменить в течение пяти секунд.");
    const undo = showNotification("Удалено: " + task.title, task);
    if (list.children.length) focusRow(index, ".delete");
    else undo.focus();
  };
  list.append(row);
}

// После обновления списка возвращаем фокус на доступную строку.
function focusRow(index, selector) {
  const row = list.children[index] || list.lastElementChild;
  if (row) row.querySelector(selector).focus();
  else titleInput.focus();
}

function render() {
  updateStats();
  dayFilter.hidden = !selectedDay;
  if (selectedDay) {
    dayFilter.querySelector("span").textContent = "Планы на " + shortDate(selectedDay);
    dayFilter.setAttribute("aria-label", "Снять фильтр по дате " + shortDate(selectedDay));
  }
  clearSearch.hidden = !searchInput.value;
  filters.forEach(button => button.setAttribute("aria-pressed", button.dataset.filter === filter));
  list.replaceChildren();
  const visible = visibleTasks();
  visible.forEach(renderTask);

  const empty = document.querySelector("#empty");
  empty.hidden = visible.length > 0;
  if (!visible.length) {
    let heading = "Задач пока нет";
    let hint = "Добавьте первое дело, чтобы начать планировать день.";
    let icon = "#list";
    emptyAction.textContent = "Добавить задачу";
    emptyAction.onclick = () => titleInput.focus();
    if (searchInput.value.trim()) {
      heading = "Ничего не найдено";
      hint = "Попробуйте другое название или измените фильтр.";
      icon = "#magnifier";
      emptyAction.textContent = "Очистить поиск";
      emptyAction.onclick = resetSearch;
    } else if (selectedDay) {
      heading = filter === "all" ? "На этот день планов нет" : "Нет задач с таким статусом";
      hint = "Выберите другой день или добавьте задачу.";
      icon = "#calendar";
    } else if (tasks.length && filter === "active") {
      icon = "#check";
      heading = "Все задачи выполнены";
      hint = "Можно отдохнуть или добавить новую задачу.";
    } else if (tasks.length) {
      heading = "Нет выполненных задач";
      hint = "Поставьте галочку рядом с задачей, и она появится здесь.";
      emptyAction.textContent = "Показать все задачи";
      emptyAction.onclick = () => {
        filter = "all";
        render();
        filters[0].focus();
      };
    }
    empty.querySelector("use").setAttribute("href", icon);
    empty.querySelector("h2").textContent = heading;
    empty.querySelector("p").textContent = hint;
  }
}

function resetSearch() {
  searchInput.value = "";
  render();
  searchInput.focus();
}

searchInput.oninput = render;
clearSearch.onclick = resetSearch;

function showNotification(message, deletedTask) {
  const toast = document.createElement("div");
  toast.className = "toast";
  const label = document.createElement("span");
  label.textContent = message;
  toast.append(label);

  let undo;
  if (deletedTask) {
    undo = document.createElement("button");
    undo.className = "undo";
    undo.textContent = "Отменить";
    undo.setAttribute("aria-label", "Отменить удаление " + deletedTask.title);
    toast.append(undo);
    const deadline = Date.now() + 5000;
    undo.onclick = () => {
      // В фоновой вкладке браузер может задержать вызов таймера.
      if (Date.now() >= deadline) {
        toast.remove();
        return;
      }
      // Вставляем перед ближайшей сохранившейся задачей из исходного списка.
      const following = deletionOrder.slice(deletionOrder.indexOf(deletedTask) + 1);
      const next = following.find(task => tasks.includes(task));
      tasks.splice(next ? tasks.indexOf(next) : tasks.length, 0, deletedTask);
      toast.remove();
      commit("Задача восстановлена");
      const index = visibleTasks().indexOf(deletedTask);
      if (index >= 0) focusRow(index, "input");
      else searchInput.focus();
    };
  } else {
    notifications.querySelector(".notice")?.remove();
    toast.classList.add("notice");
  }
  notifications.append(toast);
  notifications.scrollTop = notifications.scrollHeight;
  setTimeout(() => {
    if (toast.contains(document.activeElement)) {
      if (list.children.length) focusRow(0, "input");
      else emptyAction.focus();
    }
    toast.remove();
    if (!notifications.querySelector(".undo")) deletionOrder = [];
  }, deletedTask ? 5000 : 2300);
  return undo;
}

function commit(message) {
  save(taskKey, JSON.stringify(tasks));
  render();
  document.querySelector("#status").textContent = message;
}

function syncPickers() {
  for (const select of [category, sorting]) {
    const trigger = select.parentElement.querySelector(".picker");
    const text = select.selectedOptions[0].textContent;
    trigger.querySelector("span").textContent = text;
    trigger.setAttribute("aria-label", select.getAttribute("aria-label") + ": " + text);
    select.parentElement.querySelectorAll("[role=menuitemradio]").forEach(item => {
      item.setAttribute("aria-checked", item.value === select.value);
    });
  }
}

function setDue(date) {
  dueDate = date;
  due.querySelector("span").textContent = date ? shortDate(date) : "Срок";
  due.title = date ? "Изменить срок: " + shortDate(date) : "Дата выполнения";
  due.setAttribute("aria-label", due.title);
  due.classList.toggle("assigned", Boolean(date));
}

function setForm(title, label, date) {
  setDue(date);
  titleInput.value = title;
  titleInput.setCustomValidity("");
  category.value = label;
  syncPickers();
  cancel.hidden = !editingId;
  document.querySelector("#submit span").textContent = editingId ? "Сохранить" : "Добавить";
  document.querySelector("#submit svg").style.display = editingId ? "none" : "";
  titleInput.focus();
}

function startEdit(task) {
  // После редактирования вернём текст и метку незаконченной новой задачи.
  if (!editingId) draft = { title: titleInput.value, category: category.value, dueDate };
  editingId = task.id;
  setForm(task.title, task.category, task.dueDate);
  titleInput.select();
}

function endEdit() {
  editingId = null;
  setForm(draft.title, draft.category, draft.dueDate);
  draft = null;
}

cancel.onclick = endEdit;
document.addEventListener("keydown", event => {
  if (document.querySelector("dialog[open]")) return;
  if (event.key === "Escape" && event.target === searchInput) {
    resetSearch();
  } else if (event.key === "Escape" && editingId) {
    endEdit();
  }
  if ((event.ctrlKey || event.metaKey) && event.code === "KeyZ" &&
      !event.target.matches("input[type=search], #title")) {
    const undo = notifications.querySelectorAll(".undo");
    if (undo.length) {
      event.preventDefault();
      undo[undo.length - 1].click();
    }
  }
});
titleInput.oninput = () => titleInput.setCustomValidity("");
form.onsubmit = event => {
  event.preventDefault();
  const title = titleInput.value.trim();
  if (!title) {
    titleInput.setCustomValidity("Введите название задачи");
    titleInput.reportValidity();
    return;
  }
  if (editingId) {
    const task = tasks.find(item => item.id === editingId);
    task.title = title;
    task.category = category.value;
    task.dueDate = dueDate;
    endEdit();
    commit("Изменения сохранены");
    showNotification("Изменения сохранены");
  } else {
    const task = createTask(title, category.value);
    task.dueDate = dueDate;
    if (dueDate !== selectedDay) selectedDay = "";
    tasks.unshift(task);
    if (notifications.querySelector(".undo")) deletionOrder.unshift(task);
    searchInput.value = "";
    if (filter === "done") filter = "all";
    setForm("", "", selectedDay);
    commit("Задача добавлена");
    showNotification("Задача добавлена");
  }
};

filters.forEach(button => {
  button.onclick = () => {
    if (button.closest(".stats")) resetView();
    filter = button.dataset.filter;
    render();
  };
});
category.onchange = syncPickers;
sorting.onchange = () => {
  syncPickers();
  render();
};


// Метки и сортировка используют общий компонент. Список значений задан в HTML.
function setupMenu(select) {
  const box = select.parentElement;
  const trigger = box.querySelector(".picker");
  const menu = box.querySelector(".menu");
  menu.setAttribute("aria-label", select.getAttribute("aria-label"));

  function close() {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
  }

  function open() {
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    const rect = trigger.getBoundingClientRect();
    menu.classList.toggle("above", innerHeight - rect.bottom < menu.offsetHeight + 12 && rect.top > menu.offsetHeight);
    menu.children[select.selectedIndex].focus();
  }

  for (const option of select.options) {
    const item = document.createElement("button");
    item.type = "button";
    item.tabIndex = -1;
    item.setAttribute("role", "menuitemradio");
    item.value = option.value;
    item.textContent = option.textContent;
    item.onclick = () => {
      select.value = item.value;
      select.dispatchEvent(new Event("change"));
      close();
      trigger.focus();
    };
    menu.append(item);
  }
  trigger.onclick = () => menu.hidden ? open() : close();
  document.addEventListener("pointerdown", event => {
    if (!box.contains(event.target)) close();
  });
  box.onfocusout = event => {
    if (!box.contains(event.relatedTarget)) close();
  };
  box.onkeydown = event => {
    if (event.key === "Escape" && !menu.hidden) {
      event.stopPropagation();
      close();
      trigger.focus();
      return;
    }
    if (event.key === "Tab") {
      close();
      trigger.focus();
      return;
    }
    const items = [...menu.children];
    let index = items.indexOf(document.activeElement);
    if (index < 0) index = select.selectedIndex;
    switch (event.key) {
      case "ArrowUp": index--; break;
      case "ArrowDown": index++; break;
      case "Home": index = 0; break;
      case "End": index = items.length - 1; break;
      default: return;
    }
    event.preventDefault();
    index = (index + items.length) % items.length;
    if (menu.hidden) items[index].click();
    else items[index].focus();
  };
}

function resetView() {
  filter = "all";
  searchInput.value = "";
  if (!editingId && selectedDay && dueDate === selectedDay) setDue("");
  if (editingId && draft.dueDate === selectedDay) draft.dueDate = "";
  selectedDay = "";
}

document.querySelector(".brand").onclick = () => {
  resetView();
  sorting.value = "new";
  syncPickers();
  render();
};
dayFilter.onclick = () => {
  resetView();
  render();
  document.querySelector(".date").focus();
};

// Сравниваем календарные дни по местному времени, без преобразования в UTC.
function localDate(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return date.getFullYear() + "-" + month + "-" + day;
}

function asDate(key) {
  return new Date(key + "T12:00:00");
}

function validDate(key) {
  return typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key) && localDate(asDate(key)) === key;
}

function shortDate(key) {
  return asDate(key).toLocaleDateString("ru-RU", {
    day: "numeric", month: "short", year: key.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric"
  });
}

function overdue(task) {
  return !task.done && Boolean(task.dueDate) && task.dueDate < today;
}

let pickingDue = false;
let chosen = today;
const days = document.querySelector("#days");
const secondary = document.querySelector("#secondary");
const applyDay = document.querySelector("#applyDay");

function openPlanner(forTask) {
  pickingDue = forTask;
  chosen = (forTask && dueDate) || selectedDay || today;
  document.querySelector("#plannerTitle").textContent = forTask ? "Дата выполнения" : "Календарь";
  secondary.textContent = forTask ? "Без срока" : "Показать задачи";
  applyDay.textContent = forTask ? "Установить" : "Добавить задачу";
  drawCalendar();
  planner.showModal();
  days.querySelector("[aria-pressed=true]").focus();
}

function drawCalendar() {
  const date = asDate(chosen);
  const year = date.getFullYear();
  const month = date.getMonth();
  document.querySelector("#month").textContent = date.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
  document.querySelector("#chosen").textContent = shortDate(chosen);
  const planned = new Set(tasks.map(task => task.dueDate));
  const last = new Date(year, month + 1, 0).getDate();
  days.replaceChildren();
  for (let day = 1; day <= last; day++) {
    const current = new Date(year, month, day, 12);
    const key = localDate(current);
    const button = document.createElement("button");
    button.textContent = day;
    button.dataset.date = key;
    button.setAttribute("aria-label", shortDate(key) + (planned.has(key) ? ", есть задачи" : ""));
    button.setAttribute("aria-pressed", key === chosen);
    button.tabIndex = key === chosen ? 0 : -1;
    if (day === 1) button.style.gridColumnStart = (current.getDay() + 6) % 7 + 1;
    if (key === today) button.setAttribute("aria-current", "date");
    if (planned.has(key)) button.classList.add("planned");
    button.onclick = () => chooseDay(key);
    days.append(button);
  }

  const agenda = document.querySelector("#agenda");
  agenda.replaceChildren();
  for (const task of tasks.filter(task => task.dueDate === chosen)) {
    const line = document.createElement("div");
    line.textContent = (task.done ? "✓ " : "• ") + task.title;
    if (overdue(task)) line.className = "overdue";
    agenda.append(line);
  }
  if (!agenda.children.length) agenda.textContent = "На этот день задач нет";
}

function chooseDay(key) {
  chosen = key;
  drawCalendar();
  days.querySelector("[aria-pressed=true]").focus({ preventScroll: true });
}

function moveMonth(step) {
  const date = asDate(chosen);
  const target = new Date(date.getFullYear(), date.getMonth() + step, 1, 12);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(date.getDate(), last));
  chosen = localDate(target);
  drawCalendar();
}

days.onkeydown = event => {
  const steps = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -7, ArrowDown: 7 };
  if (!steps[event.key]) return;
  event.preventDefault();
  const date = asDate(chosen);
  date.setDate(date.getDate() + steps[event.key]);
  chooseDay(localDate(date));
};

document.querySelector("#prev").onclick = () => moveMonth(-1);
document.querySelector("#next").onclick = () => moveMonth(1);
document.querySelector("#today").onclick = () => chooseDay(today);
document.querySelector(".date").onclick = () => openPlanner(false);
due.onclick = () => openPlanner(true);

function useDay(add) {
  planner.close();
  if (pickingDue) {
    setDue(add ? chosen : "");
    due.focus();
    return;
  }
  if (add && editingId) endEdit();
  resetView();
  selectedDay = chosen;
  if (editingId) draft.dueDate = chosen;
  else setDue(chosen);
  render();
  if (add) titleInput.focus();
  else dayFilter.focus();
}

secondary.onclick = () => useDay(false);
applyDay.onclick = () => useDay(true);

for (const dialog of [planner, analytics]) {
  dialog.querySelector(".close").onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  };
}

function updateCenter() {
  const index = preview < 0 ? 0 : preview;
  center.firstElementChild.textContent = Math.round(displayed[4 + index]) + "%";
  const label = preview < 0
    ? "Выполнено " + groups[0].length + " из " + tasks.length
    : names[index] + ": " + groups[index].length;
  if (center.lastElementChild.textContent !== label) center.lastElementChild.textContent = label;
}

function highlight(index) {
  const from = parseInt(center.firstElementChild.textContent, 10) || 0;
  preview = index;
  arcs.forEach((arc, i) => {
    arc.classList.toggle("highlight", i === index);
    arc.classList.toggle("dim", index >= 0 && i !== index);
    legend[i].classList.toggle("highlight", i === index);
    legend[i].setAttribute("aria-pressed", i === pinned);
  });
  cancelAnimationFrame(centerFrame);
  centerFrame = null;
  updateCenter();
  if (reducedMotion.matches || !analytics.open) return;
  const start = performance.now();
  function frame(now) {
    const t = Math.max(0, (now - start) / duration);
    const to = displayed[4 + Math.max(0, index)];
    center.firstElementChild.textContent = Math.round(to + (from - to) * (1 - t) ** 3) + "%";
    if (t < 1) centerFrame = requestAnimationFrame(frame);
    else centerFrame = null;
  }
  frame(start);
}

function showGroup() {
  breakdown.hidden = pinned < 0;
  groupTasks.replaceChildren();
  if (pinned < 0) return;
  breakdown.querySelector("h3").textContent = names[pinned];
  groupTasks.setAttribute("aria-label", names[pinned]);
  if (!groups[pinned].length) {
    groupTasks.textContent = ["Нет выполненных задач", "Нет активных задач", "Нет просроченных задач"][pinned];
  }
  for (const task of groups[pinned]) {
    const line = document.createElement("div");
    line.setAttribute("role", "listitem");
    const title = document.createElement(task.done ? "s" : "span");
    title.textContent = task.title;
    const details = document.querySelector("#row").content.querySelector(".details").cloneNode(true);
    fillDetails(details, task);
    line.append(title, details);
    groupTasks.append(line);
  }
  groupTasks.scrollTop = 0;
}

arcs.forEach((arc, i) => {
  for (const element of [arc, legend[i]]) {
    element.onpointerenter = event => {
      if (event.pointerType === "mouse" && pinned < 0 && tasks.length) highlight(i);
    };
    element.onpointerleave = () => {
      if (pinned < 0) highlight(-1);
    };
    element.onclick = () => {
      pinned = pinned === i ? -1 : i;
      highlight(pinned);
      showGroup();
    };
  }
});

progressButton.onclick = () => {
  pinned = -1;
  highlight(-1);
  showGroup();
  analytics.showModal();
  analytics.scrollTop = 0;
  progressButton.setAttribute("aria-expanded", "true");
};
analytics.onclose = () => progressButton.setAttribute("aria-expanded", "false");

// Обновляем дату и признаки просрочки, если вкладка осталась открыта на ночь.
function refreshDay() {
  const current = localDate(new Date());
  if (today === current) return;
  today = current;
  render();
  if (planner.open) drawCalendar();

}
window.addEventListener("focus", refreshDay);
setInterval(refreshDay, 60000);

setupMenu(category);
setupMenu(sorting);
syncPickers();
render();

// Обучение использует модальный слой. Элементы страницы под ним недоступны для нажатий.
const welcome = document.querySelector("#welcome");
const tour = document.querySelector("#tour");
const spotlight = document.querySelector("#spotlight");
const tip = document.querySelector("#tip");
const nextStep = document.querySelector("#nextStep");
const backStep = document.querySelector("#backStep");
const tourKey = "taskflow.tour";
const steps = [
  ["#composer", "Добавление задачи", "Введите название и нажмите Enter или «Добавить». При желании выберите метку и укажите срок в календаре."],
  ["#tasks li", "Управление задачей", "Нажмите на флажок, чтобы отметить выполнение. Карандаш меняет задачу, корзина удаляет её. На отмену удаления есть пять секунд."],
  [".toolbar", "Поиск и порядок", "Найдите задачу по части названия. Совмещайте поиск с фильтром статуса и сортируйте задачи по дате добавления или алфавиту."],
  [".stats", "Статистика", "Первые три карточки фильтруют список. Откройте «Прогресс» и выберите сектор кольца или строку легенды, чтобы посмотреть задачи группы."],
  [".date", "Планы на день", "Нажмите на дату, чтобы открыть календарь. Точки отмечают дни с задачами. Выберите день, чтобы посмотреть планы или добавить дело."],
  ["#theme", "Светлая и тёмная темы", "Переключайте тему этой кнопкой. Браузер запомнит выбор. Повторить обучение можно в любой момент по кнопке «?»."]
];
let step = 0;
let savedScroll = 0;

function positionTour() {
  if (!tour.open) return;
  const target = document.querySelector(steps[step][0]) || document.querySelector("#empty");
  const height = tour.clientHeight;
  const width = tour.clientWidth;
  const space = height - tip.offsetHeight - 38;
  let rect = target.getBoundingClientRect();
  const top = Math.max(10, (space - Math.min(rect.height, space)) / 2);
  if (rect.top < 8 || rect.bottom > space + 8) {
    window.scrollBy(0, rect.top - top);
    rect = target.getBoundingClientRect();
  }
  const visibleHeight = Math.min(rect.height, Math.max(32, space));
  const below = rect.top + visibleHeight + 18;
  const above = rect.top - tip.offsetHeight - 18;
  tip.style.top = Math.max(8, Math.min(height - tip.offsetHeight - 8,
    below + tip.offsetHeight > height && above >= 8 ? above : below)) + "px";
  tip.style.left = Math.max(10, Math.min(width - tip.offsetWidth - 10,
    rect.left + (rect.width - tip.offsetWidth) / 2)) + "px";
  spotlight.style.top = rect.top - 5 + "px";
  spotlight.style.left = rect.left - 5 + "px";
  spotlight.style.width = rect.width + 10 + "px";
  spotlight.style.height = visibleHeight + 10 + "px";
}

function showStep(index) {
  step = index;
  const [selector, title, text] = steps[step];
  document.querySelector("#stepNumber").textContent = "Шаг " + (step + 1) + " из " + steps.length;
  document.querySelector("#stepTitle").textContent = title;
  document.querySelector("#stepText").textContent = text;
  document.querySelector("#example").hidden = Boolean(document.querySelector(selector));
  backStep.disabled = step === 0;
  nextStep.textContent = step === steps.length - 1 ? "Готово" : "Далее";
  tip.scrollTop = 0;
  positionTour();
  nextStep.focus({ preventScroll: true });
}

function startTour() {
  welcome.close();
  savedScroll = scrollY;
  tour.showModal();
  showStep(0);
}

function finishTour(result) {
  save(tourKey, result);
  welcome.close();
  if (tour.open) {
    tour.close();
    window.scrollTo(0, savedScroll);
  }
}

document.querySelector("#help").onclick = startTour;
document.querySelector("#startTour").onclick = startTour;
document.querySelector("#skipWelcome").onclick = document.querySelector("#skipTour").onclick = () => finishTour("skipped");
backStep.onclick = () => showStep(step - 1);
nextStep.onclick = () => {
  if (step === steps.length - 1) finishTour("completed");
  else showStep(step + 1);
};
welcome.oncancel = tour.oncancel = event => {
  event.preventDefault();
  finishTour("skipped");
};
window.addEventListener("resize", positionTour);

try {
  if (!localStorage.getItem(tourKey)) welcome.showModal();
} catch {
  // При заблокированном хранилище обучение остаётся доступным через кнопку помощи.
}
