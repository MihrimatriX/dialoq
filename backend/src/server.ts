import express from "express";
import http from "http";
import cors from "cors";
import { randomUUID } from "crypto";
import { AddressInfo } from "net";
import { DefaultEventsMap, Server, Socket } from "socket.io";
import {
  ActiveCall,
  ActiveProposal,
  BackendUser,
  Participant,
  ProposalParticipant,
  QueueEntry,
  SocketData,
  Topic,
  UserReport,
  VoiceRoom,
} from "./types";
import { createBucket, DEFAULT_RATE_LIMITS, RateLimits } from "./rateLimit";
import {
  getString,
  getStringList,
  isPlainObject,
  isValidSignal,
  LIMITS,
  Payload,
  sanitizeUser,
} from "./validation";

export const ANY_FILTER = "Herhangi Biri";

export const ROOM_TOPICS: Topic[] = [
  { id: "tech", label: "Teknoloji", emoji: "💻" },
  { id: "career", label: "Kariyer", emoji: "🚀" },
  { id: "design", label: "Tasarım", emoji: "🎨" },
  { id: "life", label: "Yaşam", emoji: "🌿" },
  { id: "fun", label: "Eğlence", emoji: "🎉" },
  { id: "startup", label: "Girişimcilik", emoji: "💡" },
];

const SEED_ROOMS = [
  { title: "Yazılımcılar Sohbeti", topic: "Teknoloji", topicEmoji: "💻" },
  { title: "Freelance Hayatı", topic: "Kariyer", topicEmoji: "🚀" },
  { title: "Tasarım Dünyası", topic: "Tasarım", topicEmoji: "🎨" },
];

const SEED_HOST: BackendUser = {
  name: "Dialoq Bot",
  avatar: "🤖",
  profession: "Moderatör",
  bio: "",
};

type Logger = Pick<Console, "log" | "warn" | "error">;
type AppServer = Server<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;
type AppSocket = Socket<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;

export interface DialoqServerOptions {
  /** How long both users have to accept a proposed match. */
  proposalTimeoutMs?: number;
  /** Seconds added by "+30 sn". */
  callExtensionSec?: number;
  /** Stage capacity of a voice room. */
  maxSpeakers?: number;
  /** After an explicit rejection the same two sockets are not re-matched for this long. */
  rejectCooldownMs?: number;
  /** Debounce for pushing the room list to every connected client. */
  roomsBroadcastDelayMs?: number;
  seedRooms?: boolean;
  /** Per-connection message limits; anything over the limit is dropped. */
  rateLimits?: Partial<RateLimits>;
  /** Browser origins allowed to connect. Native apps are not affected by CORS. */
  corsOrigin?: string | string[];
  /** Called once per call when a participant reports the other one. */
  onReport?: (report: UserReport) => void;
  logger?: Logger;
}

export type VadidenServerOptions = DialoqServerOptions;

