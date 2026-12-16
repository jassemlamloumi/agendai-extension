chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("checkCalendarLoop", { periodInMinutes: 1 });
  chrome.storage.local.get(["alertMinutes"], (res) => {
    if (!res.alertMinutes) {
      chrome.storage.local.set({ alertMinutes: 30 });
    }
  });
  runBackgroundTick();
});

chrome.runtime.onStartup.addListener(() => {
  runBackgroundTick();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "checkCalendarLoop") {
    runBackgroundTick();
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.events) {
    updateBadgeOnly(changes.events.newValue || []);
  }
});

function parseEventDateTime(ev) {
  if (!ev || !ev.date) return null;
  const dt = new Date(`${ev.date}T${ev.time || "23:59"}:00`);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function runBackgroundTick() {
  chrome.storage.local.get(["events", "notifiedIds", "alertMinutes"], (result) => {
    const now = new Date();
    const events = result.events || [];
    const alertMinutes = Number(result.alertMinutes || 30);
    let notifiedIds = Array.isArray(result.notifiedIds) ? result.notifiedIds : [];

    // Nettoyage des événements expirés
    const activeEvents = events.filter((ev) => {
      const dt = parseEventDateTime(ev);
      return !dt || dt >= now;
    });

    const activeKeys = new Set(
      activeEvents.map((ev) => `${ev.title}__${ev.date}__${ev.time}`)
    );

    notifiedIds = notifiedIds.filter((id) => {
      const baseKey = id.split("__before_")[0];
      return activeKeys.has(baseKey);
    });

    // Alertes avant match / examen
    const alertWindowMs = alertMinutes * 60 * 1000;

    activeEvents.forEach((ev) => {
      const dt = parseEventDateTime(ev);
      if (!dt) return;

      const diffMs = dt.getTime() - now.getTime();
      const notifId = `${ev.title}__${ev.date}__${ev.time}__before_${alertMinutes}`;

      if (diffMs > 0 && diffMs <= alertWindowMs && !notifiedIds.includes(notifId)) {
        const minsLeft = Math.max(1, Math.round(diffMs / 60000));
        const labelType = ev.category === "examen" ? "📘 Examen" : "⚽ Match";

        chrome.notifications.create(notifId, {
          type: "basic",
          iconUrl: "icon.png",
          title: `${labelType} dans ${minsLeft} min !`,
          message: `${ev.title} (${ev.date} à ${ev.time})`,
          priority: 2
        });

        notifiedIds.push(notifId);
      }
    });

    if (activeEvents.length !== events.length) {
      chrome.storage.local.set({ events: activeEvents });
    }
    chrome.storage.local.set({ notifiedIds });
    updateBadgeOnly(activeEvents);
  });
}

function updateBadgeOnly(events) {
  const now = new Date();
  const in24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const todayStr = `${year}-${month}-${day}`;

  const upcoming24h = (events || []).filter((ev) => {
    const dt = parseEventDateTime(ev);
    return dt && dt >= now && dt <= in24Hours;
  });

  const hasToday = upcoming24h.some((ev) => ev.date === todayStr);

  if (upcoming24h.length > 0) {
    chrome.action.setBadgeText({ text: String(upcoming24h.length) });
    chrome.action.setBadgeBackgroundColor({
      color: hasToday ? "#d93025" : "#4cc2ff"
    });
  } else {
    chrome.action.setBadgeText({ text: "" });
  }
}