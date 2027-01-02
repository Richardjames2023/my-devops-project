import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeInboxConversations,
  resolveInboxSelectedId,
} from "../src/lib/inbox-conversation-state.ts";

const conversation = (id, messageIds, preview = id) => ({
  id,
  preview,
  messages: messageIds.map(messageId => ({ id: messageId })),
});

test("quiet refresh preserves the loaded transcript and merges a new preview once", () => {
  const current = [conversation("A", ["m1", "m2", "m3"], "Previous reply")];
  const refreshed = [conversation("A", ["m3", "m4"], "Newest customer message")];

  const result = mergeInboxConversations(current, refreshed, { quiet: true });

  assert.deepEqual(result[0].messages.map(message => message.id), ["m1", "m2", "m3", "m4"]);
  assert.equal(result[0].preview, "Newest customer message");
});

test("quiet refresh retains conversations loaded from later pages", () => {
  const current = [
    conversation("A", ["a1", "a2"]),
    conversation("B", ["b1", "b2"]),
    conversation("C", ["c1"]),
  ];
  const firstPage = [conversation("A", ["a2", "a3"])];

  const result = mergeInboxConversations(current, firstPage, { quiet: true });

  assert.deepEqual(result.map(item => item.id), ["A", "B", "C"]);
  assert.deepEqual(result[0].messages.map(message => message.id), ["a1", "a2", "a3"]);
  assert.deepEqual(result[1].messages.map(message => message.id), ["b1", "b2"]);
});

test("pagination append preserves existing transcripts and adds only new conversations", () => {
  const current = [
    conversation("A", ["a1", "a2"]),
    conversation("B", ["b1"]),
  ];
  const nextPage = [
    conversation("B", ["b1", "b2"]),
    conversation("C", ["c1"]),
  ];

  const result = mergeInboxConversations(current, nextPage, { append: true });

  assert.deepEqual(result.map(item => item.id), ["A", "B", "C"]);
  assert.deepEqual(result[1].messages.map(message => message.id), ["b1", "b2"]);
});

test("a normal refresh merges transcript history but removes conversations no longer returned", () => {
  const current = [
    conversation("A", ["a1", "a2", "a3"], "Previous agent reply"),
    conversation("B", ["b1"]),
  ];
  const fresh = [
    conversation("A", ["a3", "a4"], "New customer message"),
    conversation("C", ["c1"]),
  ];

  const result = mergeInboxConversations(current, fresh);

  assert.deepEqual(result.map(item => item.id), ["A", "C"]);
  assert.deepEqual(result[0].messages.map(message => message.id), ["a1", "a2", "a3", "a4"]);
  assert.equal(result[0].preview, "New customer message");
});

test("selected conversation remains selected during quiet refresh and pagination", () => {
  assert.equal(resolveInboxSelectedId("older-page-id", ["first-page-id"], { quiet: true }), "older-page-id");
  assert.equal(resolveInboxSelectedId("older-page-id", ["next-page-id"], { append: true }), "older-page-id");
});

test("normal fetch preserves a valid selection without auto-opening the first result", () => {
  assert.equal(resolveInboxSelectedId("A", ["A", "B"]), "A");
  assert.equal(resolveInboxSelectedId("A", ["B"]), null);
  assert.equal(resolveInboxSelectedId(null, ["B"]), null);
  assert.equal(resolveInboxSelectedId(null, []), null);
});
