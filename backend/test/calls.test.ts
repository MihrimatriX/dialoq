import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Socket } from "socket.io-client";
import { expectSilence, makeUser, startServer, waitFor } from "./helpers";

type Harness = Awaited<ReturnType<typeof startServer>>;

async function startCall(h: Harness) {
  const a = await h.client();
  const b = await h.client();
  const proposed = waitFor(a, "matchProposed");
  a.emit("joinQueue", { user: makeUser("A") });
  b.emit("joinQueue", { user: makeUser("B") });
  const { proposedMatchId } = await proposed;
  const approved = waitFor(a, "matchApproved");
  const approvedB = waitFor(b, "matchApproved");
  a.emit("approveMatch", { proposedMatchId });
  b.emit("approveMatch", { proposedMatchId });
  const { callRoomId } = await approved;
  await approvedB;
  return { a, b, callRoomId };
}

describe("1-to-1 calls", () => {
  let h: Harness;
  let a: Socket;
  let b: Socket;
  let callRoomId: string;

  beforeEach(async () => {
    h = await startServer();
    ({ a, b, callRoomId } = await startCall(h));
  });
  afterEach(() => h.stop());

  it("relays WebRTC signals only to the partner", async () => {
    const outsider = await h.client();
    const relayed = waitFor(b, "webrtc-signal");
    a.emit("webrtc-signal", { callRoomId, targetId: outsider.id, signal: { type: "offer", sdp: "x" } });
    const msg = await relayed;
    assert.equal(msg.senderId, a.id);
    assert.deepEqual(msg.signal, { type: "offer", sdp: "x" });
    assert.equal(await expectSilence(outsider, "webrtc-signal"), true);
  });

  it("drops malformed signals and signals from outsiders", async () => {
    const outsider = await h.client();
    a.emit("webrtc-signal", { callRoomId, signal: "not-an-object" });
    outsider.emit("webrtc-signal", { callRoomId, targetId: b.id, signal: { type: "offer" } });
    assert.equal(await expectSilence(b, "webrtc-signal"), true);
  });

  it("confirms friendship once both sides ask, whatever the order", async () => {
    const receivedByB = waitFor(b, "friendRequestReceived");
    a.emit("sendFriendRequest", { callRoomId });
    assert.equal((await receivedByB).user.name, "A");

    const acceptedA = waitFor(a, "friendRequestAccepted");
    const acceptedB = waitFor(b, "friendRequestAccepted");
    // Older clients send both events when accepting; that must be harmless.
    b.emit("acceptFriendRequest", { callRoomId, user: makeUser("B") });
    b.emit("sendFriendRequest", { callRoomId });
    assert.equal((await acceptedA).user.name, "B");
    assert.equal((await acceptedB).user.name, "A");
    assert.equal(await expectSilence(a, "friendRequestReceived"), true);
  });

  it("handles simultaneous friend requests", async () => {
    const acceptedA = waitFor(a, "friendRequestAccepted");
    const acceptedB = waitFor(b, "friendRequestAccepted");
    a.emit("sendFriendRequest", { callRoomId });
    b.emit("sendFriendRequest", { callRoomId });
    assert.equal((await acceptedA).user.name, "B");
    assert.equal((await acceptedB).user.name, "A");
  });

  it("uses the server-side profile, not what the client claims, for friends", async () => {
    a.emit("sendFriendRequest", { callRoomId });
    const accepted = waitFor(a, "friendRequestAccepted");
    b.emit("acceptFriendRequest", { callRoomId, user: makeUser("Impostor") });
    assert.equal((await accepted).user.name, "B");
  });

  it("broadcasts call extensions to both participants", async () => {
    const extA = waitFor(a, "callExtended");
    const extB = waitFor(b, "callExtended");
    b.emit("extendCall", { callRoomId });
    assert.equal((await extA).addedTime, 30);
    assert.equal((await extB).addedTime, 30);
  });

  it("forwards mute state to the partner", async () => {
    const mute = waitFor(b, "partnerMuteState");
    a.emit("toggleMute", { callRoomId, isMuted: true });
    assert.deepEqual(await mute, { isMuted: true });
  });

  it("ends the call for the partner", async () => {
    const ended = waitFor(b, "callEnded");
    a.emit("endCall", { callRoomId });
    await ended;
    assert.equal(h.server.state.calls.size, 0);
  });

  it("ends the call when a participant disconnects", async () => {
    const ended = waitFor(b, "callEnded");
    a.disconnect();
    await ended;
    assert.equal(h.server.state.calls.size, 0);
  });

  it("does not let outsiders end, extend or spy on a call", async () => {
    const outsider = await h.client();
    outsider.emit("endCall", { callRoomId });
    outsider.emit("extendCall", { callRoomId });
    outsider.emit("toggleMute", { callRoomId, isMuted: true });
    outsider.emit("sendFriendRequest", { callRoomId });
    const silent = await Promise.all([
      expectSilence(a, "callEnded"),
      expectSilence(a, "callExtended"),
      expectSilence(a, "partnerMuteState"),
      expectSilence(a, "friendRequestReceived"),
    ]);
    assert.deepEqual(silent, [true, true, true, true]);
    assert.equal(h.server.state.calls.size, 1);
  });

  it("ignores queue joins while the user is in a call", async () => {
    a.emit("joinQueue", { user: makeUser("A") });
    const c = await h.client();
    c.emit("joinQueue", { user: makeUser("C") });
    assert.equal(await expectSilence(c, "matchProposed"), true);
  });
});
