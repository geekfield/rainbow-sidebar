/**
 * Pure Google Calendar helpers for ±6h event window filtering,
 * status tagging (past / now / upcoming), and exact +1d same-time rescheduling.
 */

export const MS_PER_HOUR = 60 * 60 * 1000;

/**
 * Parse a Google Calendar event's start and end into ms timestamps.
 * Supports timed (`dateTime`) and all-day (`date`) events.
 */
export function getEventBoundsMs(event) {
  if (!event || !event.start) return null;

  let startMs = NaN;
  let endMs = NaN;
  let isAllDay = false;

  if (event.start.dateTime) {
    startMs = Date.parse(event.start.dateTime);
    endMs = event.end?.dateTime ? Date.parse(event.end.dateTime) : startMs + MS_PER_HOUR;
  } else if (event.start.date) {
    isAllDay = true;
    const [sy, sm, sd] = event.start.date.split("-").map(Number);
    startMs = new Date(sy, sm - 1, sd, 0, 0, 0, 0).getTime();
    if (event.end?.date) {
      const [ey, em, ed] = event.end.date.split("-").map(Number);
      endMs = new Date(ey, em - 1, ed, 0, 0, 0, 0).getTime();
    } else {
      endMs = startMs + 24 * MS_PER_HOUR;
    }
  }

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
  return { startMs, endMs, isAllDay };
}

/**
 * Return true if the event occurs within [nowMs - windowHours, nowMs + windowHours]
 * (includes past events that ended within 6h ago, currently ongoing events,
 * and upcoming events starting within 6h from now).
 */
export function isEventWithinWindow(event, nowMs = Date.now(), windowHours = 6) {
  if (!event || event.status === "cancelled") return false;
  const bounds = getEventBoundsMs(event);
  if (!bounds) return false;

  const halfMs = windowHours * MS_PER_HOUR;
  const minMs = nowMs - halfMs;
  const maxMs = nowMs + halfMs;

  // Exclude multi-day/all-day events unless we want timed events — keep all-day only if today overlaps
  return bounds.endMs >= minMs && bounds.startMs <= maxMs;
}

/**
 * Classify an event relative to nowMs: "past" | "now" | "upcoming".
 */
export function getEventStatus(event, nowMs = Date.now()) {
  const bounds = getEventBoundsMs(event);
  if (!bounds) return "upcoming";
  if (bounds.endMs < nowMs) return "past";
  if (bounds.startMs <= nowMs && bounds.endMs >= nowMs) return "now";
  return "upcoming";
}

/**
 * Filter and sort events within ±windowHours chronologically.
 */
export function filterEventsWithinWindow(events, nowMs = Date.now(), windowHours = 6) {
  if (!Array.isArray(events)) return [];
  return events
    .filter((ev) => isEventWithinWindow(ev, nowMs, windowHours))
    .map((ev) => {
      const bounds = getEventBoundsMs(ev);
      return {
        ...ev,
        _startMs: bounds.startMs,
        _endMs: bounds.endMs,
        _isAllDay: bounds.isAllDay,
        _status: getEventStatus(ev, nowMs),
      };
    })
    .sort((a, b) => a._startMs - b._startMs);
}

/**
 * Add `days` calendar days to a YYYY-MM-DD string safely (using UTC calendar math).
 */
function addDaysToDateStr(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Shift an ISO dateTime string (e.g. "2026-12-02T14:30:00-05:00" or "...Z")
 * by `days` calendar days while keeping the EXACT same local wall-clock time!
 */
function shiftDateTimeWallClock(isoStr, days) {
  const match = /^(\d{4}-\d{2}-\d{2})(T.+)$/.exec(isoStr);
  if (!match) {
    const ms = Date.parse(isoStr);
    if (!Number.isFinite(ms)) return isoStr;
    return new Date(ms + days * 24 * MS_PER_HOUR).toISOString();
  }
  const [, datePart, timeAndTzPart] = match;
  return `${addDaysToDateStr(datePart, days)}${timeAndTzPart}`;
}

/**
 * Compute the PATCH payload `{ start, end }` to move a Google Calendar event
 * to the next day (or `days` days) at the exact same time.
 */
export function shiftEventByDays(event, days = 1) {
  if (!event?.start) {
    throw new Error("Invalid calendar event: missing start");
  }

  if (event.start.dateTime) {
    const start = {
      ...event.start,
      dateTime: shiftDateTimeWallClock(event.start.dateTime, days),
    };
    const end = event.end?.dateTime
      ? {
          ...event.end,
          dateTime: shiftDateTimeWallClock(event.end.dateTime, days),
        }
      : {
          ...start,
          dateTime: new Date(Date.parse(start.dateTime) + MS_PER_HOUR).toISOString(),
        };
    return { start, end };
  }

  if (event.start.date) {
    const start = {
      ...event.start,
      date: addDaysToDateStr(event.start.date, days),
    };
    const end = event.end?.date
      ? {
          ...event.end,
          date: addDaysToDateStr(event.end.date, days),
        }
      : {
          ...start,
          date: addDaysToDateStr(event.start.date, days + 1),
        };
    return { start, end };
  }

  throw new Error("Unsupported calendar event format");
}

/**
 * Compute query bounds { startMs, endMs } for Google Calendar:
 * - dayOffset === 0: ±windowHours around nowMs (default ±6h)
 * - dayOffset !== 0: full local calendar day (00:00:00.000 -> 23:59:59.999) for today + dayOffset
 */
export function getCalendarQueryRange(nowMs = Date.now(), windowHours = 6, dayOffset = 0) {
  const offset = Math.trunc(Number(dayOffset) || 0);
  if (offset === 0) {
    const halfMs = windowHours * MS_PER_HOUR;
    return {
      startMs: nowMs - halfMs,
      endMs: nowMs + halfMs,
      isFullDay: false,
    };
  }
  const d = new Date(nowMs);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset, 0, 0, 0, 0);
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset, 23, 59, 59, 999);
  return {
    startMs: start.getTime(),
    endMs: end.getTime(),
    isFullDay: true,
  };
}

