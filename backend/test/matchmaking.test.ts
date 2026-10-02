import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { expectSilence, makeUser, startServer, waitFor } from "./helpers";

type Harness = Awaited<ReturnType<typeof startServer>>;

describe("matchmaking", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startServer({ proposalTimeoutMs: 300, rejectCooldownMs: 500 });
  });
  afterEach(() => h.stop());

  it("proposes a match between two compatible users", async () => {
    const a = await h.client();
    const b = await h.client();
    const pa = waitFor(a, "matchProposed");
    const pb = waitFor(b, "matchProposed");
    a.emit("joinQueue", { user: makeUser("A"), filter: "Herhangi Biri" });
    b.emit("joinQueue", { user: makeUser("B"), filter: "Herhangi Biri" });

    const [propA, propB] = await Promise.all([pa, pb]);
    assert.equal(propA.proposedMatchId, propB.proposedMatchId);
    assert.equal(propA.partner.name, "B");
    assert.equal(propB.partner.name, "A");
    assert.equal(propA.isInitiator, true);
    assert.equal(propB.isInitiator, false);
    assert.equal(propA.partnerId, b.id);
    assert.equal(h.server.state.queue.length, 0);
  });

  it("respects the profession filter on both sides", async () => {
    const dev = await h.client();
    const student = await h.client();
    dev.emit("joinQueue", { user: makeUser("Dev", "Software Developer"), filter: "Doctor" });
    student.emit("joinQueue", { user: makeUser("Stu", "Student"), filter: "Herhangi Biri" });
    assert.equal(await expectSilence(dev, "matchProposed"), true);

    const doctor = await h.client();
    const proposed = waitFor(dev, "matchProposed");
    doctor.emit("joinQueue", { user: makeUser("Doc", "Doctor"), filter: "Herhangi Biri" });
    assert.equal((await proposed).partner.name, "Doc");
    assert.equal(h.server.state.queue.length, 1, "the student keeps waiting");
  });

  it("generates unique ids for proposals created in the same tick", async () => {
    const sockets = await Promise.all([1, 2, 3, 4].map(() => h.client()));
    const ids = sockets.map((s) => waitFor(s, "matchProposed"));
    sockets.forEach((s, i) =>
      s.emit("joinQueue", { user: makeUser(`U${i}`), filter: "Herhangi Biri" }),
    );
    const proposals = await Promise.all(ids);
    assert.equal(new Set(proposals.map((p) => p.proposedMatchId)).size, 2);
  });

  it("starts a call when both users approve", async () => {
    const a = await h.client();
    const b = await h.client();
    const proposed = waitFor(a, "matchProposed");
    a.emit("joinQueue", { user: makeUser("A") });
    b.emit("joinQueue", { user: makeUser("B") });
    const { proposedMatchId } = await proposed;

    const partnerApproved = waitFor(b, "partnerApproved");
    a.emit("approveMatch", { proposedMatchId });
    await partnerApproved;

    const approvedA = waitFor(a, "matchApproved");
    const approvedB = waitFor(b, "matchApproved");
    b.emit("approveMatch", { proposedMatchId });
    const [callA, callB] = await Promise.all([approvedA, approvedB]);
    assert.equal(callA.callRoomId, callB.callRoomId);
    assert.match(callA.callRoomId, /^call-/);
    assert.equal(callA.isInitiator, true);
    assert.equal(callB.isInitiator, false);
    assert.equal(h.server.state.calls.size, 1);
    assert.equal(h.server.state.proposals.size, 0);
  });

  it("expires proposals that are not accepted in time", async () => {
    const a = await h.client();
    const b = await h.client();
    a.emit("joinQueue", { user: makeUser("A") });
    b.emit("joinQueue", { user: makeUser("B") });
    const [ra, rb] = await Promise.all([waitFor(a, "matchRejected"), waitFor(b, "matchRejected")]);
    assert.equal(ra.reason, "timeout");
    assert.equal(rb.reason, "timeout");
    assert.equal(h.server.state.proposals.size, 0);
  });

  it("notifies both sides on rejection and does not re-pair them immediately", async () => {
    const a = await h.client();
    const b = await h.client();
    const proposed = waitFor(a, "matchProposed");
    a.emit("joinQueue", { user: makeUser("A") });
    b.emit("joinQueue", { user: makeUser("B") });
    const { proposedMatchId } = await proposed;

    const rejectedB = waitFor(b, "matchRejected");
    a.emit("rejectMatch", { proposedMatchId });
    assert.equal((await rejectedB).reason, "rejected");

    a.emit("joinQueue", { user: makeUser("A") });
    b.emit("joinQueue", { user: makeUser("B") });
    assert.equal(await expectSilence(a, "matchProposed", 200), true);

    const c = await h.client();
    const proposedC = waitFor(c, "matchProposed");
    c.emit("joinQueue", { user: makeUser("C") });
    assert.ok(["A", "B"].includes((await proposedC).partner.name));
  });

  it("tells the partner when the other side disconnects mid-proposal", async () => {
    const a = await h.client();
    const b = await h.client();
    const proposed = waitFor(b, "matchProposed");
    a.emit("joinQueue", { user: makeUser("A") });
    b.emit("joinQueue", { user: makeUser("B") });
    await proposed;

    const rejected = waitFor(b, "matchRejected");
    a.disconnect();
    assert.equal((await rejected).reason, "partnerDisconnected");
    assert.equal(h.server.state.proposals.size, 0);
  });

  it("ignores approvals and rejections from outsiders", async () => {
    const a = await h.client();
    const b = await h.client();
    const outsider = await h.client();
    const proposed = waitFor(a, "matchProposed");
    a.emit("joinQueue", { user: makeUser("A") });
    b.emit("joinQueue", { user: makeUser("B") });
    const { proposedMatchId } = await proposed;

    outsider.emit("rejectMatch", { proposedMatchId });
    outsider.emit("approveMatch", { proposedMatchId });
    assert.equal(await expectSilence(a, "matchRejected", 100), true);
    assert.equal(h.server.state.proposals.size, 1);
  });

  it("removes users who leave the queue", async () => {
    const a = await h.client();
    a.emit("joinQueue", { user: makeUser("A") });
    a.emit("leaveQueue");
    const b = await h.client();
    b.emit("joinQueue", { user: makeUser("B") });
    assert.equal(await expectSilence(b, "matchProposed"), true);
    assert.equal(h.server.state.queue.length, 1);
  });

  it("rejects queue joins without a valid profile", async () => {
    const a = await h.client();
    const error = waitFor(a, "queueError");
    a.emit("joinQueue", { user: { name: "" } });
    assert.ok((await error).message);
    assert.equal(h.server.state.queue.length, 0);
  });
});
