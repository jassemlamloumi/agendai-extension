const DEFAULT_GROUPS = [
  { id: "general", name: "Général", color: "#4cc2ff" }
];

let groupsCache = [...DEFAULT_GROUPS];
let currentGroupFilter = "all";
let currentViewDate = new Date();
let selectedDateStr = null;
let searchQuery = "";
let allEventsCache = [];
let draggedGroupId = null;

document.addEventListener("DOMContentLoaded", () => {
  chrome.storage.local.get(["owner"], (res) => {
    if (!res.owner) {
      chrome.storage.local.set({ owner: "Jassem Lamloumi" });
    }
  });

  updateTodayHeader();
  setupUIEvents();
  loadGroupsAndEvents();
});

function updateTodayHeader() {
  const now = new Date();
  const formatted = now.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long"
  });
  const el = document.getElementById("todayHeader");
  if (el) el.textContent = formatted;
}

function getEventSortKey(ev) {
  const dateStr = getNextOccurrenceDate(ev) || ev.date || "9999-12-31";
  const timeStr = ev.time && /^\d{2}:\d{2}$/.test(ev.time) ? ev.time : "23:59";
  return `${dateStr} ${timeStr}`;
}

function compareEventsChronologically(a, b) {
  const todayStr = formatDateYMD(new Date());
  const da = getNextOccurrenceDate(a);
  const db = getNextOccurrenceDate(b);

  const aToday = da === todayStr ? 0 : 1;
  const bToday = db === todayStr ? 0 : 1;
  if (aToday !== bToday) return aToday - bToday;

  const keyDiff = getEventSortKey(a).localeCompare(getEventSortKey(b));
  if (keyDiff !== 0) return keyDiff;

  return String(a.title || "").localeCompare(String(b.title || ""));
}

function loadGroupsAndEvents() {
  chrome.storage.local.get(["groups", "events"], (res) => {
    if (Array.isArray(res.groups) && res.groups.length > 0) {
      groupsCache = res.groups;
    } else {
      groupsCache = [...DEFAULT_GROUPS];
      chrome.storage.local.set({ groups: groupsCache });
    }

    const cleaned = cleanupExpiredEvents(res.events || []).map((ev) => ({
      ...ev,
      note: typeof ev.note === "string" ? ev.note.trim() : "",
      recurringYearly: ev.recurringYearly === true,
      groupId: groupsCache.some((g) => g.id === ev.groupId) ? ev.groupId : groupsCache[0].id
    }));

    cleaned.sort(compareEventsChronologically);

    if (JSON.stringify(cleaned) !== JSON.stringify(res.events || [])) {
      chrome.storage.local.set({ events: cleaned });
    }

    allEventsCache = cleaned;
    renderGroupsUI();
    renderCalendarGrid();
    renderEventList();
  });
}

function getGroupById(groupId) {
  return groupsCache.find((g) => g.id === groupId) || groupsCache[0] || DEFAULT_GROUPS[0];
}

function getOccurrenceDateForYear(ev, targetYear) {
  if (!ev || !ev.date) return "";
  if (!ev.recurringYearly) return ev.date;
  const mmdd = ev.date.slice(5);
  if (!/^\d{2}-\d{2}$/.test(mmdd)) return ev.date;
  if (mmdd === "02-29") {
    const isLeap = (targetYear % 4 === 0 && targetYear % 100 !== 0) || targetYear % 400 === 0;
    return `${targetYear}-${isLeap ? "02-29" : "02-28"}`;
  }
  return `${targetYear}-${mmdd}`;
}

function getNextOccurrenceDate(ev) {
  if (!ev || !ev.date) return "";
  if (!ev.recurringYearly) return ev.date;

  const todayStr = formatDateYMD(new Date());
  const now = new Date();
  const baseYear = now.getFullYear();

  for (let offset = 0; offset <= 15; offset++) {
    const yr = baseYear + offset;
    const candidateDate = getOccurrenceDateForYear(ev, yr);
    if (!ev.time) {
      if (candidateDate >= todayStr) return candidateDate;
    } else {
      const dt = new Date(`${candidateDate}T${ev.time}:00`);
      if (!Number.isNaN(dt.getTime()) && dt >= now) return candidateDate;
    }
  }
  return getOccurrenceDateForYear(ev, baseYear);
}

function jumpToEventDate(ev) {
  if (!ev || !ev.date) return;

  const currentYear = currentViewDate.getFullYear();
  const currentMonthPrefix = `${currentYear}-${String(currentViewDate.getMonth() + 1).padStart(2, "0")}`;
  const sameYearDate = getOccurrenceDateForYear(ev, currentYear);
  const nextDate = getNextOccurrenceDate(ev);

  const targetDateStr =
    ev.recurringYearly && sameYearDate.slice(0, 7) === currentMonthPrefix
      ? sameYearDate
      : nextDate || ev.date;

  const parts = targetDateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return;

  const [y, m, d] = parts;
  currentViewDate = new Date(y, m - 1, d);
  selectedDateStr = targetDateStr;

  renderCalendarGrid();
  renderEventList();

  document.querySelector(".month-header")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  setStatus(`Affichage du ${targetDateStr} (${ev.title}).`, "#4cc2ff");
}