export function createDialoqServer(options: DialoqServerOptions = {}) {
  const opts = {
    proposalTimeoutMs: options.proposalTimeoutMs ?? 10_000,
    callExtensionSec: options.callExtensionSec ?? 30,
    maxSpeakers: options.maxSpeakers ?? 8,
    rejectCooldownMs: options.rejectCooldownMs ?? 60_000,
    roomsBroadcastDelayMs: options.roomsBroadcastDelayMs ?? 200,
    seedRooms: options.seedRooms ?? true,
    rateLimits: { ...DEFAULT_RATE_LIMITS, ...options.rateLimits },
    corsOrigin: options.corsOrigin ?? "*",
  };
  const logger: Logger = options.logger ?? console;
  const startedAt = Date.now();

  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: opts.corsOrigin }));

  const httpServer = http.createServer(app);
  const io: AppServer = new Server(httpServer, {
    cors: { origin: opts.corsOrigin, methods: ["GET", "POST"] },
    // SDP offers are a few KB; nothing legitimate comes close to this.
    maxHttpBufferSize: 100_000,
  });

  const state = {
    queue: [] as QueueEntry[],
    proposals: new Map<string, ActiveProposal>(),
    calls: new Map<string, ActiveCall>(),
    rooms: new Map<string, VoiceRoom>(),
    /** Pairs on cooldown after a rejection, with the timer that ends it. */
    rejections: new Map<string, NodeJS.Timeout>(),
  };

  let roomsBroadcastTimer: NodeJS.Timeout | null = null;

  const getSocket = (socketId: string): AppSocket | undefined =>
    io.sockets.sockets.get(socketId);

  // ---------------------------------------------------------------------------
  // Matchmaking
  // ---------------------------------------------------------------------------

  /** Stable across reconnects when the client sent an id. */
  const identity = (p: Participant) => p.user.id ?? p.socketId;
  const pairKey = (a: Participant, b: Participant) => [identity(a), identity(b)].sort().join("|");

  function startRejectCooldown(a: Participant, b: Participant) {
    const key = pairKey(a, b);
    clearTimeout(state.rejections.get(key));
    state.rejections.set(
      key,
      setTimeout(() => {
        state.rejections.delete(key);
        // Both may have been waiting in the queue for the cooldown to pass.
        runMatchmaking();
      }, opts.rejectCooldownMs),
    );
  }

  const filterAccepts = (filter: string, profession: string) =>
    filter === ANY_FILTER || filter === profession;

  function removeFromQueue(socketId: string) {
    state.queue = state.queue.filter((entry) => entry.socketId !== socketId);
  }

  function runMatchmaking() {
    for (let i = 0; i < state.queue.length; i++) {
      const a = state.queue[i];
      for (let j = i + 1; j < state.queue.length; j++) {
        const b = state.queue[j];
        const compatible =
          identity(a) !== identity(b) &&
          !a.blockedIds.has(identity(b)) &&
          !b.blockedIds.has(identity(a)) &&
          filterAccepts(a.filter, b.user.profession) &&
          filterAccepts(b.filter, a.user.profession);
        if (!compatible || state.rejections.has(pairKey(a, b))) continue;
        state.queue.splice(j, 1);
        state.queue.splice(i, 1);
        proposeMatch(a, b);
        i--;
        break;
      }
    }
  }

  function proposeMatch(a: QueueEntry, b: QueueEntry) {
    const id = `prop-${randomUUID()}`;
    const proposal: ActiveProposal = {
      id,
      user1: { socketId: a.socketId, user: a.user, approved: false },
      user2: { socketId: b.socketId, user: b.user, approved: false },
      timeout: setTimeout(
        () => cancelProposal(id, "timeout"),
        opts.proposalTimeoutMs,
      ),
    };
    state.proposals.set(id, proposal);

    for (const [me, partner, isInitiator] of [
      [proposal.user1, proposal.user2, true],
      [proposal.user2, proposal.user1, false],
    ] as const) {
      const socket = getSocket(me.socketId);
      if (socket) socket.data.proposalId = id;
      io.to(me.socketId).emit("matchProposed", {
        proposedMatchId: id,
        partner: partner.user,
        myId: me.socketId,
        partnerId: partner.socketId,
        isInitiator,
        expiresInMs: opts.proposalTimeoutMs,
      });
    }
    logger.log(`Match proposed: ${a.user.name} ⚔️ ${b.user.name} (${id})`);
  }

  function proposalParticipant(
    proposal: ActiveProposal,
    socketId: string,
  ): ProposalParticipant | null {
    if (proposal.user1.socketId === socketId) return proposal.user1;
    if (proposal.user2.socketId === socketId) return proposal.user2;
    return null;
  }

  function releaseProposal(proposal: ActiveProposal) {
    clearTimeout(proposal.timeout);
    state.proposals.delete(proposal.id);
    for (const p of [proposal.user1, proposal.user2]) {
      const socket = getSocket(p.socketId);
      if (socket?.data.proposalId === proposal.id) socket.data.proposalId = undefined;
    }
  }

  function cancelProposal(
    proposalId: string,
    reason: "timeout" | "rejected" | "partnerDisconnected",
    notify: string[] | null = null,
  ) {
    const proposal = state.proposals.get(proposalId);
    if (!proposal) return;
    releaseProposal(proposal);
    const recipients = notify ?? [proposal.user1.socketId, proposal.user2.socketId];
    for (const socketId of recipients) {
      io.to(socketId).emit("matchRejected", { reason });
    }
    logger.log(`Match proposal ${proposalId} cancelled (${reason})`);
  }

  function startCall(proposal: ActiveProposal) {
    releaseProposal(proposal);

    const call: ActiveCall = {
      id: `call-${randomUUID()}`,
      user1: { socketId: proposal.user1.socketId, user: proposal.user1.user },
      user2: { socketId: proposal.user2.socketId, user: proposal.user2.user },
      friendRequests: new Set(),
      friendshipConfirmed: false,
      startedAt: Date.now(),
    };
    state.calls.set(call.id, call);

    for (const [me, partner, isInitiator] of [
      [call.user1, call.user2, true],
      [call.user2, call.user1, false],
    ] as const) {
      const socket = getSocket(me.socketId);
      if (socket) {
        socket.data.callId = call.id;
        socket.data.reportableCall = { id: call.id, me, partner };
        socket.join(call.id);
      }
      io.to(me.socketId).emit("matchApproved", {
        callRoomId: call.id,
        partner: partner.user,
        myId: me.socketId,
        partnerId: partner.socketId,
        isInitiator,
      });
    }
    logger.log(
      `Call started: ${call.user1.user.name} ❤️ ${call.user2.user.name} (${call.id})`,
    );
  }

  // ---------------------------------------------------------------------------
  // 1-to-1 calls
  // ---------------------------------------------------------------------------

  /** Resolves the call only if the sender is one of its two participants. */
  function callContext(socket: AppSocket, payload: Payload) {
    const call = state.calls.get(getString(payload, "callRoomId", 100));
    if (!call) return null;
    if (call.user1.socketId === socket.id) {
      return { call, me: call.user1, partner: call.user2 };
    }
    if (call.user2.socketId === socket.id) {
      return { call, me: call.user2, partner: call.user1 };
    }
    return null;
  }

  function endCall(call: ActiveCall, endedBy: string) {
    state.calls.delete(call.id);
    for (const p of [call.user1, call.user2]) {
      const socket = getSocket(p.socketId);
      if (socket) {
        socket.leave(call.id);
        if (socket.data.callId === call.id) socket.data.callId = undefined;
      }
      if (p.socketId !== endedBy) io.to(p.socketId).emit("callEnded");
    }
    logger.log(`Call ended: ${call.id}`);
  }

  // ---------------------------------------------------------------------------
  // Voice rooms
  // ---------------------------------------------------------------------------

  function toPublicParticipant(p: Participant) {
    return {
      id: p.socketId,
      userId: p.user.id,
      name: p.user.name,
      avatar: p.user.avatar,
      profession: p.user.profession,
    };
  }

  function serializeRoom(room: VoiceRoom) {
    const handRaises = room.handRaises
      .map((id) => room.listeners.find((l) => l.socketId === id))
      .filter((p): p is Participant => Boolean(p));
    return {
      id: room.id,
      title: room.title,
      topic: room.topic,
      topicEmoji: room.topicEmoji,
      host: room.host,
      hostId: room.speakers[0]?.socketId ?? null,
      activeSpeakers: room.speakers.map(toPublicParticipant),
      listeners: room.listeners.map(toPublicParticipant),
      handRaises: handRaises.map(toPublicParticipant),
      listenersCount: room.listeners.length,
      totalCount: room.speakers.length + room.listeners.length,
      maxSpeakers: opts.maxSpeakers,
      persistent: room.persistent,
      createdAt: room.createdAt,
    };
  }

  function listRooms() {
    return [...state.rooms.values()]
      .map(serializeRoom)
      .sort((a, b) => b.totalCount - a.totalCount || b.createdAt - a.createdAt);
  }

  function scheduleRoomsBroadcast() {
    if (roomsBroadcastTimer) return;
    roomsBroadcastTimer = setTimeout(() => {
      roomsBroadcastTimer = null;
      io.emit("voiceRoomsList", listRooms());
    }, opts.roomsBroadcastDelayMs);
  }

  function broadcastRoomState(room: VoiceRoom) {
    io.to(room.id).emit("roomStateUpdated", serializeRoom(room));
    scheduleRoomsBroadcast();
  }

  const isSpeaker = (room: VoiceRoom, socketId: string) =>
    room.speakers.some((s) => s.socketId === socketId);
  const isListener = (room: VoiceRoom, socketId: string) =>
    room.listeners.some((l) => l.socketId === socketId);
  const isMember = (room: VoiceRoom, socketId: string) =>
    isSpeaker(room, socketId) || isListener(room, socketId);

  /**
   * The room the socket is currently in. If the payload names a different
   * room the request is stale or forged and is ignored.
   */
  function currentRoom(socket: AppSocket, payload: Payload): VoiceRoom | null {
    const roomId = socket.data.voiceRoomId;
    if (!roomId) return null;
    const requested = getString(payload, "roomId", 100);
    if (requested && requested !== roomId) return null;
    const room = state.rooms.get(roomId);
    return room && isMember(room, socket.id) ? room : null;
  }

  /** The sender's current room, only if they are its moderator (first speaker). */
  function moderatedRoom(socket: AppSocket, payload: Payload): VoiceRoom | null {
    const room = currentRoom(socket, payload);
    return room?.speakers[0]?.socketId === socket.id ? room : null;
  }

  function leaveCurrentRoom(socket: AppSocket) {
    const roomId = socket.data.voiceRoomId;
    if (!roomId) return;
    socket.data.voiceRoomId = undefined;
    socket.leave(roomId);

    const room = state.rooms.get(roomId);
    if (!room) return;
    room.speakers = room.speakers.filter((s) => s.socketId !== socket.id);
    room.listeners = room.listeners.filter((l) => l.socketId !== socket.id);
    room.handRaises = room.handRaises.filter((id) => id !== socket.id);

    const isEmpty = room.speakers.length + room.listeners.length === 0;
    if (isEmpty) room.bannedIds.clear();
    if (isEmpty && !room.persistent) {
      state.rooms.delete(roomId);
      scheduleRoomsBroadcast();
      logger.log(`Voice room closed: ${roomId}`);
    } else {
      broadcastRoomState(room);
    }
  }

  function enterRoom(socket: AppSocket, room: VoiceRoom, user: BackendUser, asSpeaker: boolean) {
    if (socket.data.voiceRoomId && socket.data.voiceRoomId !== room.id) {
      leaveCurrentRoom(socket);
    }
    if (!isMember(room, socket.id)) {
      (asSpeaker ? room.speakers : room.listeners).push({ socketId: socket.id, user });
    }
    socket.join(room.id);
    socket.data.voiceRoomId = room.id;
    socket.emit("voiceRoomJoined", serializeRoom(room));
    broadcastRoomState(room);
  }

  function moveSpeakerToListeners(room: VoiceRoom, socketId: string): boolean {
    const index = room.speakers.findIndex((s) => s.socketId === socketId);
    if (index === -1) return false;
    const [participant] = room.speakers.splice(index, 1);
    room.listeners.push(participant);
    return true;
  }

  function moveListenerToStage(room: VoiceRoom, socketId: string): boolean {
    const index = room.listeners.findIndex((l) => l.socketId === socketId);
    if (index === -1 || room.speakers.length >= opts.maxSpeakers) return false;
    const [participant] = room.listeners.splice(index, 1);
    room.handRaises = room.handRaises.filter((id) => id !== socketId);
    room.speakers.push(participant);
    return true;
  }

  if (opts.seedRooms) {
    SEED_ROOMS.forEach((seed, index) => {
      const id = `room-seed-${index + 1}`;
      state.rooms.set(id, {
        id,
        ...seed,
        host: SEED_HOST,
        speakers: [],
        listeners: [],
        handRaises: [],
        bannedIds: new Set(),
        persistent: true,
        createdAt: startedAt,
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Socket handlers
  // ---------------------------------------------------------------------------

  io.on("connection", (socket: AppSocket) => {
    logger.log(`Socket connected: ${socket.id}`);

    const buckets = {
      actions: createBucket(opts.rateLimits.actions),
      signals: createBucket(opts.rateLimits.signals),
      roomCreation: createBucket(opts.rateLimits.roomCreation),
    };
    let rateLimitLogged = false;

    /**
     * Registers a handler that always receives an object payload and can never
     * take the process down: a malformed message is logged and dropped, and so
     * is anything over the connection's rate limit.
     */
    const on = (
      event: string,
      handler: (payload: Payload) => void,
      bucket: "actions" | "signals" = "actions",
    ) => {
      socket.on(event, (raw: unknown) => {
        if (!buckets[bucket].take()) {
          if (!rateLimitLogged) logger.warn(`Rate limit exceeded by ${socket.id} ("${event}")`);
          rateLimitLogged = true;
          return;
        }
        try {
          handler(isPlainObject(raw) ? raw : {});
        } catch (err) {
          logger.error(`Handler "${event}" failed for ${socket.id}:`, err);
        }
      });
    };

    // --- Matchmaking -------------------------------------------------------

    on("joinQueue", (payload) => {
      const user = sanitizeUser(payload.user);
      if (!user) {
        socket.emit("queueError", { message: "Geçersiz profil bilgisi" });
        return;
      }
      if (socket.data.proposalId || socket.data.callId) return;

      const filter = getString(payload, "filter", LIMITS.filter) || ANY_FILTER;
      removeFromQueue(socket.id);
      const blockedIds = new Set(
        getStringList(payload, "blockedIds", LIMITS.blockedIds, LIMITS.id),
      );
      state.queue.push({ socketId: socket.id, user, filter, blockedIds, joinedAt: Date.now() });
      logger.log(
        `Queue join: ${user.name} (${user.profession}) seeking [${filter}]. Queue: ${state.queue.length}`,
      );
      runMatchmaking();
    });

    on("leaveQueue", () => {
      removeFromQueue(socket.id);
    });

    on("approveMatch", (payload) => {
      const proposal = state.proposals.get(getString(payload, "proposedMatchId", 100));
      if (!proposal) return;
      const me = proposalParticipant(proposal, socket.id);
      if (!me) return;
      me.approved = true;
      if (proposal.user1.approved && proposal.user2.approved) {
        startCall(proposal);
      } else {
        const partner = me === proposal.user1 ? proposal.user2 : proposal.user1;
        io.to(partner.socketId).emit("partnerApproved");
      }
    });

    on("rejectMatch", (payload) => {
      const proposal = state.proposals.get(getString(payload, "proposedMatchId", 100));
      if (!proposal || !proposalParticipant(proposal, socket.id)) return;
      startRejectCooldown(proposal.user1, proposal.user2);
      cancelProposal(proposal.id, "rejected");
    });

    // --- 1-to-1 calls --------------------------------------------------------

    on("webrtc-signal", (payload) => {
      const ctx = callContext(socket, payload);
      if (!ctx || !isValidSignal(payload.signal)) return;
      io.to(ctx.partner.socketId).emit("webrtc-signal", {
        senderId: socket.id,
        signal: payload.signal,
      });
    }, "signals");

    on("extendCall", (payload) => {
      const ctx = callContext(socket, payload);
      if (!ctx) return;
      io.to(ctx.call.id).emit("callExtended", {
        addedTime: opts.callExtensionSec,
        by: socket.id,
      });
    });

    // Both events mean "I want to be friends"; the server confirms once both
    // sides have asked, so simultaneous taps and accept/request orderings all
    // end in the same state on both phones.
    const handleFriendRequest = (payload: Payload) => {
      const ctx = callContext(socket, payload);
      if (!ctx || ctx.call.friendshipConfirmed) return;
      const { call, me, partner } = ctx;
      call.friendRequests.add(me.socketId);
      if (call.friendRequests.has(partner.socketId)) {
        call.friendshipConfirmed = true;
        io.to(me.socketId).emit("friendRequestAccepted", { user: partner.user });
        io.to(partner.socketId).emit("friendRequestAccepted", { user: me.user });
      } else {
        io.to(partner.socketId).emit("friendRequestReceived", { user: me.user });
      }
    };
    on("sendFriendRequest", handleFriendRequest);
    on("acceptFriendRequest", handleFriendRequest);

    on("toggleMute", (payload) => {
      const ctx = callContext(socket, payload);
      if (!ctx) return;
      io.to(ctx.partner.socketId).emit("partnerMuteState", {
        isMuted: payload.isMuted === true,
      });
    });

    on("endCall", (payload) => {
      const ctx = callContext(socket, payload);
      if (!ctx) return;
      endCall(ctx.call, socket.id);
    });

    // Works after the call has ended too: the other side may hang up while the
    // user is still confirming the report.
    on("reportUser", (payload) => {
      const call = socket.data.reportableCall;
      if (!call || call.id !== getString(payload, "callRoomId", 100)) return;
      socket.data.reportableCall = undefined;
      logger.warn(`User reported: ${identity(call.partner)} by ${identity(call.me)} (${call.id})`);
      options.onReport?.({
        at: new Date().toISOString(),
        callId: call.id,
        reporter: call.me.user,
        reported: call.partner.user,
      });
    });

    // --- Voice rooms -------------------------------------------------------

    on("getVoiceRooms", () => {
      socket.emit("voiceRoomsList", listRooms());
    });

    on("createVoiceRoom", (payload) => {
      const user = sanitizeUser(payload.user);
      if (!user) {
        socket.emit("voiceRoomError", { message: "Geçersiz profil bilgisi" });
        return;
      }
      if (!buckets.roomCreation.take()) {
        socket.emit("voiceRoomError", {
          message: "Çok sık oda açıyorsun. Biraz bekleyip tekrar dene.",
        });
        return;
      }
      leaveCurrentRoom(socket);

      const room: VoiceRoom = {
        id: `room-${randomUUID()}`,
        title: getString(payload, "title", LIMITS.roomTitle) || `${user.name} odası`,
        topic: getString(payload, "topic", LIMITS.roomTopic) || "Genel",
        topicEmoji: getString(payload, "topicEmoji", LIMITS.roomEmoji) || "🎙️",
        host: user,
        speakers: [],
        listeners: [],
        handRaises: [],
        bannedIds: new Set(),
        persistent: false,
        createdAt: Date.now(),
      };
      state.rooms.set(room.id, room);
      enterRoom(socket, room, user, true);
      logger.log(`Voice room created: ${room.id} by ${user.name}`);
    });

    on("joinVoiceRoom", (payload) => {
      const roomId = getString(payload, "roomId", 100);
      const room = state.rooms.get(roomId);
      if (!room) {
        socket.emit("voiceRoomError", { message: "Oda bulunamadı", roomId });
        return;
      }
      const user = sanitizeUser(payload.user);
      if (!user) {
        socket.emit("voiceRoomError", { message: "Geçersiz profil bilgisi", roomId });
        return;
      }
      if (room.bannedIds.has(identity({ socketId: socket.id, user }))) {
        socket.emit("voiceRoomError", {
          message: "Moderatör seni bu odadan çıkardığı için şu an katılamazsın.",
          roomId,
        });
        return;
      }
      // Everyone enters as a listener: the microphone is only opened after
      // the user explicitly asks to speak.
      enterRoom(socket, room, user, false);
    });

    on("leaveVoiceRoom", (payload) => {
      const requested = getString(payload, "roomId", 100);
      if (requested && requested !== socket.data.voiceRoomId) return;
      leaveCurrentRoom(socket);
      socket.emit("voiceRoomLeft");
    });

    on("requestStage", (payload) => {
      const room = currentRoom(socket, payload);
      if (!room || !isListener(room, socket.id)) return;
      if (room.speakers.length === 0) {
        // Nobody to ask: the first person to step up becomes the moderator.
        moveListenerToStage(room, socket.id);
      } else if (!room.handRaises.includes(socket.id)) {
        room.handRaises.push(socket.id);
      }
      broadcastRoomState(room);
    });

    on("lowerHand", (payload) => {
      const room = currentRoom(socket, payload);
      if (!room || !room.handRaises.includes(socket.id)) return;
      room.handRaises = room.handRaises.filter((id) => id !== socket.id);
      broadcastRoomState(room);
    });

    on("leaveStageSeat", (payload) => {
      const room = currentRoom(socket, payload);
      if (room && moveSpeakerToListeners(room, socket.id)) broadcastRoomState(room);
    });

    on("approveHandRaise", (payload) => {
      const room = moderatedRoom(socket, payload);
      if (!room) return;
      const targetId = getString(payload, "targetId", LIMITS.socketId);
      if (!room.handRaises.includes(targetId)) return;
      if (moveListenerToStage(room, targetId)) broadcastRoomState(room);
    });

    on("removeFromStage", (payload) => {
      const room = moderatedRoom(socket, payload);
      const targetId = getString(payload, "targetId", LIMITS.socketId);
      if (!room || targetId === socket.id) return;
      if (moveSpeakerToListeners(room, targetId)) broadcastRoomState(room);
    });

    on("removeFromRoom", (payload) => {
      const room = moderatedRoom(socket, payload);
      const targetId = getString(payload, "targetId", LIMITS.socketId);
      if (!room || targetId === socket.id) return;
      const target = [...room.speakers, ...room.listeners].find((p) => p.socketId === targetId);
      const targetSocket = getSocket(targetId);
      if (!target || !targetSocket) return;
      room.bannedIds.add(identity(target));
      leaveCurrentRoom(targetSocket);
      targetSocket.emit("voiceRoomError", {
        message: "Moderatör seni odadan çıkardı.",
        roomId: room.id,
      });
      logger.log(`Removed from room ${room.id}: ${identity(target)}`);
    });

    on("room-webrtc-signal", (payload) => {
      const room = currentRoom(socket, payload);
      if (!room || !isValidSignal(payload.signal)) return;
      const targetId = getString(payload, "targetId", LIMITS.socketId);
      if (targetId === socket.id || !isMember(room, targetId)) return;
      io.to(targetId).emit("room-webrtc-signal", {
        senderId: socket.id,
        signal: payload.signal,
      });
    }, "signals");

    // --- Cleanup -------------------------------------------------------------

    socket.on("disconnect", (reason) => {
      try {
        removeFromQueue(socket.id);

        const proposal = socket.data.proposalId
          ? state.proposals.get(socket.data.proposalId)
          : undefined;
        if (proposal) {
          const partner =
            proposal.user1.socketId === socket.id ? proposal.user2 : proposal.user1;
          cancelProposal(proposal.id, "partnerDisconnected", [partner.socketId]);
        }

        const call = socket.data.callId ? state.calls.get(socket.data.callId) : undefined;
        if (call) endCall(call, socket.id);

        leaveCurrentRoom(socket);
      } catch (err) {
        logger.error(`Cleanup failed for ${socket.id}:`, err);
      }
      logger.log(`Socket disconnected: ${socket.id} (${reason})`);
    });
  });

  // ---------------------------------------------------------------------------
  // HTTP endpoints
  // ---------------------------------------------------------------------------

  app.get("/", (_req, res) => {
    res.json({ name: "dialoq-backend", status: "/status", rooms: "/api/rooms" });
  });

  app.get("/status", (_req, res) => {
    res.json({
      status: "running",
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      connections: io.engine.clientsCount,
      queueLength: state.queue.length,
      activeProposalsCount: state.proposals.size,
      activeCallsCount: state.calls.size,
      voiceRoomsCount: state.rooms.size,
    });
  });

  app.get("/api/rooms", (_req, res) => {
    res.json({ rooms: listRooms(), topics: ROOM_TOPICS });
  });

  function listen(port: number, host = "0.0.0.0"): Promise<number> {
    return new Promise((resolve, reject) => {
      httpServer.once("error", reject);
      httpServer.listen(port, host, () => {
        httpServer.off("error", reject);
        resolve((httpServer.address() as AddressInfo).port);
      });
    });
  }

  function close(): Promise<void> {
    if (roomsBroadcastTimer) clearTimeout(roomsBroadcastTimer);
    for (const proposal of state.proposals.values()) clearTimeout(proposal.timeout);
    for (const timer of state.rejections.values()) clearTimeout(timer);
    return new Promise((resolve) => {
      io.close(() => resolve());
    });
  }

  return { app, io, httpServer, state, listen, close, listRooms };
}

export const createVadidenServer = createDialoqServer;
export type DialoqServer = ReturnType<typeof createDialoqServer>;
export type VadidenServer = DialoqServer;
