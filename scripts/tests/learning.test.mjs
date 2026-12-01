import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, toCsv } from "../lib/csv.mjs";
import { aggregate, criteriaDates, prevMonth } from "../lib/learning.mjs";

test("csv: quotes, embedded commas/newlines, semicolon delimiter, BOM", () => {
  const { header, records } = parseCsv('﻿a,b\n"x, y","line1\nline2"\n');
  assert.deepEqual(header, ["a", "b"]);
  assert.equal(records[0].a, "x, y");
  assert.equal(records[0].b, "line1\nline2");
  assert.equal(parseCsv("Fecha;Alcance\n01/12/2026;300\n").records[0].Alcance, "300");
  assert.equal(parseCsv(toCsv(["q"], [{ q: 'say "hi", ok' }])).records[0].q, 'say "hi", ok');
});

test("criteriaDates reads the dates written in kill/scale criteria", () => {
  assert.deepEqual(criteriaDates("By 18 Dec, if ... by 30 December", "2026-12"), ["2026-12-18", "2026-12-30"]);
  assert.deepEqual(criteriaDates("no date here", "2026-12"), []);
  assert.equal(prevMonth("2027-01"), "2026-12");
});

test("aggregate counts per scope, qualified separately, and respects until", () => {
  const pieces = [
    { piece: "2026-12-01_linkedin", channel: "linkedin", week: 1, week_type: "what_is", cta_types: ["assessment"], persona: "icp", bet_id: "B1" },
    { piece: "2026-12-08_x", channel: "x", week: 2, week_type: "what_could_be", cta_types: ["engagement_only"], persona: "icp", bet_id: "B1" },
  ];
  const posts = { "2026-12-01_linkedin": { metrics: { impressions: 100 } } };
  const events = [
    { date: "2026-12-02", type: "reply", piece: "2026-12-01_linkedin", persona: "icp", qualified: "yes" },
    { date: "2026-12-20", type: "reply", piece: "2026-12-08_x", persona: "none", qualified: "no" },
    { date: "2026-12-05", type: "dm", piece: "", channel: "linkedin", persona: "icp", qualified: "yes" },
  ];
  const m = aggregate({ pieces, events, posts });
  assert.equal(m["total.reply"], 2);
  assert.equal(m["total.reply.qualified"], 1);
  assert.equal(m["bet:B1.pieces_planned"], 2);
  assert.equal(m["bet:B1.pieces_published"], 1);
  assert.equal(m["channel:linkedin.dm.qualified"], 1); // event without a piece still counts for its channel
  assert.equal(m["week_type:what_is.context_impressions"], 100);
  assert.equal(m["responder:icp.reply.qualified"], 1);
  const early = aggregate({ pieces, events, posts }, { until: "2026-12-18" });
  assert.equal(early["total.reply"], 1);
});