function deleteGroupTab(grp) {
  if (!grp || grp.id === "general") return;

  const fallbackGroup =
    groupsCache.find((g) => g.id === "general") ||
    groupsCache.find((g) => g.id !== grp.id) ||
    DEFAULT_GROUPS[0];

  groupsCache = groupsCache.filter((g) => g.id !== grp.id);
  if (currentGroupFilter === grp.id) {
    currentGroupFilter = "all";
  }

  allEventsCache = allEventsCache.map((ev) =>
    ev.groupId === grp.id ? { ...ev, groupId: fallbackGroup.id } : ev
  );

  chrome.storage.local.set({ groups: groupsCache, events: allEventsCache }, () => {
    renderGroupsUI();
    renderCalendarGrid();
    renderEventList();
    setStatus(`Onglet "${grp.name}" fermé.`, "#bbb");
  });
}

function reorderGroupTabs(fromId, toId) {
  if (!fromId || !toId || fromId === toId) return;
  const fromIdx = groupsCache.findIndex((g) => g.id === fromId);
  const toIdx = groupsCache.findIndex((g) => g.id === toId);
  if (fromIdx === -1 || toIdx === -1) return;

  const [moved] = groupsCache.splice(fromIdx, 1);
  groupsCache.splice(toIdx, 0, moved);

  chrome.storage.local.set({ groups: groupsCache }, () => {
    renderGroupsUI();
    renderEventList();
  });
}

function renderGroupsUI() {
  const groupsBar = document.getElementById("groupsBar");
  const addGroupSelect = document.getElementById("addGroupSelect");

  if (addGroupSelect) {
    const prevVal = addGroupSelect.value;
    addGroupSelect.innerHTML = groupsCache
      .map((g) => `<option value="${escapeAttr(g.id)}">${escapeHtml(g.name)}</option>`)
      .join("");
    if (prevVal && groupsCache.some((g) => g.id === prevVal)) {
      addGroupSelect.value = prevVal;
    } else if (currentGroupFilter !== "all" && groupsCache.some((g) => g.id === currentGroupFilter)) {
      addGroupSelect.value = currentGroupFilter;
    }
  }

  if (!groupsBar) return;
  groupsBar.innerHTML = "";

  const allChip = document.createElement("button");
  allChip.type = "button";
  allChip.className = `group-chip ${currentGroupFilter === "all" ? "active" : ""}`;
  allChip.innerHTML = `<span class="group-dot" style="background:#ffffff;"></span><span>Tous</span>`;
  allChip.addEventListener("click", () => {
    currentGroupFilter = "all";
    renderGroupsUI();
    renderEventList();
  });
  groupsBar.appendChild(allChip);

  groupsCache.forEach((grp) => {
    const chip = document.createElement("div");
    chip.className = `group-chip ${currentGroupFilter === grp.id ? "active" : ""}`;
    chip.style.borderColor = currentGroupFilter === grp.id ? grp.color : "#3d3d3d";
    chip.draggable = true;
    chip.dataset.groupId = grp.id;
    chip.title = "Glisser pour déplacer · Cliquer pour filtrer";

    const canClose = grp.id !== "general";
    chip.innerHTML = `
      <span class="group-dot" style="background:${escapeAttr(grp.color)};"></span>
      <span>${escapeHtml(grp.name)}</span>
      ${canClose ? `<button type="button" class="group-tab-close" title="Fermer l'onglet">×</button>` : ""}
    `;

    chip.addEventListener("click", (e) => {
      if (e.target.closest(".group-tab-close")) return;
      currentGroupFilter = currentGroupFilter === grp.id ? "all" : grp.id;
      if (addGroupSelect && currentGroupFilter !== "all") {
        addGroupSelect.value = currentGroupFilter;
      }
      renderGroupsUI();
      renderEventList();
    });

    const closeBtn = chip.querySelector(".group-tab-close");
    if (closeBtn) {
      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteGroupTab(grp);
      });
    }

    chip.addEventListener("dragstart", (e) => {
      draggedGroupId = grp.id;
      chip.classList.add("dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", grp.id);
      }
    });

    chip.addEventListener("dragover", (e) => {
      e.preventDefault();
      if (draggedGroupId && draggedGroupId !== grp.id) {
        chip.classList.add("drag-over");
      }
    });

    chip.addEventListener("dragleave", () => {
      chip.classList.remove("drag-over");
    });

    chip.addEventListener("drop", (e) => {
      e.preventDefault();
      chip.classList.remove("drag-over");
      const sourceId = draggedGroupId || e.dataTransfer?.getData("text/plain");
      if (sourceId && sourceId !== grp.id) {
        reorderGroupTabs(sourceId, grp.id);
      }
    });

    chip.addEventListener("dragend", () => {
      draggedGroupId = null;
      groupsBar.querySelectorAll(".group-chip").forEach((el) => {
        el.classList.remove("dragging", "drag-over");
      });
    });

    groupsBar.appendChild(chip);
  });

  const addGroupChip = document.createElement("button");
  addGroupChip.type = "button";
  addGroupChip.className = "new-group-btn";
  addGroupChip.textContent = "+ Groupe";
  addGroupChip.title = "Créer un nouveau groupe de couleur";
  addGroupChip.addEventListener("click", () => {
    document.getElementById("newGroupBox")?.classList.toggle("open");
    document.getElementById("newGroupNameInput")?.focus();
  });
  groupsBar.appendChild(addGroupChip);
}

