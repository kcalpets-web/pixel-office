// Google Calendar through the viewer's claude.ai connector (artifact mode).
// Same interface as gcal.js so the app does not care which one it uses.
(function (global) {
  'use strict';
  const SERVER = 'Google Calendar';
  const TAG = 'Pixel Office';
  let mcp = null;

  const call = async (tool, input) => {
    if (!mcp) throw new Error('ยังไม่ได้เชื่อม Google Calendar ของ Claude');
    try {
      const r = await mcp.callTool(SERVER, tool, input);
      return r && r.payload !== undefined ? r.payload : r;
    } catch (e) {
      const why = {
        needs_reauth: 'การเชื่อม Google Calendar หมดอายุ ไปที่ claude.ai → Settings → Connectors แล้วเชื่อมใหม่',
        server_not_connected: 'ยังไม่ได้เพิ่ม Google Calendar ใน claude.ai → Settings → Connectors',
        not_in_manifest: 'ยังไม่ได้อนุญาตให้ออฟฟิศใช้ Google Calendar (ดูเมนูสิทธิ์ของหน้านี้)',
        approval_required: 'ต้องกดอนุญาตให้ออฟฟิศใช้ Google Calendar ก่อน',
        server_unavailable: 'Google Calendar ไม่ตอบชั่วคราว ลองใหม่อีกครั้ง',
      }[e && e.code];
      throw new Error(why || (e && e.message) || 'เรียก Google Calendar ไม่สำเร็จ');
    }
  };

  const plusMin = (date, time, m) => {
    const [h, mi] = time.split(':').map(Number);
    const d = Thai.fromIso(date); d.setHours(h, mi + m, 0, 0);
    return Thai.iso(d) + 'T' + Thai.pad(d.getHours()) + ':' + Thai.pad(d.getMinutes()) + ':00';
  };
  const marker = id => '[po:' + id + ']';

  function body(e) {
    const r = {
      summary: (e.kind === 'due' ? '⏰ เดดไลน์: ' : '📅 ') + e.title,
      description: (e.note ? e.note + '\n\n' : '') + '— บันทึกโดย ' + TAG + ' ' + marker(e.id),
      overrideReminders: (e.remind || []).slice(0, 5).map(m => ({ method: 'popup', minutes: m })),
    };
    if (!r.overrideReminders.length) { delete r.overrideReminders; r.useDefaultReminders = false; }
    if (e.time) { r.startTime = e.date + 'T' + e.time + ':00'; r.endTime = plusMin(e.date, e.time, e.kind === 'due' ? 30 : 60); }
    else { r.allDay = true; r.startTime = e.date + 'T00:00:00'; r.endTime = Thai.iso(Thai.addDays(Thai.fromIso(e.date), 1)) + 'T00:00:00'; }
    if (e.kind === 'due') r.colorId = '11';
    return r;
  }

  const idOf = p => p && (p.id || (p.event && p.event.id));

  async function save(e) {
    if (e.gid) { const p = await call('update_event', Object.assign({ eventId: e.gid }, body(e))); return { id: idOf(p) || e.gid }; }
    const p = await call('create_event', body(e));
    return { id: idOf(p) };
  }
  const remove = gid => call('delete_event', { eventId: gid });

  function mapEvent(it) {
    const s = it.start || {};
    const dt = s.dateTime ? new Date(s.dateTime) : null;
    const m = (it.description || '').match(/\[po:([a-z0-9]+)\]/);
    const en = it.end || {}, edt = en.dateTime ? new Date(en.dateTime) : null;
    return {
      gid: it.id, title: it.summary || '(ไม่มีชื่อ)', description: it.description || '',
      date: dt ? Thai.iso(dt) : s.date, time: dt ? Thai.pad(dt.getHours()) + ':' + Thai.pad(dt.getMinutes()) : '',
      end: edt ? Thai.pad(edt.getHours()) + ':' + Thai.pad(edt.getMinutes()) : '',
      poId: m ? m[1] : '', recurring: !!it.recurringEventId, seriesId: it.recurringEventId || '',
    };
  }

  // from/to: YYYY-MM-DD (to exclusive)
  async function list(from, to) {
    const out = [];
    let pageToken;
    for (let i = 0; i < 8; i++) {
      const input = { startTime: from + 'T00:00:00', endTime: to + 'T00:00:00', orderBy: 'startTime', pageSize: 250 };
      if (pageToken) input.pageToken = pageToken;
      const p = await call('list_events', input) || {};
      (p.events || []).filter(it => it.status !== 'cancelled').forEach(it => out.push(mapEvent(it)));
      pageToken = p.nextPageToken; if (!pageToken) break;
    }
    return out;
  }

  async function morning(existingId, time, appUrl) {
    const today = Thai.iso(new Date());
    const r = {
      summary: '☀️ สรุปงานวันนี้ (' + TAG + ')',
      description: 'เปิดออฟฟิศเพื่อดูนัดและเดดไลน์ของวันนี้\n' + appUrl,
      startTime: today + 'T' + time + ':00', endTime: plusMin(today, time, 15),
      overrideReminders: [{ method: 'popup', minutes: 0 }], colorId: '5',
    };
    if (existingId) { const p = await call('update_event', Object.assign({ eventId: existingId }, r)); return { id: idOf(p) || existingId }; }
    const p = await call('create_event', Object.assign({ recurrenceData: ['RRULE:FREQ=DAILY'] }, r));
    return { id: idOf(p) };
  }

  // raw helpers for the report flow
  const createRaw = input => call('create_event', input).then(p => ({ id: idOf(p) }));
  const updateRaw = (id, input) => call('update_event', Object.assign({ eventId: id }, input));

  global.GCalMCP = {
    viaClaude: true,
    attach(m) { mcp = m; },
    connected: () => !!mcp,
    connect: async () => {}, disconnect() {}, whoami: async () => '',
    save, remove, list, morning, createRaw, updateRaw,
  };
})(window);
