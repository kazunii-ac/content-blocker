'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

describe('filter conversion safeguards', () => {
  it('does not treat HTML as a valid filter list', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-filter-'));
    const htmlFile = path.join(dir, 'bad.txt');
    fs.writeFileSync(htmlFile, '<!DOCTYPE html><html><body>nope</body></html>');
    const result = spawnSync(
      process.execPath,
      [path.join(__dirname, '..', '..', 'scripts', 'filters.js'), '--file', htmlFile],
      {
        encoding: 'utf8',
        env: Object.assign({}, process.env, { CB_DATA_DIR: dir }),
      }
    );
    const output = result.stderr + result.stdout;
    assert.match(output, /HTML/);
    assert.notEqual(result.status, 0);
    assert.equal(fs.existsSync(path.join(dir, 'converted-rules.json')), false);
  });

  it('keeps existing converted data when a later fetch is invalid', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-filter-keep-'));
    const goodFile = path.join(dir, 'good.txt');
    fs.writeFileSync(goodFile, '##.sponsor-box\nexample.jp###ad-top\n');
    const first = spawnSync(
      process.execPath,
      [path.join(__dirname, '..', '..', 'scripts', 'filters.js'), '--file', goodFile],
      {
        encoding: 'utf8',
        env: Object.assign({}, process.env, { CB_DATA_DIR: dir }),
      }
    );
    assert.equal(first.status, 0);
    const converted = path.join(dir, 'converted-rules.json');
    const before = fs.readFileSync(converted);
    const htmlFile = path.join(dir, 'bad.txt');
    fs.writeFileSync(htmlFile, '<html><body>error</body></html>');
    const second = spawnSync(
      process.execPath,
      [path.join(__dirname, '..', '..', 'scripts', 'filters.js'), '--file', htmlFile],
      {
        encoding: 'utf8',
        env: Object.assign({}, process.env, { CB_DATA_DIR: dir }),
      }
    );
    assert.equal(second.status, 0);
    assert.deepEqual(fs.readFileSync(converted), before);
  });
});
