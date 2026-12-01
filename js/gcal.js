// Google Calendar access from the browser (Google Identity Services token
// flow + Calendar REST API). The access token lives in memory only.
(function (global) {
  'use strict';

  const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
  const API = 'https://www.googleapis.com/calendar/v3';
  const TAG = 'Pixel Office';
  let token = '', expires = 0, client = null, gisLoading = null;

  function loadGis() {
    if (global.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    if (gisLoading) return gisLoading;
    gisLoading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.onload = res; s.onerror = () => { gisLoading = null; rej(new Error('โหลด Google Sign-In ไม่ได้ (ออฟไลน์?)')); };
      document.head.appendChild(s);
    });
    return gisLoading;
  }

  const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Bangkok';
  const connected = () => !!token && Date.now() < expires - 60e3;

  // Must be called from a user tap (opens Google's popup).
  async function connect(clientId) {
    if (!clientId) throw new Error('ยังไม่ได้ใส่ Client ID');
    await loadGis();
    return new Promise((res, rej) => {
      client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: (r) => {
          if (r.error) return rej(new Error(r.error_description || r.error));
          token = r.access_token; expires = Date.now() + (Number(r.expires_in) || 3600) * 1000;
          res();
        },
        error_callback: (e) => rej(new Error(e && e.type === 'popup_closed' ? 'ปิดหน้าต่างล็อกอินก่อนเสร็จ' : 'ล็อกอินไม่สำเร็จ')),
      });
      client.requestAccessToken({ prompt: '' });
    });
  }

  function disconnect() {
    if (token && global.google && google.accounts) google.accounts.oauth2.revoke(token, () => {});
    token = ''; expires = 0;
  }

  async function api(method, path, body) {
    if (!connected()) throw new Error('ยังไม่ได้เชื่อม Google หรือหมดเวลา กรุณาเชื่อมต่อใหม่');
    const r = await fetch(API + path, {
      method,
      headers: Object.assign({ Authorization: 'Bearer ' + token }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 204 || r.status === 410) return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || ('Google ตอบกลับ ' + r.status));
    return j;
  }

  const plusDays = (s, n) => { const d = Thai.addDays(Thai.fromIso(s), n); return Thai.iso(d); };
  const plusMin = (date, time, m) => {
    const [h, mi] = time.split(':').map(Number);
    const d = Thai.fromIso(date); d.setHours(h, mi + m, 0, 0);
    return Thai.iso(d) + 'T' + Thai.pad(d.getHours()) + ':' + Thai.pad(d.getMinutes()) + ':00';
  };

  function resource(e) {
    const r = {
      summary: (e.kind === 'due' ? '⏰ เดดไลน์: ' : '📅 ') + e.title,
      description: (e.note ? e.note + '\n\n' : '') + '— บันทึกโดย ' + TAG,
      reminders: { useDefault: false, overrides: (e.remind || []).slice(0, 5).map(m => ({ method: 'popup', minutes: m })) },
      extendedProperties: { private: { poId: e.id } },
    };
    if (e.time) {
      r.start = { dateTime: e.date + 'T' + e.time + ':00', timeZone: tz() };
      r.end = { dateTime: plusMin(e.date, e.time, e.kind === 'due' ? 30 : 60), timeZone: tz() };
    } else {
      r.start = { date: e.date }; r.end = { date: plusDays(e.date, 1) };
    }
    if (e.kind === 'due') r.colorId = '11';
    return r;
  }

  const save = (e) => e.gid
    ? api('PATCH', '/calendars/primary/events/' + encodeURIComponent(e.gid), resource(e))
    : api('POST', '/calendars/primary/events', resource(e));
  const remove = (gid) => api('DELETE', '/calendars/primary/events/' + encodeURIComponent(gid));

  // events from Google between two YYYY-MM-DD dates (inclusive start, exclusive end)
  async function list(from, to) {
    const q = new URLSearchParams({
      timeMin: new Date(Thai.fromIso(from)).toISOString(),
      timeMax: new Date(Thai.fromIso(to)).toISOString(),
      singleEvents: 'true', orderBy: 'startTime', maxResults: '250',
    });
    const j = await api('GET', '/calendars/primary/events?' + q);
    return (j.items || []).filter(it => it.status !== 'cancelled').map(it => {
      const s = it.start || {};
      const dt = s.dateTime ? new Date(s.dateTime) : null;
      return {
        gid: it.id, title: it.summary || '(ไม่มีชื่อ)',
        date: dt ? Thai.iso(dt) : s.date, time: dt ? Thai.pad(dt.getHours()) + ':' + Thai.pad(dt.getMinutes()) : '',
        poId: it.extendedProperties && it.extendedProperties.private && it.extendedProperties.private.poId,
        recurring: !!it.recurringEventId,
      };
    });
  }

  // daily "morning summary" event with a popup at start time
  function morning(existingId, time, appUrl) {
    const today = Thai.iso(new Date());
    const r = {
      summary: '☀️ สรุปงานวันนี้ (' + TAG + ')',
      description: 'เปิดออฟฟิศเพื่อดูนัดและเดดไลน์ของวันนี้\n' + appUrl,
      start: { dateTime: today + 'T' + time + ':00', timeZone: tz() },
      end: { dateTime: plusMin(today, time, 15), timeZone: tz() },
      recurrence: ['RRULE:FREQ=DAILY'],
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] },
      colorId: '5',
    };
    return existingId
      ? api('PATCH', '/calendars/primary/events/' + encodeURIComponent(existingId), r)
      : api('POST', '/calendars/primary/events', r);
  }

  async function whoami() {
    const j = await api('GET', '/calendars/primary');
    return j.id || '';
  }

  global.GCal = { connect, disconnect, connected, save, remove, list, morning, whoami };
})(window);
