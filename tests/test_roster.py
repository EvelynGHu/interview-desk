"""Check the shared roster against both the desktop and the offline mobile model."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "skills/interview-desk/scripts"))
import harness


@unittest.skipUnless(shutil.which("node"), "Requires Node for the roster projection")
class Roster(unittest.TestCase):
    def test_actual_contact_and_filters(self):
        log = []

        def record(who, event, **fields):
            log.append(dict(logged=f"2030-01-01T10:{len(log):02}:00+08:00",
                            item=dict(id=who, name=who, event=event, ref="演示", **fields)))

        record("星标", "已加好友")
        record("约好", "时间已约", when="周三下午三点")
        record("等待", "邀约已发")
        record("访纲", "访纲已发")
        record("追访", "准备追访")
        record("回复", "收到回复")
        record("同行", "已联系", role="媒体同行")
        record("等待", "备注", note="后记的备注不改变排序")
        record("草稿", "邀约草拟")
        record("待核", "发送待核", action="邀约")
        record("代转", "已请代转")
        record("暂缓", "同意采访")
        record("已归档", "初访已完成")
        record("已归档", "已完成")
        record("拒绝", "拒访")
        record("暂停", "已加好友")
        record("暂停", "暂停")
        record("误记", "候选")
        record("误记", "初访已完成")
        docs = {"星标": dict(cat="原分类", roster="starred"), "草稿": dict(roster="starred"),
                "暂缓": dict(roster="deferred"), "已归档": dict(roster="starred")}
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / "模拟"
            folder.mkdir()
            harness.save(folder / harness.LOG, log)
            harness.save(folder / harness.TEXT, docs)
            before = harness.run(root, dict(op="state", project="模拟"))
            change = dict(op="undoPhase", project="模拟", id="误记", rev=before["rev"])
            after = harness.run(root, change)
        fixture = dict(before=before["people"], after=after["people"], change=change,
                       log=log, docs=docs)
        script = r"""
const assert = require('node:assert/strict');
global.window = global;
require('./model.js');
require('./roster.js');
const {before,after,change,log,docs} = JSON.parse(require('fs').readFileSync(0,'utf8'));
const snapshot = {v:1,projects:[{project:'模拟',log,docs,card:''}]};
const ids = people => people.map(p=>p.id);
for (const people of [before, deskModel(snapshot,{op:'state'},change.rev).people]) {
  assert.equal(deskRoster.section(people.find(p=>p.id==='误记')), 'contacted');
}
for (const people of [after, deskModel(snapshot,change,change.rev).people]) {
  const original = JSON.stringify(people);
  const rows = deskRoster.buckets(people);
  assert.deepEqual(ids(Object.values(rows).flat()).sort(), ids(people).sort());
  assert.deepEqual(ids(rows.contacted), ['星标','约好','同行','回复','追访','访纲','等待']);
  assert.deepEqual(ids(rows.starred), ['草稿']);
  assert.deepEqual(ids(rows.deferred), ['暂缓']);
  assert.deepEqual(ids(rows.closed), ['已归档','拒绝','暂停']);
  assert.deepEqual(ids(rows.wait), ['代转']);
  assert.deepEqual(ids(rows.todo), ['待核','误记']);
  assert.equal(rows.contacted[0].drafts.cat, '原分类');
  assert.equal(rows.contacted[0].drafts.roster, 'starred');
  const filter = key => ids(deskRoster.filter(people,key));
  assert.deepEqual(filter('contacted'), ids(rows.contacted));
  assert.deepEqual(filter('booked'), ['约好']);
  assert.deepEqual(filter('wait'), ['等待','访纲','代转']);
  assert.deepEqual(filter('ref'), ['同行']);
  assert.deepEqual(filter('starred'), ['星标','草稿','已归档']);
  assert(!filter('todo').includes('暂缓'));
  assert.equal(JSON.stringify(people), original);
}
"""
        subprocess.run(["node", "-e", script], check=True, cwd=ROOT / "mobile/ui",
                       timeout=15, input=json.dumps(fixture).encode())
