import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENCY_TIMEZONE,
  DAILY_AUTOMATION_SCHEDULE,
  isInScheduleWindow,
  getAutomationScheduleView
} from '../daily-automation-schedule.mjs';

const atArt = (hh, mm) => new Date(`2026-12-29T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00-03:00`);

test('Las ventanas que usan navegador NO se solapan en ningún minuto del día', () => {
  const browserSlots = DAILY_AUTOMATION_SCHEDULE.filter(s => s.usesBrowser && !s.continuous);
  assert.ok(browserSlots.length >= 4);
  for (let m = 0; m < 24 * 60; m++) {
    const active = browserSlots.filter(s => s.windows.some(w => m >= w.start && m < w.end));
    assert.ok(
      active.length <= 1,
      `Solapamiento en minuto ${m}: ${active.map(x => x.id).join(', ')}`
    );
  }
});

test('isInScheduleWindow respeta exactamente los bordes de cada ventana en hora de Argentina', () => {
  assert.equal(isInScheduleWindow('daily_stats', atArt(6, 29), AGENCY_TIMEZONE), false);
  assert.equal(isInScheduleWindow('daily_stats', atArt(6, 30), AGENCY_TIMEZONE), true);
  assert.equal(isInScheduleWindow('daily_stats', atArt(7, 30), AGENCY_TIMEZONE), false);

  assert.equal(isInScheduleWindow('daily_avatars', atArt(8, 0), AGENCY_TIMEZONE), true);
  assert.equal(isInScheduleWindow('daily_avatars', atArt(9, 29), AGENCY_TIMEZONE), true);
  assert.equal(isInScheduleWindow('daily_avatars', atArt(9, 30), AGENCY_TIMEZONE), false);

  assert.equal(isInScheduleWindow('factory_reels', atArt(9, 30), AGENCY_TIMEZONE), true);
  assert.equal(isInScheduleWindow('factory_reels', atArt(12, 29), AGENCY_TIMEZONE), true);
  assert.equal(isInScheduleWindow('factory_reels', atArt(12, 30), AGENCY_TIMEZONE), false);

  assert.equal(isInScheduleWindow('ai_carousels', atArt(13, 0), AGENCY_TIMEZONE), true);
  assert.equal(isInScheduleWindow('ai_carousels', atArt(17, 59), AGENCY_TIMEZONE), true);
  assert.equal(isInScheduleWindow('ai_carousels', atArt(18, 0), AGENCY_TIMEZONE), false);

  assert.equal(isInScheduleWindow('prospect_hunter', atArt(18, 30), AGENCY_TIMEZONE), true);
  assert.equal(isInScheduleWindow('prospect_hunter', atArt(20, 59), AGENCY_TIMEZONE), true);
  assert.equal(isInScheduleWindow('prospect_hunter', atArt(21, 0), AGENCY_TIMEZONE), false);

  assert.equal(isInScheduleWindow('continuous_api', atArt(3, 15), AGENCY_TIMEZONE), true);
});

test('getAutomationScheduleView devuelve todos los bloques con etiquetas y estado activeNow', () => {
  const view = getAutomationScheduleView(atArt(10, 0), AGENCY_TIMEZONE);
  assert.equal(view.length, DAILY_AUTOMATION_SCHEDULE.length);
  const reels = view.find(v => v.id === 'factory_reels');
  const avatars = view.find(v => v.id === 'daily_avatars');
  const cont = view.find(v => v.id === 'continuous_api');
  assert.equal(reels.activeNow, true);
  assert.equal(avatars.activeNow, false);
  assert.equal(cont.activeNow, true);
  assert.equal(reels.windowsLabel, '09:30 – 12:30 · 22:00 – 24:00 · 00:00 – 06:15');
});

test('de noche la PC queda libre para reels y avatares, sin pisar los buscadores', () => {
  assert.equal(isInScheduleWindow('factory_reels', atArt(23, 30), AGENCY_TIMEZONE), true);
  assert.equal(isInScheduleWindow('factory_reels', atArt(3, 0), AGENCY_TIMEZONE), true);
  assert.equal(isInScheduleWindow('factory_reels', atArt(6, 15), AGENCY_TIMEZONE), false);
  assert.equal(isInScheduleWindow('factory_reels', atArt(21, 30), AGENCY_TIMEZONE), false);
  assert.equal(isInScheduleWindow('daily_avatars', atArt(21, 30), AGENCY_TIMEZONE), true);
  assert.equal(isInScheduleWindow('prospect_hunter', atArt(21, 30), AGENCY_TIMEZONE), false);
});
