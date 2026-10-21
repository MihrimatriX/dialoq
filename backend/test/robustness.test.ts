import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { makeUser, sleep, startServer, waitFor } from "./helpers";

type Harness = Awaited<ReturnType<typeof startServer>>;

const EVENTS = [
  "joinQueue",
  "leaveQueue",
  "approveMatch",
  "rejectMatch",
  "webrtc-signal",
  "extendCall",
  "sendFriendRequest",
  "acceptFriendRequest",
  "toggleMute",
  "endCall",
  "getVoiceRooms",
  "createVoiceRoom",
  "joinVoiceRoom",
  "leaveVoiceRoom",
  "requestStage",
  "lowerHand",
  "leaveStageSeat",
  "approveHandRaise",
  "room-webrtc-signal",
];

const GARBAGE: unknown[] = [
  undefined,
  null,
  0,
  "string",
  [],
  [1, 2, 3],
  { user: null },
  { user: "Ali" },
  { user: { name: 42 } },
  { roomId: { $ne: 1 } },
  { callRoomId: ["x"], signal: null },
  { proposedMatchId: 1e9 },
];

describe("robustness", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startServer();
  });
  afterEach(() => h.stop());

  it("survives malformed payloads on every event", async () => {
    const s = await h.client();
    for (const event of EVENTS) {
      for (const payload of GARBAGE) {
        s.emit(event, payload);
      }
    }
    await sleep(200);
    const res = await fetch(`${h.url}/status`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).status, "running");

    // ...and still works normally afterwards.
    const a = await h.client();
    const b = await h.client();
    const proposed = waitFor(a, "matchProposed");
    a.emit("joinQueue", { user: makeUser("A") });
    b.emit("joinQueue", { user: makeUser("B") });
    await proposed;
  });

  it("strips oversized and unexpected profile fields", async () => {
    const a = await h.client();
    const b = await h.client();
    const proposed = waitFor(b, "matchProposed");
    a.emit("joinQueue", {
      user: { name: "A".repeat(1000), bio: "B".repeat(10_000), profession: "Student", role: "admin" },
    });
    b.emit("joinQueue", { user: makeUser("B") });
    const { partner } = await proposed;
    assert.equal(partner.name.length, 24);
    assert.equal(partner.bio.length, 160);
    assert.equal("role" in partner, false);
  });

  it("exposes a status endpoint", async () => {
    await h.client();
    const body = await (await fetch(`${h.url}/status`)).json();
    assert.equal(body.connections, 1);
    assert.equal(body.voiceRoomsCount, 3);
    assert.equal(typeof body.uptimeSec, "number");
  });
});
