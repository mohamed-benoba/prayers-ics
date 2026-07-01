(() => {
  const CITY = "Tripoli";
  const COUNTRY = "Libya";
  const TIMEZONE = "Africa/Tripoli";
  const DAYS_AHEAD = 7;
  const PRAYERS = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];

  const methodSelect = document.getElementById("method");
  const beforeAllInput = document.getElementById("beforeAll");
  const afterAllInput = document.getElementById("afterAll");
  const customizeToggle = document.getElementById("customizeToggle");
  const perPrayerContainer = document.getElementById("perPrayer");
  const generateBtn = document.getElementById("generateBtn");
  const statusEl = document.getElementById("status");
  const previewCard = document.getElementById("previewCard");
  const previewEl = document.getElementById("preview");
  const todayBtn = document.getElementById("todayBtn");
  const todayStatusEl = document.getElementById("todayStatus");
  const todayResultEl = document.getElementById("todayResult");
  let todayShown = false;

  // Build per-prayer override rows
  for (const prayer of PRAYERS) {
    const row = document.createElement("div");
    row.className = "per-prayer-row";
    row.innerHTML = `
      <span>${prayer}</span>
      <input type="number" min="0" max="180" value="5" data-prayer="${prayer}" data-kind="before">
      <input type="number" min="0" max="180" value="10" data-prayer="${prayer}" data-kind="after">
    `;
    perPrayerContainer.appendChild(row);
  }

  customizeToggle.addEventListener("change", () => {
    perPrayerContainer.classList.toggle("hidden", !customizeToggle.checked);
  });

  function setStatus(message, kind) {
    statusEl.textContent = message;
    statusEl.className = "status" + (kind ? ` ${kind}` : "");
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function formatDMY(date) {
    return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;
  }

  // Returns the offset (in minutes) such that localTime = utcTime + offset,
  // for the given absolute instant `date` as observed in `timeZone`.
  function tzOffsetMinutes(date, timeZone) {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const parts = dtf.formatToParts(date).reduce((acc, p) => {
      acc[p.type] = p.value;
      return acc;
    }, {});
    const asUTC = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second)
    );
    return (asUTC - date.getTime()) / 60000;
  }

  // Converts a "wall clock" date+time in a given IANA timezone into the
  // correct absolute UTC Date instant.
  function zonedTimeToUtc(year, month, day, hour, minute, timeZone) {
    let guess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
    for (let i = 0; i < 2; i++) {
      const offset = tzOffsetMinutes(guess, timeZone);
      guess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0) - offset * 60000);
    }
    return guess;
  }

  function toICSUTC(date) {
    return date.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  }

  function escapeICSText(text) {
    return String(text).replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");
  }

  async function fetchDayTimings(date, method) {
    const dateStr = formatDMY(date);
    const url = `https://api.aladhan.com/v1/timingsByCity/${dateStr}?city=${encodeURIComponent(
      CITY
    )}&country=${encodeURIComponent(COUNTRY)}&method=${method}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Prayer times request failed (${res.status}) for ${dateStr}`);
    }
    const json = await res.json();
    if (json.code !== 200 || !json.data) {
      throw new Error(`Unexpected API response for ${dateStr}`);
    }
    const gDate = json.data.date.gregorian.date; // DD-MM-YYYY
    const [d, m, y] = gDate.split("-").map(Number);
    return { year: y, month: m, day: d, timings: json.data.timings };
  }

  function parseHHMM(value) {
    const match = /^(\d{2}):(\d{2})/.exec(value);
    if (!match) return null;
    return { hour: Number(match[1]), minute: Number(match[2]) };
  }

  function getOffsets() {
    const globalBefore = Number(beforeAllInput.value) || 0;
    const globalAfter = Number(afterAllInput.value) || 0;
    const offsets = {};
    for (const prayer of PRAYERS) {
      offsets[prayer] = { before: globalBefore, after: globalAfter };
    }
    if (customizeToggle.checked) {
      perPrayerContainer.querySelectorAll("input").forEach((input) => {
        const prayer = input.dataset.prayer;
        const kind = input.dataset.kind;
        offsets[prayer][kind] = Number(input.value) || 0;
      });
    }
    return offsets;
  }

  function buildICS(days, offsets) {
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Tripoli Prayer Times ICS Generator//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:Tripoli Prayer Times",
      "X-WR-TIMEZONE:" + TIMEZONE,
    ];
    const dtstamp = toICSUTC(new Date());

    for (const day of days) {
      for (const prayer of PRAYERS) {
        const raw = day.timings[prayer];
        const parsed = parseHHMM(raw);
        if (!parsed) continue;

        const prayerUtc = zonedTimeToUtc(
          day.year,
          day.month,
          day.day,
          parsed.hour,
          parsed.minute,
          TIMEZONE
        );
        const { before, after } = offsets[prayer];
        const start = new Date(prayerUtc.getTime() - before * 60000);
        const end = new Date(prayerUtc.getTime() + after * 60000);
        const uid = `${day.year}${pad(day.month)}${pad(day.day)}-${prayer}@tripoli-prayer-ics`;

        lines.push(
          "BEGIN:VEVENT",
          `UID:${uid}`,
          `DTSTAMP:${dtstamp}`,
          `DTSTART:${toICSUTC(start)}`,
          `DTEND:${toICSUTC(end)}`,
          `SUMMARY:${escapeICSText(prayer + " Prayer")}`,
          `DESCRIPTION:${escapeICSText(
            `${prayer} prayer time in Tripoli, Libya is ${pad(parsed.hour)}:${pad(
              parsed.minute
            )}. Reminder window: ${before} min before to ${after} min after.`
          )}`,
          "END:VEVENT"
        );
      }
    }

    lines.push("END:VCALENDAR");
    return lines.join("\r\n");
  }

  function downloadICS(icsText) {
    const blob = new Blob([icsText], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tripoli-prayer-times-${formatDMY(new Date())}.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function renderPreview(days) {
    const rows = days
      .map((day) => {
        const dateLabel = `${day.year}-${pad(day.month)}-${pad(day.day)}`;
        const cells = PRAYERS.map((p) => {
          const parsed = parseHHMM(day.timings[p]);
          return parsed ? `${pad(parsed.hour)}:${pad(parsed.minute)}` : "-";
        });
        return `<tr><td>${dateLabel}</td>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
      })
      .join("");

    previewEl.innerHTML = `
      <table>
        <thead>
          <tr><th>Date</th>${PRAYERS.map((p) => `<th>${p}</th>`).join("")}</tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
    previewCard.classList.remove("hidden");
  }

  function setTodayStatus(message, kind) {
    todayStatusEl.textContent = message;
    todayStatusEl.className = "status" + (kind ? ` ${kind}` : "");
  }

  async function loadTodayTimings() {
    todayBtn.disabled = true;
    setTodayStatus("Fetching today's prayer times…");
    try {
      const method = methodSelect.value;
      const day = await fetchDayTimings(new Date(), method);
      const items = PRAYERS.map((p) => {
        const parsed = parseHHMM(day.timings[p]);
        const time = parsed ? `${pad(parsed.hour)}:${pad(parsed.minute)}` : "-";
        return `<li><span>${p}</span><strong>${time}</strong></li>`;
      }).join("");
      const methodLabel = methodSelect.options[methodSelect.selectedIndex].text;
      todayResultEl.innerHTML = `
        <p class="today-date">${day.year}-${pad(day.month)}-${pad(day.day)} &middot; ${methodLabel}</p>
        <ul class="today-list">${items}</ul>
      `;
      todayResultEl.classList.remove("hidden");
      setTodayStatus("");
      todayShown = true;
    } catch (err) {
      console.error(err);
      setTodayStatus(err.message || "Could not fetch today's prayer times.", "error");
    } finally {
      todayBtn.disabled = false;
    }
  }

  todayBtn.addEventListener("click", loadTodayTimings);

  methodSelect.addEventListener("change", () => {
    if (todayShown) loadTodayTimings();
  });

  generateBtn.addEventListener("click", async () => {
    generateBtn.disabled = true;
    previewCard.classList.add("hidden");
    setStatus("Fetching prayer times…");

    try {
      const method = methodSelect.value;
      const today = new Date();
      const days = [];
      for (let i = 0; i < DAYS_AHEAD; i++) {
        const date = new Date(today);
        date.setDate(today.getDate() + i);
        days.push(await fetchDayTimings(date, method));
      }

      const offsets = getOffsets();
      const ics = buildICS(days, offsets);
      downloadICS(ics);
      renderPreview(days);
      setStatus("Calendar file downloaded — import it into your calendar app.", "success");
    } catch (err) {
      console.error(err);
      setStatus(err.message || "Something went wrong while generating the calendar.", "error");
    } finally {
      generateBtn.disabled = false;
    }
  });
})();
