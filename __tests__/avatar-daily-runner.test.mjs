import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  avatarClientReady, avatarDayState, readAvatarLedger, pickAvatarDailyCandidate,
  avatarSlotWanted, canStartAvatarNow, recordAvatarStart, recordAvatarEnd,
  recoverInterruptedAvatarRuns, avatarDailyReport, recordAvatarNoPhoto, avatarPhotoRef
} from '../avatar-daily-runner.mjs';

const MIN = 60_000;
const HOY = '2026-12-29';
const MANANA = '2026-12-30';
const T0 = Date.parse('2026-12-29T12:00:00.000Z');
const dirs = [];

function registro() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'avd-'));
  dirs.push(dir);
  return { dir, filePath: path.join(dir, 'ledger.json') };
}

after(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

const cliente = (over = {}) => ({
  id: 'c1', igHandle: 'cuenta1', businessName: 'Uno',
  autoContentConfig: { autoAvatarDaily: true }, avatarConfig: { photoUrl: 'x.jpg' },
  ...over
});
const fecha = ms => new Date(ms);

test('avatarClientReady: exige autoAvatarDaily, usuario, foto y no estar archivada', () => {
  assert.equal(avatarClientReady(cliente()), true);
  assert.equal(avatarClientReady(cliente({ autoContentConfig: { autoAvatarDaily: false } })), false);
  assert.equal(avatarClientReady(cliente({ igHandle: '' })), false);
  assert.equal(avatarClientReady(cliente({ avatarConfig: {} })), false);
  assert.equal(avatarClientReady(cliente({ archived: true })), false);
});

test('una tanda con videos cuenta como hecha y no deja falla ni tanda en curso', () => {
  const { filePath } = registro();
  recordAvatarStart('c1', { today: HOY, now: fecha(T0), filePath });
  recordAvatarEnd('c1', { got: 1, today: HOY, now: fecha(T0 + 5 * MIN), filePath });
  const st = avatarDayState(readAvatarLedger(filePath), 'c1', HOY);
  assert.equal(st.done, 1);
  assert.equal(st.failures, 0);
  assert.equal(st.running, null);
});

test('una tanda sin videos es falla: espera 20 min antes de volver a elegirla', () => {
  const { filePath } = registro();
  recordAvatarStart('c1', { today: HOY, now: fecha(T0), filePath });
  recordAvatarEnd('c1', { got: 0, code: 1, today: HOY, now: fecha(T0 + 5 * MIN), filePath });
  const st = avatarDayState(readAvatarLedger(filePath), 'c1', HOY);
  assert.equal(st.done, 0);
  assert.equal(st.failures, 1);

  const enEspera = pickAvatarDailyCandidate([cliente()], { today: HOY, now: T0 + 5 * MIN + 10 * MIN, filePath });
  assert.equal(enEspera.client, null);
  assert.equal(enEspera.waiting.Uno, 'esperando-reintento');

  const luego = pickAvatarDailyCandidate([cliente()], { today: HOY, now: T0 + 5 * MIN + 25 * MIN, filePath });
  assert.equal(luego.client.id, 'c1');
});

test('una tanda en curso no se elige; pasados 80 min se da por perdida y se reintenta', () => {
  const { filePath } = registro();
  recordAvatarStart('c1', { today: HOY, now: fecha(T0), filePath });

  const enCurso = pickAvatarDailyCandidate([cliente()], { today: HOY, now: T0 + 10 * MIN, filePath });
  assert.equal(enCurso.client, null);
  assert.equal(enCurso.waiting.Uno, 'en-curso');

  const perdida = pickAvatarDailyCandidate([cliente()], { today: HOY, now: T0 + 80 * MIN, filePath });
  assert.equal(perdida.client.id, 'c1');
});

test('code 3 (límite de Gemini) frena la cuenta unas horas (el límite se restablece) y al día siguiente', () => {
  const { filePath } = registro();
  recordAvatarStart('c1', { today: HOY, now: fecha(T0), filePath });
  recordAvatarEnd('c1', { got: 0, code: 3, today: HOY, now: fecha(T0 + MIN), filePath });

  const enseguida = pickAvatarDailyCandidate([cliente()], { today: HOY, now: T0 + 60 * MIN, filePath });
  assert.equal(enseguida.client, null);
  assert.equal(enseguida.waiting.Uno, 'limite-gemini');

  const masTarde = pickAvatarDailyCandidate([cliente()], { today: HOY, now: T0 + 150 * MIN, filePath });
  assert.equal(masTarde.client?.id, 'c1', 'pasado el tiempo de espera vuelve a probar el mismo día');

  const otroDia = pickAvatarDailyCandidate([cliente()], { today: MANANA, now: T0 + 24 * 60 * MIN, filePath });
  assert.equal(otroDia.client.id, 'c1');
});

test('code 2 (falta sesión) frena la cuenta 3 h', () => {
  const { filePath } = registro();
  recordAvatarStart('c1', { today: HOY, now: fecha(T0), filePath });
  recordAvatarEnd('c1', { got: 0, code: 2, today: HOY, now: fecha(T0 + MIN), filePath });

  const enLogin = pickAvatarDailyCandidate([cliente()], { today: HOY, now: T0 + 60 * MIN, filePath });
  assert.equal(enLogin.client, null);
  assert.equal(enLogin.waiting.Uno, 'falta-sesion');
});

test('5 fallas en el día dejan la cuenta en muchas-fallas', () => {
  const { filePath } = registro();
  for (let i = 0; i < 5; i++) {
    const t = T0 + i * 3 * 60 * MIN;
    recordAvatarStart('c1', { today: HOY, now: fecha(t), filePath });
    recordAvatarEnd('c1', { got: 0, code: 1, today: HOY, now: fecha(t + MIN), filePath });
  }
  const res = pickAvatarDailyCandidate([cliente()], { today: HOY, now: T0 + 30 * 60 * MIN, filePath });
  assert.equal(res.client, null);
  assert.equal(res.waiting.Uno, 'muchas-fallas');
});

test('al completar las tandas del día la cuenta queda cumplida', () => {
  const { filePath } = registro();
  for (let i = 0; i < 3; i++) {
    const t = T0 + i * 30 * MIN;
    recordAvatarStart('c1', { today: HOY, now: fecha(t), filePath });
    recordAvatarEnd('c1', { got: 1, today: HOY, now: fecha(t + MIN), filePath });
  }
  const res = pickAvatarDailyCandidate([cliente()], { today: HOY, now: T0 + 5 * 60 * MIN, filePath, tandasPerDay: 3 });
  assert.equal(res.client, null);
  assert.equal(res.waiting.Uno, 'cumplida');
});

test('con dos cuentas elige la que tiene menos tandas hechas hoy', () => {
  const { filePath } = registro();
  recordAvatarStart('c1', { today: HOY, now: fecha(T0), filePath });
  recordAvatarEnd('c1', { got: 1, today: HOY, now: fecha(T0 + MIN), filePath });
  const dos = cliente({ id: 'c2', igHandle: 'cuenta2', businessName: 'Dos' });
  const res = pickAvatarDailyCandidate([cliente(), dos], { today: HOY, now: T0 + 5 * MIN, filePath });
  assert.equal(res.client.id, 'c2');
});

test('una cuenta con su Chrome ocupado no se elige (chrome-ocupado)', () => {
  const { filePath } = registro();
  const res = pickAvatarDailyCandidate([cliente()], { today: HOY, now: T0, busyIds: new Set(['c1']), filePath });
  assert.equal(res.client, null);
  assert.equal(res.waiting.Uno, 'chrome-ocupado');
});

test('canStartAvatarNow respeta grabación, tope de ventanas y turno del render', () => {
  assert.equal(canStartAvatarNow({ contentJobRunning: true }), false);
  assert.equal(canStartAvatarNow({ activeBrowsers: 5, maxSlots: 5 }), false);
  assert.equal(canStartAvatarNow({ renderTurn: true, activeBrowsers: 0 }), false);
  assert.equal(canStartAvatarNow({ renderTurn: true, activeBrowsers: 2, maxSlots: 5 }), true);
});

test('avatarSlotWanted: pide ventana si hay una cuenta lista, no si todas están cumplidas', () => {
  const { filePath } = registro();
  assert.equal(avatarSlotWanted([cliente()], { today: HOY, now: T0, filePath }), true);

  for (let i = 0; i < 3; i++) {
    const t = T0 + i * 30 * MIN;
    recordAvatarStart('c1', { today: HOY, now: fecha(t), filePath });
    recordAvatarEnd('c1', { got: 1, today: HOY, now: fecha(t + MIN), filePath });
  }
  assert.equal(avatarSlotWanted([cliente()], { today: HOY, now: T0 + 5 * 60 * MIN, filePath }), false);
});

test('recoverInterruptedAvatarRuns: corta la tanda de otro pid sin falla y borra job huérfano con su foto', () => {
  const { dir, filePath } = registro();
  fs.writeFileSync(filePath, JSON.stringify({
    version: 1,
    clients: {
      c1: {
        date: HOY, done: 0, attempts: 1, failures: 0, lastError: '', lastEndAt: '', blocked: '', history: [],
        running: { startedAt: new Date(T0).toISOString(), pid: 999999 }
      }
    }
  }));
  const job = path.join(dir, 'avatar-job-abc.json');
  const foto = path.join(dir, 'ref-abc.jpg');
  const otro = path.join(dir, 'notas.json');
  fs.writeFileSync(foto, 'x');
  fs.writeFileSync(job, JSON.stringify({ photoPath: foto }));
  fs.writeFileSync(otro, '{}');

  const res = recoverInterruptedAvatarRuns({ dataDir: dir, today: HOY, now: fecha(T0 + MIN), filePath });
  assert.deepEqual(res.interrupted, ['c1']);
  assert.equal(res.orphanJobs, 1);

  const st = avatarDayState(readAvatarLedger(filePath), 'c1', HOY);
  assert.equal(st.running, null);
  assert.equal(st.failures, 0);

  assert.equal(fs.existsSync(job), false);
  assert.equal(fs.existsSync(foto), false);
  assert.equal(fs.existsSync(otro), true);
});

test('avatarDailyReport: devuelve texto en español para cada cuenta lista', () => {
  const { filePath } = registro();
  const clientes = [cliente(), cliente({ id: 'c2', igHandle: '', businessName: 'Sin usuario' })];

  const lista = avatarDailyReport(clientes, { today: HOY, now: T0, filePath });
  assert.equal(lista.length, 1);
  assert.equal(lista[0].status, 'lista');
  assert.equal(typeof lista[0].text, 'string');
  assert.equal(lista[0].text, 'lista para la próxima tanda');

  recordAvatarStart('c1', { today: HOY, now: fecha(T0), filePath });
  recordAvatarEnd('c1', { got: 0, code: 1, today: HOY, now: fecha(T0 + MIN), filePath });
  const falla = avatarDailyReport(clientes, { today: HOY, now: T0 + 2 * MIN, filePath });
  assert.equal(falla[0].status, 'esperando-reintento');
  assert.equal(falla[0].text, 'falló, reintenta solo en unos minutos');
});

test('sin foto que se pueda abrir: la cuenta queda pausada (sin falla), también al otro día, y vuelve al cambiar la foto', () => {
  const { filePath } = registro();
  const c = cliente();
  recordAvatarStart('c1', { today: HOY, now: fecha(T0), filePath });
  recordAvatarNoPhoto('c1', { photoRef: avatarPhotoRef(c), today: HOY, now: fecha(T0 + MIN), filePath });
  const st = avatarDayState(readAvatarLedger(filePath), 'c1', HOY);
  assert.equal(st.failures, 0);
  assert.equal(st.running, null);
  assert.equal(pickAvatarDailyCandidate([c], { today: HOY, now: T0 + 2 * MIN, filePath }).client, null);
  assert.equal(pickAvatarDailyCandidate([c], { today: HOY, now: T0 + 11 * 60 * MIN, filePath }).client, null);
  // 12 h después se prueba de nuevo (por si la foto no abrió por un corte)
  assert.equal(pickAvatarDailyCandidate([c], { today: MANANA, now: T0 + 13 * 60 * MIN, filePath }).client?.id, 'c1');
  assert.equal(avatarSlotWanted([c], { today: HOY, now: T0 + 2 * MIN, filePath }), false);
  assert.match(avatarDailyReport([c], { today: HOY, now: T0 + 2 * MIN, filePath })[0].text, /pausado/);
  const nueva = cliente({ avatarConfig: { photoUrl: '/agency-uploads/c1/nueva.jpg' } });
  assert.equal(pickAvatarDailyCandidate([nueva], { today: HOY, now: T0 + 3 * MIN, filePath }).client?.id, 'c1');
});

test('una tanda con videos levanta la pausa por falta de foto', () => {
  const { filePath } = registro();
  recordAvatarNoPhoto('c1', { photoRef: 'vieja.jpg', today: HOY, now: fecha(T0), filePath });
  recordAvatarEnd('c1', { got: 1, today: HOY, now: fecha(T0 + MIN), filePath });
  assert.equal(avatarDayState(readAvatarLedger(filePath), 'c1', HOY).noPhoto, undefined);
});