function setupUIEvents() {
  document.getElementById("toggleAddBtn")?.addEventListener("click", () => {
    document.getElementById("addSection")?.classList.toggle("open");
  });

  document.getElementById("todayBtn")?.addEventListener("click", () => {
    const now = new Date();
    currentViewDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    selectedDateStr = formatDateYMD(now);
    renderCalendarGrid();
    renderEventList();
    setStatus("Retour à aujourd'hui.", "#4cc2ff");
  });

  document.getElementById("prevYearBtn")?.addEventListener("click", () => {
    currentViewDate.setFullYear(currentViewDate.getFullYear() - 1);
    renderCalendarGrid();
    renderEventList();
  });

  document.getElementById("prevMonthBtn")?.addEventListener("click", () => {
    currentViewDate.setMonth(currentViewDate.getMonth() - 1);
    renderCalendarGrid();
  });

  document.getElementById("nextMonthBtn")?.addEventListener("click", () => {
    currentViewDate.setMonth(currentViewDate.getMonth() + 1);
    renderCalendarGrid();
  });

  document.getElementById("nextYearBtn")?.addEventListener("click", () => {
    currentViewDate.setFullYear(currentViewDate.getFullYear() + 1);
    renderCalendarGrid();
    renderEventList();
  });

  document.getElementById("showAllBtn")?.addEventListener("click", () => {
    selectedDateStr = null;
    renderCalendarGrid();
    renderEventList();
  });

  document.getElementById("createGroupBtn")?.addEventListener("click", () => {
    const nameInput = document.getElementById("newGroupNameInput");
    const colorInput = document.getElementById("newGroupColorInput");
    const rawName = (nameInput?.value || "").trim();
    const color = colorInput?.value || "#4cc2ff";

    if (!rawName) {
      setStatus("Écris un nom de groupe.", "#ff6b6b");
      return;
    }

    const slug =
      rawName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "") || `grp_${Date.now()}`;

    const existing = groupsCache.find(
      (g) => g.id === slug || g.name.toLowerCase() === rawName.toLowerCase()
    );
    if (existing) {
      existing.color = color;
      currentGroupFilter = existing.id;
    } else {
      const uniqueId = groupsCache.some((g) => g.id === slug)
        ? `${slug}_${Date.now().toString().slice(-3)}`
        : slug;
      groupsCache.push({ id: uniqueId, name: rawName, color });
      currentGroupFilter = uniqueId;
    }

    chrome.storage.local.set({ groups: groupsCache }, () => {
      if (nameInput) nameInput.value = "";
      document.getElementById("newGroupBox")?.classList.remove("open");
      renderGroupsUI();
      renderCalendarGrid();
      renderEventList();
      setStatus(`Groupe "${rawName}" prêt.`, "#2ecc71");
    });
  });

  document.getElementById("searchInput")?.addEventListener("input", (e) => {
    searchQuery = e.target.value.trim().toLowerCase();
    renderEventList();
  });

  // Export JSON
  document.getElementById("exportBtn")?.addEventListener("click", () => {
    chrome.storage.local.get(["events", "groups"], (res) => {
      const payload = {
        app: "Agend'AI",
        owner: "Jassem Lamloumi",
        exportedAt: new Date().toISOString(),
        groups: res.groups || groupsCache,
        events: res.events || []
      };
      const dataStr = JSON.stringify(payload, null, 2);
      const blob = new Blob([dataStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `agendai-backup-${formatDateYMD(new Date())}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus("Export JSON terminé.", "#2ecc71");
    });
  });

  // Import JSON
  const fileInput = document.getElementById("importFileInput");
  document.getElementById("importBtn")?.addEventListener("click", () => {
    fileInput?.click();
  });

  fileInput?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "[]"));
        const importedEvents = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.events)
          ? parsed.events
          : null;

        if (!importedEvents) {
          throw new Error("Format JSON non reconnu.");
        }

        if (Array.isArray(parsed?.groups) && parsed.groups.length > 0) {
          const map = new Map(groupsCache.map((g) => [g.id, g]));
          parsed.groups.forEach((g) => {
            if (g && g.id && g.name) {
              map.set(g.id, {
                id: String(g.id),
                name: String(g.name),
                color: String(g.color || "#4cc2ff")
              });
            }
          });
          groupsCache = Array.from(map.values());
        }

        chrome.storage.local.get(["events"], (res) => {
          const merged = [...(res.events || []), ...importedEvents];
          const cleaned = cleanupExpiredEvents(merged);
          const unique = [];
          const seen = new Set();

          for (const ev of cleaned) {
            if (!ev || !ev.title || !ev.date) continue;
            const cleanTime = ev.time ? String(ev.time).trim() : "";
            const grpId = groupsCache.some((g) => g.id === ev.groupId)
              ? ev.groupId
              : groupsCache[0].id;
            const cleanNote = typeof ev.note === "string" ? ev.note.trim() : "";
            const key = `${ev.title.toLowerCase()}__${ev.date}__${cleanTime}__${grpId}`;
            if (!seen.has(key)) {
              seen.add(key);
              unique.push({
                title: String(ev.title).trim(),
                date: String(ev.date).trim(),
                time: cleanTime,
                groupId: grpId,
                note: cleanNote,
                recurringYearly: ev.recurringYearly === true
              });
            }
          }

          unique.sort(compareEventsChronologically);

          chrome.storage.local.set({ groups: groupsCache, events: unique }, () => {
            loadGroupsAndEvents();
            setStatus(`Import réussi (${unique.length} événements actifs).`, "#2ecc71");
          });
        });
      } catch (err) {
        setStatus("Import invalide : " + err.message, "#ff6b6b");
      } finally {
        fileInput.value = "";
      }
    };
    reader.readAsText(file);
  });
}

document.getElementById("addBtn")?.addEventListener("click", () => {
  const inputEl = document.getElementById("promptInput");
  const groupSelect = document.getElementById("addGroupSelect");
  const yearlyCheckbox = document.getElementById("addYearlyCheckbox");
  const noteInput = document.getElementById("addNoteInput");
  if (!inputEl) return;
  const promptText = inputEl.value.trim();
  if (!promptText) return;

  const chosenGroupId =
    (currentGroupFilter !== "all" ? currentGroupFilter : groupSelect?.value) ||
    groupsCache[0]?.id ||
    "general";
  const isYearlyChecked = Boolean(yearlyCheckbox?.checked);
  const sharedNote = (noteInput?.value || "").trim();

  try {
    const actions = parseLocalActions(promptText);
    if (!Array.isArray(actions) || actions.length === 0) {
      throw new Error("Aucun événement détecté.");
    }

    chrome.storage.local.get(["events"], (result) => {
      let currentEvents = cleanupExpiredEvents(result.events || []);
      let addedCount = 0;
      let updatedCount = 0;

      for (const item of actions) {
        const cleanTime = item.time ? String(item.time).trim() : "";
        const grpId = groupsCache.some((g) => g.id === item.groupId)
          ? item.groupId
          : chosenGroupId;
        const isYearly = Boolean(item.recurringYearly || isYearlyChecked);
        const finalNote = (item.note || sharedNote || "").trim();

        const cleanEvent = {
          title: (item.title || "").trim(),
          date: (item.date || "").trim(),
          time: cleanTime,
          groupId: grpId,
          note: finalNote,
          recurringYearly: isYearly
        };

        if (!cleanEvent.title || !cleanEvent.date) continue;

        if (item.action === "update" && item.matchTitle) {
          const needle = item.matchTitle.toLowerCase();
          const idx = currentEvents.findIndex((ev) =>
            ev.title.toLowerCase().includes(needle)
          );

          if (idx !== -1) {
            currentEvents[idx] = {
              ...currentEvents[idx],
              title: cleanEvent.title,
              date: cleanEvent.date,
              time: cleanEvent.time,
              groupId: cleanEvent.groupId,
              note: cleanEvent.note || currentEvents[idx].note || "",
              recurringYearly: cleanEvent.recurringYearly || currentEvents[idx].recurringYearly === true
            };
            updatedCount++;
          } else {
            currentEvents.push(cleanEvent);
            addedCount++;
          }
        } else {
          const exists = currentEvents.some(
            (ev) =>
              ev.title.toLowerCase() === cleanEvent.title.toLowerCase() &&
              ev.date === cleanEvent.date &&
              (ev.time || "") === cleanEvent.time
          );
          if (!exists) {
            currentEvents.push(cleanEvent);
            addedCount++;
          }
        }
      }

      currentEvents = cleanupExpiredEvents(currentEvents);
      currentEvents.sort(compareEventsChronologically);

      chrome.storage.local.set({ events: currentEvents }, () => {
        inputEl.value = "";
        if (noteInput) noteInput.value = "";
        if (yearlyCheckbox) yearlyCheckbox.checked = false;
        allEventsCache = currentEvents;
        renderCalendarGrid();
        renderEventList();
        setStatus(`Ajouté: ${addedCount} | Modifié: ${updatedCount}`, "#2ecc71");
      });
    });
  } catch (err) {
    console.error(err);
    setStatus("Erreur : " + err.message, "#ff6b6b");
  }
});

function formatDateYMD(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getCountdownText(ev) {
  const todayStr = formatDateYMD(new Date());
  const effectiveDate = getNextOccurrenceDate(ev);

  if (!ev.time) {
    if (effectiveDate === todayStr) return "Aujourd'hui (Journée)";
    const dtDay = new Date(`${effectiveDate}T00:00:00`);
    if (Number.isNaN(dtDay.getTime())) return "";
    const diffDays = Math.ceil(
      (dtDay.getTime() - new Date(todayStr + "T00:00:00").getTime()) / 86400000
    );
    if (diffDays === 1) return "Demain";
    if (diffDays > 1) return `Dans ${diffDays} jours`;
    return "";
  }

  const now = new Date();
  const dt = new Date(`${effectiveDate}T${ev.time}:00`);
  if (Number.isNaN(dt.getTime())) return "";

  const diffMs = dt.getTime() - now.getTime();
  if (diffMs <= 0) return "Maintenant";

  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const days = Math.floor(hours / 24);

  if (days === 0 && hours === 0) return `Dans ${Math.max(1, mins)} min`;
  if (days === 0) return `Dans ${hours}h ${mins}min`;
  if (days === 1) return `Demain à ${ev.time}`;
  return `Dans ${days} jours`;
}

function renderCalendarGrid() {
  const year = currentViewDate.getFullYear();
  const month = currentViewDate.getMonth();

  const monthTitle = currentViewDate.toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric"
  });
  const monthLabel = document.getElementById("monthLabel");
  if (monthLabel) monthLabel.textContent = monthTitle;

  const grid = document.getElementById("daysGrid");
  if (!grid) return;
  grid.innerHTML = "";

  const firstDayOfMonth = new Date(year, month, 1);
  const startDayIndex = (firstDayOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();
  const todayStr = formatDateYMD(new Date());

  const dateGroupsMap = {};
  allEventsCache.forEach((ev) => {
    const occDate = getOccurrenceDateForYear(ev, year);
    if (!occDate) return;
    if (!dateGroupsMap[occDate]) dateGroupsMap[occDate] = [];
    const grp = getGroupById(ev.groupId);
    if (!dateGroupsMap[occDate].includes(grp.color)) {
      dateGroupsMap[occDate].push(grp.color);
    }
  });

  for (let i = 0; i < 42; i++) {
    const cell = document.createElement("div");
    cell.className = "day-cell";

    let cellDate;
    if (i < startDayIndex) {
      const dayNum = daysInPrevMonth - startDayIndex + i + 1;
      cellDate = new Date(year, month - 1, dayNum);
      cell.classList.add("other-month");
    } else if (i >= startDayIndex + daysInMonth) {
      const dayNum = i - (startDayIndex + daysInMonth) + 1;
      cellDate = new Date(year, month + 1, dayNum);
      cell.classList.add("other-month");
    } else {
      const dayNum = i - startDayIndex + 1;
      cellDate = new Date(year, month, dayNum);
    }

    const cellDateStr = formatDateYMD(cellDate);
    cell.textContent = cellDate.getDate();

    if (cellDateStr === todayStr) {
      cell.classList.add("today");
    }

    const colors = dateGroupsMap[cellDateStr];
    if (colors && colors.length > 0 && cellDateStr !== todayStr) {
      cell.style.borderColor = colors[0];
      cell.style.borderWidth = "1.5px";
      cell.style.backgroundColor = `${colors[0]}28`;
      cell.style.fontWeight = "600";
    }

    if (selectedDateStr === cellDateStr) {
      cell.classList.add("selected");
    }

    cell.addEventListener("click", () => {
      selectedDateStr = selectedDateStr === cellDateStr ? null : cellDateStr;
      renderCalendarGrid();
      renderEventList();
    });

    grid.appendChild(cell);
  }
}

function buildEventCardElement(ev, grp) {
  const todayStr = formatDateYMD(new Date());
  const isYearly = ev.recurringYearly === true;
  const displayDate = getNextOccurrenceDate(ev);
  const isToday = displayDate === todayStr;
  const isSelectedEvent = selectedDateStr && selectedDateStr === displayDate;
  const countdown = getCountdownText(ev);
  const timePart = ev.time ? ` à ${ev.time}` : "";
  const mmddLabel = ev.date.slice(5);
  const noteText = typeof ev.note === "string" ? ev.note.trim() : "";

  const wrapper = document.createElement("div");

  const div = document.createElement("div");
  div.className = `event ${isToday ? "today-event" : ""} ${isSelectedEvent ? "highlighted-event" : ""}`;
  div.style.borderLeftColor = grp.color;

  const dateLineText = isYearly
    ? `${isToday ? "🔥 Aujourd'hui · " : ""}Chaque année (${mmddLabel}) · Prochain : ${displayDate}${timePart}`
    : `${isToday ? "🔥 Aujourd'hui · " : ""}${ev.date}${timePart}`;

  div.innerHTML = `
    <div style="flex:1; min-width:0;">
      <b>${escapeHtml(ev.title)}</b><br>
      <small style="color:#bbb;">${escapeHtml(dateLineText)}</small><br>
      ${countdown ? `<span class="countdown-tag">${escapeHtml(countdown)}</span>` : ""}
      ${isYearly ? `<span class="yearly-tag">♾️ Chaque année</span>` : ""}
      ${noteText ? `<div class="event-note">📝 ${escapeHtml(noteText)}</div>` : ""}
    </div>
    <div class="event-actions">
      <button class="event-yearly-btn ${isYearly ? "active" : ""}" title="${isYearly ? "Désactiver récurrence annuelle" : "Répéter chaque année le même jour/mois"}">♾️</button>
      <button class="event-edit-btn" title="Modifier">✎</button>
      <button class="event-del-btn" title="Supprimer">×</button>
    </div>
  `;

  div.addEventListener("click", (e) => {
    if (e.target.closest(".event-actions") || e.target.closest(".edit-box")) {
      return;
    }
    jumpToEventDate(ev);
  });

  const groupOptionsHtml = groupsCache
    .map(
      (g) =>
        `<option value="${escapeAttr(g.id)}" ${g.id === grp.id ? "selected" : ""}>${escapeHtml(g.name)}</option>`
    )
    .join("");

  const editBox = document.createElement("div");
  editBox.className = "edit-box";
  editBox.style.display = "none";
  editBox.innerHTML = `
    <div class="edit-row">
      <input type="text" class="edit-input edit-title" value="${escapeAttr(ev.title)}" placeholder="Nom de l'événement">
    </div>
    <div class="edit-row">
      <input type="date" class="edit-input edit-date" value="${escapeAttr(ev.date)}">
      <input type="time" class="edit-input edit-time" value="${escapeAttr(ev.time || "")}" title="Heure (optionnel)">
    </div>
    <div class="edit-row">
      <textarea class="edit-textarea edit-note" placeholder="Note optionnelle (ex: détails, lieu, rappel)...">${escapeHtml(noteText)}</textarea>
    </div>
    <div class="edit-row">
      <select class="edit-select edit-group">${groupOptionsHtml}</select>
      <label class="edit-yearly-label">
        <input type="checkbox" class="edit-yearly" ${isYearly ? "checked" : ""}>
        <span>♾️ Chaque année</span>
      </label>
    </div>
    <div class="edit-row">
      <button type="button" class="edit-save-btn">Enregistrer</button>
      <button type="button" class="edit-cancel-btn">Annuler</button>
    </div>
  `;

  div.querySelector(".event-yearly-btn")?.addEventListener("click", () => {
    const nextYearly = !isYearly;
    const updated = allEventsCache.map((item) => {
      if (
        item.title === ev.title &&
        item.date === ev.date &&
        (item.time || "") === (ev.time || "") &&
        (item.groupId || grp.id) === (ev.groupId || grp.id)
      ) {
        return { ...item, recurringYearly: nextYearly };
      }
      return item;
    });

    chrome.storage.local.set({ events: updated }, () => {
      allEventsCache = updated;
      renderCalendarGrid();
      renderEventList();
      setStatus(
        nextYearly ? "Répétition annuelle activée à vie." : "Répétition annuelle désactivée.",
        "#facc15"
      );
    });
  });

  div.querySelector(".event-edit-btn")?.addEventListener("click", () => {
    editBox.style.display = editBox.style.display === "none" ? "flex" : "none";
  });

  editBox.querySelector(".edit-cancel-btn")?.addEventListener("click", () => {
    editBox.style.display = "none";
  });

  editBox.querySelector(".edit-save-btn")?.addEventListener("click", () => {
    const newTitle = editBox.querySelector(".edit-title")?.value.trim();
    const newDate = editBox.querySelector(".edit-date")?.value.trim();
    const newTime = editBox.querySelector(".edit-time")?.value.trim() || "";
    const newNote = editBox.querySelector(".edit-note")?.value.trim() || "";
    const newGroupId = editBox.querySelector(".edit-group")?.value || grp.id;
    const newYearly = Boolean(editBox.querySelector(".edit-yearly")?.checked);

    if (!newTitle || !newDate) {
      setStatus("Le nom et la date sont obligatoires.", "#ff6b6b");
      return;
    }

    const updated = allEventsCache.map((item) => {
      if (
        item.title === ev.title &&
        item.date === ev.date &&
        (item.time || "") === (ev.time || "") &&
        (item.groupId || grp.id) === (ev.groupId || grp.id)
      ) {
        return {
          ...item,
          title: newTitle,
          date: newDate,
          time: newTime,
          note: newNote,
          groupId: newGroupId,
          recurringYearly: newYearly
        };
      }
      return item;
    });

    const cleaned = cleanupExpiredEvents(updated);
    cleaned.sort(compareEventsChronologically);

    chrome.storage.local.set({ events: cleaned }, () => {
      allEventsCache = cleaned;
      renderCalendarGrid();
      renderEventList();
      setStatus("Événement modifié.", "#2ecc71");
    });
  });

  div.querySelector(".event-del-btn")?.addEventListener("click", () => {
    const updated = allEventsCache.filter(
      (item) =>
        !(
          item.title === ev.title &&
          item.date === ev.date &&
          (item.time || "") === (ev.time || "")
        )
    );
    chrome.storage.local.set({ events: updated }, () => {
      allEventsCache = updated;
      renderCalendarGrid();
      renderEventList();
    });
  });

  wrapper.appendChild(div);
  wrapper.appendChild(editBox);
  return wrapper;
}

function renderEventList() {
  const list = document.getElementById("calendarList");
  const titleEl = document.getElementById("listTitle");
  const showAllBtn = document.getElementById("showAllBtn");
  if (!list) return;

  const viewYear = currentViewDate.getFullYear();
  list.innerHTML = "";

  const displayed = allEventsCache
    .filter((ev) => {
      const grp = getGroupById(ev.groupId);
      const grpMatch = currentGroupFilter === "all" || grp.id === currentGroupFilter;
      const dateMatch =
        !selectedDateStr ||
        ev.date === selectedDateStr ||
        (ev.recurringYearly && getOccurrenceDateForYear(ev, viewYear) === selectedDateStr);
      const noteStr = (ev.note || "").toLowerCase();
      const textMatch =
        !searchQuery ||
        ev.title.toLowerCase().includes(searchQuery) ||
        ev.date.toLowerCase().includes(searchQuery) ||
        noteStr.includes(searchQuery) ||
        grp.name.toLowerCase().includes(searchQuery);
      return grpMatch && dateMatch && textMatch;
    })
    .sort(compareEventsChronologically);

  if (titleEl) {
    titleEl.textContent = selectedDateStr
      ? `Événements du ${selectedDateStr} (${displayed.length})`
      : currentGroupFilter === "all"
      ? `Tous les événements par date (${displayed.length})`
      : `Événements groupés (${displayed.length})`;
  }
  if (showAllBtn) {
    showAllBtn.style.display = selectedDateStr ? "inline" : "none";
  }

  if (displayed.length === 0) {
    list.innerHTML = `<small style="color:#777;">Aucun événement trouvé.</small>`;
    return;
  }

  if (currentGroupFilter === "all") {
    displayed.forEach((ev) => {
      const grp = getGroupById(ev.groupId);
      list.appendChild(buildEventCardElement(ev, grp));
    });
    return;
  }

  const visibleGroups = groupsCache.filter((g) => g.id === currentGroupFilter);

  visibleGroups.forEach((grp) => {
    const items = displayed.filter((ev) => getGroupById(ev.groupId).id === grp.id);
    if (items.length === 0) return;

    const cluster = document.createElement("div");
    cluster.className = "group-cluster";
    cluster.style.borderColor = `${grp.color}55`;

    const header = document.createElement("div");
    header.className = "group-cluster-header";
    header.style.color = grp.color;
    header.innerHTML = `
      <span class="group-badge">
        <span class="group-dot" style="background:${escapeAttr(grp.color)};"></span>
        <span>${escapeHtml(grp.name)} (${items.length})</span>
      </span>
    `;

    cluster.appendChild(header);
    items.forEach((ev) => {
      cluster.appendChild(buildEventCardElement(ev, grp));
    });
    list.appendChild(cluster);
  });
}

function cleanupExpiredEvents(events) {
  const todayStr = formatDateYMD(new Date());
  const now = new Date();

  return (events || []).filter((ev) => {
    if (!ev || !ev.date) return false;
    if (ev.recurringYearly === true) return true;
    if (!ev.time) {
      return ev.date >= todayStr;
    }
    const eventDateTime = new Date(`${ev.date}T${ev.time}:00`);
    if (Number.isNaN(eventDateTime.getTime())) return true;
    return eventDateTime >= now;
  });
}

function parseLocalActions(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*]\s*/, "").trim())
    .filter(Boolean);
  const parsed = [];
  const todayStr = formatDateYMD(new Date());

  const monthMap = {
    jan: 1, janv: 1, janvier: 1,
    fev: 2, fév: 2, fevr: 2, févr: 2, fevrier: 2, février: 2,
    mars: 3, mar: 3,
    avr: 4, avril: 4,
    mai: 5,
    juin: 6,
    juil: 7, juillet: 7,
    aout: 8, août: 8,
    sept: 9, septembre: 9, sep: 9,
    oct: 10, octobre: 10,
    nov: 11, novembre: 11,
    dec: 12, déc: 12, decembre: 12, décembre: 12
  };

  for (const rawLine of lines) {
    let line = rawLine;
    let extractedNote = "";

    const pipeIdx = line.indexOf("|");
    if (pipeIdx !== -1) {
      extractedNote = line.slice(pipeIdx + 1).trim();
      line = line.slice(0, pipeIdx).trim();
    } else {
      const noteMatch = line.match(/\bnote\s*:\s*(.+)$/i);
      if (noteMatch) {
        extractedNote = noteMatch[1].trim();
        line = line.slice(0, noteMatch.index).trim();
      }
    }

    const isReport = /\b(report[ée]|ajourn[ée]|d[ée]plac[ée]|badel|tbadel)\b/i.test(line);
    const isYearlyLine =
      /\b(chaque\s*ann[ée]e|tous\s*les\s*ans|annuel(?:le)?|permanent|fixe|a\s*vie|à\s*vie|toujours)\b/i.test(
        line
      );

    let year = null;
    let month = null;
    let day = null;
    let matchedDateStr = "";

    const textMonthMatch = line.match(
      /(?:^|\s)(\d{1,2})\s+([a-zàéèêëîïôùûüç]{1,10})(?:\s+(\d{2,4}))?(?=\s|$)/i
    );

    if (textMonthMatch) {
      const dCandidate = parseInt(textMonthMatch[1], 10);
      const mToken = textMonthMatch[2].toLowerCase();
      const foundEntry = Object.entries(monthMap).find(([key]) => key.startsWith(mToken));

      if (foundEntry && dCandidate >= 1 && dCandidate <= 31) {
        day = dCandidate;
        month = foundEntry[1];
        matchedDateStr = textMonthMatch[0];

        if (textMonthMatch[3]) {
          year = parseInt(textMonthMatch[3], 10);
          if (year < 100) year += 2000;
        }
      }
    }

    if (!day || !month) {
      const numMatch = line.match(
        /(?:^|\s)(\d{1,2})\s*[\/\-. ]\s*(\d{1,2})(?:\s*[\/\-. ]\s*(\d{2,4}))?(?=\s|$)/
      );
      if (numMatch) {
        day = parseInt(numMatch[1], 10);
        month = parseInt(numMatch[2], 10);
        matchedDateStr = numMatch[0];

        if (numMatch[3]) {
          year = parseInt(numMatch[3], 10);
          if (year < 100) year += 2000;
        }
      }
    }

    let timeStr = "";
    let matchedTimeStr = "";
    const timeMatch = line.match(/(?:\bà\s*)?\b([01]?\d|2[0-3])\s*(?::|h)\s*([0-5]\d)?\b/i);
    if (timeMatch) {
      const hh = String(parseInt(timeMatch[1], 10)).padStart(2, "0");
      const mm = String(timeMatch[2] ? parseInt(timeMatch[2], 10) : 0).padStart(2, "0");
      timeStr = `${hh}:${mm}`;
      matchedTimeStr = timeMatch[0];
    }

    let dateStr = "";
    if (month && day && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      if (!year) {
        const now = new Date();
        year = now.getFullYear();
        const candidateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        if (candidateStr < todayStr) {
          year += 1;
        }
      }
      dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    } else {
      dateStr = todayStr;
    }

    let rawTitle = line;
    if (matchedDateStr) rawTitle = rawTitle.replace(matchedDateStr, " ");
    if (matchedTimeStr) rawTitle = rawTitle.replace(matchedTimeStr, " ");
    rawTitle = rawTitle
      .replace(
        /\b(le|à|report[ée]|ajourn[ée]|d[ée]plac[ée]|badel|tbadel|chaque\s*ann[ée]e|tous\s*les\s*ans|annuel(?:le)?|permanent|fixe|a\s*vie|à\s*vie|toujours)\b/gi,
        " "
      )
      .replace(/\s+/g, " ")
      .trim();

    if (!rawTitle) {
      rawTitle = "Événement";
    }

    parsed.push({
      action: isReport ? "update" : "add",
      matchTitle: isReport ? rawTitle : "",
      title: rawTitle,
      date: dateStr,
      time: timeStr,
      note: extractedNote,
      recurringYearly: isYearlyLine
    });
  }

  return parsed;
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttr(str) {
  return escapeHtml(str).replaceAll("'", "&#39;");
}

function setStatus(msg, color = "#fff") {
  let statusEl = document.getElementById("statusMsg");
  if (!statusEl) {
    const anchor = document.getElementById("addBtn") || document.body.lastElementChild;
    if (!anchor) return;
    statusEl = document.createElement("div");
    statusEl.id = "statusMsg";
    statusEl.style.marginTop = "6px";
    statusEl.style.fontSize = "11px";
    statusEl.style.fontWeight = "600";
    anchor.insertAdjacentElement("afterend", statusEl);
  }
  statusEl.style.color = color;
  statusEl.textContent = msg;
}