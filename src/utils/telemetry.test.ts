import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTurkishNumber,
  evaluateNodeHealth,
  calculateAggregateTelemetry,
  parseAndExecuteCommand,
  NodeData,
} from './telemetry';

test('formatTurkishNumber formats numbers to Turkish locale standard with units', () => {
  // Check decimal and thousands separation
  assert.equal(formatTurkishNumber(1024.5, 'ms'), '1.024,50 ms');
  assert.equal(formatTurkishNumber(4192, 'KB/s', 0), '4.192 KB/s');
  assert.equal(formatTurkishNumber(98.4, '%', 1), '98,4 %');
  assert.equal(formatTurkishNumber(0.005, 's', 3), '0,005 s');
  assert.equal(formatTurkishNumber(1250000), '1.250.000,00');
});

test('evaluateNodeHealth returns correct operational states', () => {
  // Normal state
  assert.equal(evaluateNodeHealth(45, 60, 0), 'ok');
  // Warning state on CPU
  assert.equal(evaluateNodeHealth(76, 50, 0), 'warn');
  // Warning state on errors
  assert.equal(evaluateNodeHealth(30, 40, 4), 'warn');
  // Critical state on high CPU
  assert.equal(evaluateNodeHealth(95, 50, 0), 'bad');
  // Critical state on high error count
  assert.equal(evaluateNodeHealth(40, 40, 12), 'bad');
});

test('calculateAggregateTelemetry computes accurate metrics', () => {
  const dummyNodes: NodeData[] = [
    {
      id: 'NODE-ALPHA',
      name: 'Alpha Primary',
      role: 'İşlem Birimi',
      status: 'ok',
      cpuUsage: 40,
      memUsage: 50,
      latencyMs: 10,
      throughputKb: 1000,
      uptimeSec: 3600,
      lastSync: '12:00:00',
      errorCount: 0,
      ip: '10.0.1.1',
      port: 8080,
    },
    {
      id: 'NODE-BETA',
      name: 'Beta Secondary',
      role: 'Bellek Katmanı',
      status: 'warn',
      cpuUsage: 80,
      memUsage: 70,
      latencyMs: 20,
      throughputKb: 2000,
      uptimeSec: 3600,
      lastSync: '12:00:00',
      errorCount: 4,
      ip: '10.0.1.2',
      port: 8081,
    },
    {
      id: 'NODE-GAMMA',
      name: 'Gamma Gateway',
      role: 'Ağ Geçidi',
      status: 'bad',
      cpuUsage: 96,
      memUsage: 90,
      latencyMs: 30,
      throughputKb: 3000,
      uptimeSec: 3600,
      lastSync: '12:00:00',
      errorCount: 15,
      ip: '10.0.1.3',
      port: 8082,
    },
  ];

  const agg = calculateAggregateTelemetry(dummyNodes);
  assert.equal(agg.totalNodes, 3);
  assert.equal(agg.activeNodes, 1);
  assert.equal(agg.warningNodes, 1);
  assert.equal(agg.criticalNodes, 1);
  assert.equal(agg.avgLatencyMs, 20);
  assert.equal(agg.totalThroughputKb, 6000);
  assert.equal(Math.round(agg.avgCpuPercent), 72);
  assert.equal(agg.avgMemPercent, 70);
  // Health: 100 - (1*30 + 1*12) = 58
  assert.equal(agg.healthIndexPercent, 58);
});

test('parseAndExecuteCommand executes terminal commands properly', () => {
  const dummyNodes: NodeData[] = [
    {
      id: 'NODE-ALPHA',
      name: 'Alpha Primary',
      role: 'İşlem Birimi',
      status: 'ok',
      cpuUsage: 40,
      memUsage: 50,
      latencyMs: 12,
      throughputKb: 1000,
      uptimeSec: 3600,
      lastSync: '12:00:00',
      errorCount: 0,
      ip: '10.0.1.1',
      port: 8080,
    },
  ];

  // yardim
  const helpRes = parseAndExecuteCommand('yardim', dummyNodes);
  assert.equal(helpRes.isError, false);
  assert.ok(helpRes.outputLines.length > 5);

  // ping
  const pingRes = parseAndExecuteCommand('ping NODE-ALPHA', dummyNodes);
  assert.equal(pingRes.isError, false);
  assert.ok(pingRes.outputLines[0].includes('PAKET PROTOKOLÜ BAŞLATILDI'));

  // ping unknown
  const pingFail = parseAndExecuteCommand('ping UNKNOWN-NODE', dummyNodes);
  assert.equal(pingFail.isError, true);

  // temizle
  const clearRes = parseAndExecuteCommand('temizle', dummyNodes);
  assert.equal(clearRes.clearScreen, true);

  // reboot with callback
  let rebootTriggered = false;
  const rebootRes = parseAndExecuteCommand('yeniden-baslat NODE-ALPHA', dummyNodes, (act, id) => {
    if (act === 'reboot' && id === 'NODE-ALPHA') rebootTriggered = true;
  });
  assert.equal(rebootRes.isError, false);
  assert.equal(rebootTriggered, true);
});
