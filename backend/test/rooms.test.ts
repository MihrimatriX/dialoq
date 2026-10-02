import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Socket } from "socket.io-client";
import { expectSilence, makeUser, startServer, waitFor, waitForRoomState } from "./helpers";

type Harness = Awaited<ReturnType<typeof startServer>>;

async function createRoom(socket: Socket, name = "Host") {
  const joined = waitFor(socket, "voiceRoomJoined");
  socket.emit("createVoiceRoom", {
    title: "Test Odası",
    topic: "Teknoloji",
    topicEmoji: "💻",
    user: makeUser(name),
  });
  return joined;
}

async function joinRoom(socket: Socket, roomId: string, name: string) {
  const joined = waitFor(socket, "voiceRoomJoined");
  socket.emit("joinVoiceRoom", { roomId, user: makeUser(name) });
  return joined;
}

describe("voice rooms", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startServer({ maxSpeakers: 3 });
  });
  afterEach(() => h.stop());

  it("lists seed rooms over HTTP", async () => {
    const res = await fetch(`${h.url}/api/rooms`);
    const body = await res.json();
    assert.equal(body.rooms.length, 3);
    assert.ok(body.topics.length > 0);
  });

  it("creator becomes the first speaker (moderator)", async () => {
    const host = await h.client();
    const room = await createRoom(host);
    assert.equal(room.title, "Test Odası");
    assert.equal(room.activeSpeakers.length, 1);
    assert.equal(room.hostId, host.id);
  });

  it("joiners enter as listeners and the list is pushed to everyone", async () => {
    const host = await h.client();
    const lobby = await h.client();
    const room = await createRoom(host);
    const listUpdate = new Promise<any[]>((resolve) => {
      lobby.on("voiceRoomsList", (rooms: any[]) => {
        const r = rooms.find((x) => x.id === room.id);
        if (r && r.totalCount === 2) resolve(rooms);
      });
    });
    const guest = await h.client();
    const joined = await joinRoom(guest, room.id, "Guest");
    assert.equal(joined.listeners.length, 1);
    assert.equal(joined.activeSpeakers.length, 1);
    await listUpdate;
  });

  it("listeners in an empty room can step on stage directly", async () => {
    const guest = await h.client();
    await joinRoom(guest, "room-seed-1", "Guest");
    const onStage = waitForRoomState(guest, (r) => r.activeSpeakers.some((s: any) => s.id === guest.id));
    guest.emit("requestStage", { roomId: "room-seed-1" });
    const room = await onStage;
    assert.equal(room.hostId, guest.id);
  });

  it("raised hands stay in the audience until the moderator approves", async () => {
    const host = await h.client();
    const room = await createRoom(host);
    const guest = await h.client();
    await joinRoom(guest, room.id, "Guest");

    const raised = waitForRoomState(host, (r) => r.handRaises.length === 1);
    guest.emit("requestStage", { roomId: room.id });
    const afterRaise = await raised;
    assert.equal(afterRaise.handRaises[0].id, guest.id);
    assert.equal(afterRaise.listeners.length, 1, "hand raiser is still a listener");
    assert.equal(afterRaise.totalCount, 2);

    // Only the moderator can approve.
    const intruder = await h.client();
    const intruderSeen = waitForRoomState(guest, (r) => r.listeners.length === 2);
    await joinRoom(intruder, room.id, "Intruder");
    await intruderSeen;
    intruder.emit("approveHandRaise", { roomId: room.id, targetId: guest.id });
    assert.equal(await expectSilence(guest, "roomStateUpdated", 150), true);

    const approved = waitForRoomState(guest, (r) => r.activeSpeakers.some((s: any) => s.id === guest.id));
    host.emit("approveHandRaise", { roomId: room.id, targetId: guest.id });
    const afterApprove = await approved;
    assert.equal(afterApprove.handRaises.length, 0);
    assert.equal(afterApprove.activeSpeakers.length, 2);
  });

  it("lets a listener lower their hand", async () => {
    const host = await h.client();
    const room = await createRoom(host);
    const guest = await h.client();
    await joinRoom(guest, room.id, "Guest");
    guest.emit("requestStage", { roomId: room.id });
    await waitForRoomState(guest, (r) => r.handRaises.length === 1);
    const lowered = waitForRoomState(guest, (r) => r.handRaises.length === 0);
    guest.emit("lowerHand", { roomId: room.id });
    await lowered;
  });

  it("does not exceed the stage capacity", async () => {
    const host = await h.client();
    const room = await createRoom(host);
    const guests = await Promise.all([1, 2, 3].map(() => h.client()));
    for (const [i, g] of guests.entries()) {
      await joinRoom(g, room.id, `G${i}`);
      g.emit("requestStage", { roomId: room.id });
    }
    await waitForRoomState(host, (r) => r.handRaises.length === 3);
    for (const g of guests) host.emit("approveHandRaise", { roomId: room.id, targetId: g.id });
    const full = await waitForRoomState(host, (r) => r.activeSpeakers.length === 3);
    await expectSilence(host, "roomStateUpdated", 100);
    assert.equal(h.server.listRooms().find((r) => r.id === room.id)!.activeSpeakers.length, 3);
    assert.equal(full.handRaises.length, 1);
  });

  it("speakers can step down and the next speaker becomes moderator when the host leaves", async () => {
    const host = await h.client();
    const room = await createRoom(host);
    const guest = await h.client();
    await joinRoom(guest, room.id, "Guest");
    guest.emit("requestStage", { roomId: room.id });
    await waitForRoomState(host, (r) => r.handRaises.length === 1);
    host.emit("approveHandRaise", { roomId: room.id, targetId: guest.id });
    await waitForRoomState(guest, (r) => r.activeSpeakers.length === 2);

    const newHost = waitForRoomState(guest, (r) => r.hostId === guest.id);
    host.emit("leaveVoiceRoom", { roomId: room.id });
    await newHost;

    const steppedDown = waitForRoomState(guest, (r) => r.activeSpeakers.length === 0);
    guest.emit("leaveStageSeat", { roomId: room.id });
    const after = await steppedDown;
    assert.equal(after.listeners.length, 1, "nobody is pushed on stage without asking");
  });

  it("creating a room leaves the previous one", async () => {
    const host = await h.client();
    const first = await createRoom(host);
    const other = await h.client();
    await joinRoom(other, first.id, "Other");

    const updated = waitForRoomState(other, (r) => r.activeSpeakers.length === 0);
    await createRoom(host, "Host");
    await updated;
    const rooms = h.server.listRooms();
    const firstNow = rooms.find((r) => r.id === first.id)!;
    assert.ok(!firstNow.activeSpeakers.some((s) => s.id === host.id));
    assert.ok(!firstNow.listeners.some((s) => s.id === host.id));
  });

  it("deletes user rooms when empty but keeps seed rooms", async () => {
    const host = await h.client();
    const room = await createRoom(host);
    await joinRoom(host, "room-seed-2", "Host");
    assert.equal(h.server.state.rooms.has(room.id), false);

    const left = waitFor(host, "voiceRoomLeft");
    host.emit("leaveVoiceRoom", { roomId: "room-seed-2" });
    await left;
    assert.equal(h.server.state.rooms.has("room-seed-2"), true);
  });

  it("cleans up room membership on disconnect", async () => {
    const host = await h.client();
    const room = await createRoom(host);
    const guest = await h.client();
    await joinRoom(guest, room.id, "Guest");
    const updated = waitForRoomState(host, (r) => r.listeners.length === 0);
    guest.disconnect();
    await updated;
  });

  it("reports unknown rooms", async () => {
    const s = await h.client();
    const err = waitFor(s, "voiceRoomError");
    s.emit("joinVoiceRoom", { roomId: "nope", user: makeUser("S") });
    assert.equal((await err).message, "Oda bulunamadı");
  });

  it("relays room signals only between members of the same room", async () => {
    const host = await h.client();
    const room = await createRoom(host);
    const guest = await h.client();
    await joinRoom(guest, room.id, "Guest");
    const outsider = await h.client();
    await joinRoom(outsider, "room-seed-1", "Outsider");

    const relayed = waitFor(guest, "room-webrtc-signal");
    host.emit("room-webrtc-signal", { roomId: room.id, targetId: guest.id, signal: { type: "offer" } });
    assert.equal((await relayed).senderId, host.id);

    host.emit("room-webrtc-signal", { roomId: room.id, targetId: outsider.id, signal: { type: "offer" } });
    outsider.emit("room-webrtc-signal", { roomId: room.id, targetId: guest.id, signal: { type: "offer" } });
    assert.equal(await expectSilence(outsider, "room-webrtc-signal"), true);
    assert.equal(await expectSilence(guest, "room-webrtc-signal"), true);
  });
});
