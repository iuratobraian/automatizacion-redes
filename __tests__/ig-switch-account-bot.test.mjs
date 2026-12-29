import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TESTER_INVITES_TAB_RE,
  ALLOW_BUTTON_RE,
  buildBotOauthUrl,
  matchContinueAsHandle,
  classifyOAuthScreen
} from '../ig-switch-account-bot.mjs';

test('TESTER_INVITES_TAB_RE reconoce "Invitaciones de prueba" y variantes', () => {
  for (const label of [
    'Invitaciones de prueba',
    'Invitación de prueba',
    'Invitaciones de evaluador',
    'Invitaciones de evaluadores',
    'Invitaciones de probador',
    'Tester invites',
    'Tester Invites',
    'Test invites'
  ]) {
    assert.ok(TESTER_INVITES_TAB_RE.test(label), `debería coincidir: ${label}`);
  }
  for (const other of ['Activas', 'Caducadas', 'Eliminadas', 'Eliminar', 'Configuración']) {
    assert.equal(TESTER_INVITES_TAB_RE.test(other), false, `no debería coincidir: ${other}`);
  }
});

test('buildBotOauthUrl quita force_authentication y force_reauth sin tocar los demás parámetros', () => {
  const raw = 'https://www.instagram.com/oauth/authorize?enable_fb_login=0&force_authentication=1&force_reauth=true&client_id=12345&redirect_uri=https%3A%2F%2Fapp.test%2Fapi%2Fagency%2Fmeta%2Fcallback&response_type=code&scope=instagram_business_basic&state=abc.sig';
  const out = new URL(buildBotOauthUrl(raw));
  assert.equal(out.searchParams.has('force_authentication'), false);
  assert.equal(out.searchParams.has('force_reauth'), false);
  assert.equal(out.searchParams.get('enable_fb_login'), '0');
  assert.equal(out.searchParams.get('client_id'), '12345');
  assert.equal(out.searchParams.get('redirect_uri'), 'https://app.test/api/agency/meta/callback');
  assert.equal(out.searchParams.get('response_type'), 'code');
  assert.equal(out.searchParams.get('scope'), 'instagram_business_basic');
  assert.equal(out.searchParams.get('state'), 'abc.sig');
});

test('ALLOW_BUTTON_RE reconoce botones positivos de autorización y rechaza peligrosos', () => {
  for (const label of [
    'Permitir',
    'Allow',
    'Permitir acceso',
    'Allow access',
    'Autorizar',
    'Authorize',
    'Continuar',
    'Continue',
    'Continuar como tradeshare.tucomunidad',
    'Continue as tradeshare.tucomunidad',
    'Aceptar',
    'Accept'
  ]) {
    assert.ok(ALLOW_BUTTON_RE.test(label), `debería coincidir: ${label}`);
  }
  for (const bad of ['Cancelar', 'Cancel', 'No permitir', "Don't allow", 'Eliminar', 'Remove', 'Cambiar de cuenta']) {
    assert.equal(ALLOW_BUTTON_RE.test(bad), false, `no debería coincidir: ${bad}`);
  }
});

test('matchContinueAsHandle extrae correctamente el usuario del botón', () => {
  assert.equal(matchContinueAsHandle('Continuar como tradeshare.tucomunidad'), 'tradeshare.tucomunidad');
  assert.equal(matchContinueAsHandle('Continue as @TradeShare.TuComunidad'), 'tradeshare.tucomunidad');
  assert.equal(matchContinueAsHandle('Permitir'), '');
  assert.equal(matchContinueAsHandle('Continuar'), '');
});

test('classifyOAuthScreen detecta login, errores de rol, aviso de guardar clave y consentimiento', () => {
  assert.equal(classifyOAuthScreen({ url: 'https://www.instagram.com/accounts/login/', body: '' }), 'login');
  assert.equal(classifyOAuthScreen({ url: 'https://www.instagram.com/oauth/authorize', body: '', hasPasswordInput: true }), 'login');
  assert.equal(classifyOAuthScreen({ url: 'https://www.instagram.com/oauth/authorize', body: 'Insufficient Developer Role' }), 'dev_role_error');
  assert.equal(classifyOAuthScreen({ url: 'https://www.instagram.com/oauth/authorize', body: 'Rol de desarrollador insuficiente' }), 'dev_role_error');
  assert.equal(classifyOAuthScreen({ url: 'https://www.instagram.com/oauth/authorize', body: 'Invalid Request: Request parameters are invalid' }), 'invalid_request');
  assert.equal(classifyOAuthScreen({ url: 'https://www.instagram.com/accounts/onetap/', body: '¿Guardar tu información de inicio de sesión?' }), 'save_login_info');
  assert.equal(classifyOAuthScreen({ url: 'https://www.instagram.com/oauth/authorize', body: 'Agency KS Marketing solicita acceso' }), 'consent');
  assert.equal(classifyOAuthScreen({ url: 'https://www.instagram.com/challenge/', body: 'Confirmá tu identidad' }), 'waiting');
});
