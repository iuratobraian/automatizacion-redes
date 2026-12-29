import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTENT_PRODUCTION_MODES,
  normalizeProductionMode,
  defaultProcessingModeFor,
  applyProductionMode
} from '../content-production-modes.mjs';
import { DEFAULT_QUEUE_SETTINGS } from '../content-queue.mjs';

test('DEFAULT_QUEUE_SETTINGS tiene autoPublish habilitado por defecto', () => {
  assert.equal(DEFAULT_QUEUE_SETTINGS.enabled, true);
  assert.equal(DEFAULT_QUEUE_SETTINGS.autoPublish, true);
  assert.equal(DEFAULT_QUEUE_SETTINGS.minScore, 80);
  assert.equal(DEFAULT_QUEUE_SETTINGS.autoApproveScore, 85);
});

test('CONTENT_PRODUCTION_MODES expone exactamente los 3 modos esperados', () => {
  assert.deepEqual(
    Object.keys(CONTENT_PRODUCTION_MODES).sort(),
    ['client_as_is', 'client_to_factory', 'factory_full']
  );
});

test('applyProductionMode(factory_full) activa toda la fábrica orgánica sin tocar material del cliente y preserva memoria', () => {
  const prev = {
    dailyAiCarouselCounts: { date: '2026-12-29', chatgpt: 4, meta: 5 },
    carouselPromptMemory: { topics: ['Tema previo'] },
    storyMemory: { phrases: ['Frase previa'] },
    lastAvatarDailyDate: '2026-12-29',
    lastFactoryReelDate: '2026-12-28',
    metaBlockedUntil: '2026-12-30T03:00:00.000Z'
  };
  const next = applyProductionMode(prev, 'factory_full');
  assert.equal(next.productionMode, 'factory_full');
  assert.equal(next.useClientReelsFolder, false);
  assert.equal(next.autoCarouselsFromFeed, false);
  assert.equal(next.autoAvatarDaily, true);
  assert.equal(next.autoFactoryReels, true);
  assert.equal(next.autoChatgptCarousels, true);
  assert.equal(next.autoDailyStories, true);
  assert.equal(next.autoCloudflareImages, true);
  assert.equal(next.autoCartoonFlow, true);
  // Metadata preservada
  assert.deepEqual(next.dailyAiCarouselCounts, prev.dailyAiCarouselCounts);
  assert.deepEqual(next.carouselPromptMemory, prev.carouselPromptMemory);
  assert.deepEqual(next.storyMemory, prev.storyMemory);
  assert.equal(next.lastAvatarDailyDate, '2026-12-29');
  assert.equal(next.lastFactoryReelDate, '2026-12-28');
  assert.equal(next.metaBlockedUntil, prev.metaBlockedUntil);
  assert.ok(next.updatedAt);
});

test('applyProductionMode(client_as_is) apaga todo lo automático y deja processingMode as_is', () => {
  const next = applyProductionMode({ autoAvatarDaily: true, useClientReelsFolder: true }, 'client_as_is');
  assert.equal(next.productionMode, 'client_as_is');
  assert.equal(next.useClientReelsFolder, false);
  assert.equal(next.autoCarouselsFromFeed, false);
  assert.equal(next.autoDailyStories, false);
  assert.equal(next.autoAvatarDaily, false);
  assert.equal(next.autoChatgptCarousels, false);
  assert.equal(next.autoFactoryReels, false);
  assert.equal(next.autoCloudflareImages, false);
  assert.equal(next.autoCartoonFlow, false);
  assert.equal(defaultProcessingModeFor(next), 'as_is');
});

test('applyProductionMode(client_to_factory) usa material del cliente en fábrica y apaga generación orgánica autónoma', () => {
  const next = applyProductionMode({ autoAvatarDaily: true, autoCartoonFlow: true }, 'client_to_factory');
  assert.equal(next.productionMode, 'client_to_factory');
  assert.equal(next.useClientReelsFolder, true);
  assert.equal(next.autoCarouselsFromFeed, true);
  assert.equal(next.autoDailyStories, false);
  assert.equal(next.autoAvatarDaily, false);
  assert.equal(next.autoChatgptCarousels, false);
  assert.equal(next.autoFactoryReels, false);
  assert.equal(next.autoCloudflareImages, false);
  assert.equal(next.autoCartoonFlow, false);
  assert.equal(defaultProcessingModeFor(next), 'edit');
});

test('normalizeProductionMode infiere correctamente cuando no hay productionMode guardado', () => {
  assert.equal(normalizeProductionMode(null, { useClientReelsFolder: false, autoAvatarDaily: true }), 'factory_full');
  assert.equal(normalizeProductionMode(null, { useClientReelsFolder: true }), 'client_to_factory');
  assert.equal(normalizeProductionMode(null, { useClientReelsFolder: false }), 'client_as_is');
  assert.equal(normalizeProductionMode('invalido', { productionMode: 'factory_full' }), 'factory_full');
});