/**
 * Filter and sort events overlapping [startMs, endMs] chronologically.
 */
export function filterEventsWithinRange(events, startMs, endMs, nowMs = Date.now()) {
  if (!Array.isArray(events)) return [];
  return events
    .filter((ev) => {
      if (!ev || ev.status === "cancelled") return false;
      const bounds = getEventBoundsMs(ev);
      if (!bounds) return false;
      return bounds.endMs >= startMs && bounds.startMs <= endMs;
    })
    .map((ev) => {
      const bounds = getEventBoundsMs(ev);
      return {
        ...ev,
        _startMs: bounds.startMs,
        _endMs: bounds.endMs,
        _isAllDay: bounds.isAllDay,
        _status: getEventStatus(ev, nowMs),
      };
    })
    .sort((a, b) => a._startMs - b._startMs);
}

/**
 * Human header label for the calendar strip ("Calendar · ±6h", "Yesterday", "Tomorrow", "Thu Dec 4").
 */
export function formatCalendarHeaderLabel(nowMs = Date.now(), windowHours = 6, dayOffset = 0) {
  const offset = Math.trunc(Number(dayOffset) || 0);
  if (offset === 0) return `Calendar · ±${windowHours}h`;
  if (offset === -1) return "Yesterday";
  if (offset === 1) return "Tomorrow";
  const d = new Date(nowMs);
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);
  return target.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

/**
 * Format compact event time rounded to the nearest hour for the slim sidebar row:
 * e.g. 2:15 PM -> "2p", 2:45 PM -> "3p", 11:45 AM -> "12p", all-day -> "All day".
 */
export function formatEventTime(event) {
  if (event?._isAllDay || event?.start?.date) return "All day";
  const ms = event?._startMs ?? Date.parse(event?.start?.dateTime || "");
  if (!Number.isFinite(ms)) return "";
  const roundedMs = Math.round(ms / MS_PER_HOUR) * MS_PER_HOUR;
  const d = new Date(roundedMs);
  let h = d.getHours();
  const suffix = h >= 12 ? "p" : "a";
  h = h % 12 || 12;
  return `${h}${suffix}`;
}

/**
 * Extract a 1-click video conference join URL (Google Meet, Zoom, Microsoft Teams, Webex)
 * from a Google Calendar event if present.
 */
export function extractEventJoinUrl(event) {
  if (!event || typeof event !== "object") return "";
  if (typeof event.hangoutLink === "string" && /^https?:\/\//i.test(event.hangoutLink.trim())) {
    return event.hangoutLink.trim();
  }
  const entryPoints = event.conferenceData?.entryPoints;
  if (Array.isArray(entryPoints)) {
    const video = entryPoints.find(
      (ep) => ep?.entryPointType === "video" && typeof ep.uri === "string" && /^https?:\/\//i.test(ep.uri)
    );
    if (video) return video.uri.trim();
    const anyHttp = entryPoints.find((ep) => typeof ep?.uri === "string" && /^https?:\/\//i.test(ep.uri));
    if (anyHttp) return anyHttp.uri.trim();
  }
  const textBlob = `${event.location || ""} ${event.description || ""}`;
  const match =
    /https?:\/\/(?:meet\.google\.com\/[a-z0-9-]+|(?:[a-z0-9-]+\.)?zoom\.us\/[jw]\/[^\s<")]+|teams\.microsoft\.com\/l\/meetup-join\/[^\s<")]+|(?:[a-z0-9-]+\.)?webex\.com\/(?:meet|join)\/[^\s<")]+)/i.exec(
      textBlob
    );
  return match ? match[0] : "";
}
