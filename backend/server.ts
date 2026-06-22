import express from "express";
import http from "http";
import { Server, Socket } from "socket.io";
import cors from "cors";
import path from "path";

const app = express();
app.use(cors());
app.use(express.json());

// Serve static WebRTC page
app.use(express.static(path.join(__dirname, "public")));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

const PORT = process.env.PORT || 3000;
const MAX_SPEAKERS = 8;

interface BackendUser {
  name: string;
  avatar: string;
  profession: string;
  bio?: string;
}

interface QueueUser {
  socketId: string;
  user: BackendUser;
  filter: string;
}

interface ProposalUser {
  socketId: string;
  user: BackendUser;
  approved: boolean;
}

interface ActiveProposal {
  id: string;
  user1: ProposalUser;
  user2: ProposalUser;
  timeout: any;
}

interface ActiveCall {
  id: string;
  user1: ProposalUser;
  user2: ProposalUser;
  timeLeft: number;
}

interface RoomSpeaker {
  socketId: string;
  user: BackendUser;
}

interface RoomListener {
  socketId: string;
  user: BackendUser;
}

interface RoomHandRaise {
  socketId: string;
  user: BackendUser;
}

interface BackendVoiceRoom {
  id: string;
  title: string;
  topic: string;
  topicEmoji: string;
  host: BackendUser;
  speakers: RoomSpeaker[];
  listeners: RoomListener[];
  handRaises: RoomHandRaise[];
  createdAt: number;
}

interface CustomSocket extends Socket {
  voiceRoomId?: string | null;
}

// In-Memory Data Store
let matchQueue: QueueUser[] = [];
let activeProposals: Record<string, ActiveProposal> = {};
let activeCalls: Record<string, ActiveCall> = {};
let voiceRooms: Record<string, BackendVoiceRoom> = {};

const ROOM_TOPICS = [
  { id: "tech", label: "Teknoloji", emoji: "💻" },
  { id: "career", label: "Kariyer", emoji: "🚀" },
  { id: "design", label: "Tasarım", emoji: "🎨" },
  { id: "life", label: "Yaşam", emoji: "🌿" },
  { id: "fun", label: "Eğlence", emoji: "🎉" },
  { id: "startup", label: "Girişimcilik", emoji: "💡" },
];

function serializeRoom(room: BackendVoiceRoom) {
  return {
    id: room.id,
    title: room.title,
    topic: room.topic,
    topicEmoji: room.topicEmoji,
    host: room.host,
    activeSpeakers: room.speakers.map((s) => ({
      id: s.socketId,
      name: s.user.name,
      avatar: s.user.avatar,
      profession: s.user.profession,
    })),
    listeners: room.listeners.map((l) => ({
      id: l.socketId,
      name: l.user.name,
      avatar: l.user.avatar,
      profession: l.user.profession,
    })),
    handRaises: room.handRaises.map((h) => ({
      id: h.socketId,
      name: h.user.name,
      avatar: h.user.avatar,
      profession: h.user.profession,
    })),
    listenersCount: room.listeners.length,
    totalCount: room.speakers.length + room.listeners.length,
    createdAt: room.createdAt,
  };
}

function broadcastRoomState(roomId: string) {
  const room = voiceRooms[roomId];
  if (!room) return;
  const payload = serializeRoom(room);
  io.to(roomId).emit("roomStateUpdated", payload);
}

function removeUserFromRoom(socket: CustomSocket, roomId: string) {
  const room = voiceRooms[roomId];
  if (!room) return;

  room.speakers = room.speakers.filter((s) => s.socketId !== socket.id);
  room.listeners = room.listeners.filter((l) => l.socketId !== socket.id);
  room.handRaises = room.handRaises.filter((h) => h.socketId !== socket.id);

  if (room.speakers.length === 0 && room.listeners.length === 0) {
    delete voiceRooms[roomId];
    console.log(`Voice room closed: ${roomId}`);
  } else if (room.speakers.length === 0 && room.listeners.length > 0) {
    // Promote first listener if no speakers left
    const next = room.listeners.shift();
    if (next) {
      room.speakers.push(next);
    }
    broadcastRoomState(roomId);
  } else {
    broadcastRoomState(roomId);
  }
}

function seedDefaultRooms() {
  const seeds = [
    { title: "Yazılımcılar Sohbeti", topic: "Teknoloji", topicEmoji: "💻" },
    { title: "Freelance Hayatı", topic: "Kariyer", topicEmoji: "🚀" },
    { title: "Tasarım Dünyası", topic: "Tasarım", topicEmoji: "🎨" },
  ];

  seeds.forEach((seed, index) => {
    const roomId = `room-seed-${index + 1}`;
    voiceRooms[roomId] = {
      id: roomId,
      title: seed.title,
      topic: seed.topic,
      topicEmoji: seed.topicEmoji,
      host: { name: "Vadiden Bot", avatar: "🤖", profession: "Moderator" },
      speakers: [],
      listeners: [],
      handRaises: [],
      createdAt: Date.now(),
    };
  });
}

seedDefaultRooms();

// Handle Match Proposal timeout (10 seconds)
function handleProposalTimeout(proposalId: string) {
  const proposal = activeProposals[proposalId];
  if (!proposal) return;

  console.log(`Proposal timed out: ${proposalId}`);

  // Notify both users of timeout rejection
  io.to(proposal.user1.socketId).emit("matchRejected", { reason: "timeout" });
  io.to(proposal.user2.socketId).emit("matchRejected", { reason: "timeout" });

  // Clean sockets from standard match room channel
  const socket1 = io.sockets.sockets.get(proposal.user1.socketId);
  const socket2 = io.sockets.sockets.get(proposal.user2.socketId);
  if (socket1) socket1.leave(proposalId);
  if (socket2) socket2.leave(proposalId);

  delete activeProposals[proposalId];
}

// Matchmaking logic loop (runs when queue updates)
function checkQueueAndMatch() {
  if (matchQueue.length < 2) return;

  for (let i = 0; i < matchQueue.length; i++) {
    const userA = matchQueue[i];

    for (let j = i + 1; j < matchQueue.length; j++) {
      const userB = matchQueue[j];

      // Check compatibility
      const filterAMatches =
        userA.filter === "Herhangi Biri" ||
        userB.user.profession === userA.filter;
      const filterBMatches =
        userB.filter === "Herhangi Biri" ||
        userA.user.profession === userB.filter;

      if (filterAMatches && filterBMatches) {
        // MATCH FOUND! Move to proposal phase.
        matchQueue.splice(j, 1); // remove userB first
        matchQueue.splice(i, 1); // remove userA

        const proposedMatchId = `prop-${Date.now()}`;

        // Setup proposal
        activeProposals[proposedMatchId] = {
          id: proposedMatchId,
          user1: {
            socketId: userA.socketId,
            user: userA.user,
            approved: false,
          },
          user2: {
            socketId: userB.socketId,
            user: userB.user,
            approved: false,
          },
          timeout: global.setTimeout(() => {
            handleProposalTimeout(proposedMatchId);
          }, 10000), // 10s countdown
        };

        const socketA = io.sockets.sockets.get(userA.socketId);
        const socketB = io.sockets.sockets.get(userB.socketId);

        if (socketA) socketA.join(proposedMatchId);
        if (socketB) socketB.join(proposedMatchId);

        // Propose match to both users
        io.to(userA.socketId).emit("matchProposed", {
          proposedMatchId,
          partner: userB.user,
          myId: userA.socketId,
          partnerId: userB.socketId,
          isInitiator: true,
        });

        io.to(userB.socketId).emit("matchProposed", {
          proposedMatchId,
          partner: userA.user,
          myId: userB.socketId,
          partnerId: userA.socketId,
          isInitiator: false,
        });

        console.log(
          `Proposed Match: ${userA.user.name} ⚔️ ${userB.user.name} (Room: ${proposedMatchId})`,
        );

        i--;
        break;
      }
    }
  }
}

io.on("connection", (socket: CustomSocket) => {
  console.log(`Socket Connected: ${socket.id}`);

  // 1. MATCHMAKING QUEUE
  socket.on(
    "joinQueue",
    ({ user, filter }: { user: BackendUser; filter: string }) => {
      matchQueue = matchQueue.filter((item) => item.socketId !== socket.id);

      matchQueue.push({
        socketId: socket.id,
        user,
        filter,
      });
      console.log(
        `Queue Join: ${user.name} (${user.profession}) seeking [${filter}]. Total Queue: ${matchQueue.length}`,
      );

      checkQueueAndMatch();
    },
  );

  socket.on("leaveQueue", () => {
    matchQueue = matchQueue.filter((item) => item.socketId !== socket.id);
    console.log(`Queue Leave: ${socket.id}. Total Queue: ${matchQueue.length}`);
  });

  // 1.5 MATCH APPROVALS
  socket.on(
    "approveMatch",
    ({ proposedMatchId }: { proposedMatchId: string }) => {
      const proposal = activeProposals[proposedMatchId];
      if (!proposal) return;

      if (proposal.user1.socketId === socket.id) {
        proposal.user1.approved = true;
        console.log(`${proposal.user1.user.name} accepted the match.`);
      } else if (proposal.user2.socketId === socket.id) {
        proposal.user2.approved = true;
        console.log(`${proposal.user2.user.name} accepted the match.`);
      }

      // Check if both approved
      if (proposal.user1.approved && proposal.user2.approved) {
        clearTimeout(proposal.timeout);

        const callRoomId = `call-${proposedMatchId.split("-")[1]}`;

        activeCalls[callRoomId] = {
          id: callRoomId,
          user1: proposal.user1,
          user2: proposal.user2,
          timeLeft: 45,
        };

        const socket1 = io.sockets.sockets.get(proposal.user1.socketId);
        const socket2 = io.sockets.sockets.get(proposal.user2.socketId);

        if (socket1) {
          socket1.leave(proposedMatchId);
          socket1.join(callRoomId);
        }
        if (socket2) {
          socket2.leave(proposedMatchId);
          socket2.join(callRoomId);
        }

        // Notify clients of match approval
        io.to(proposal.user1.socketId).emit("matchApproved", {
          callRoomId,
          partner: proposal.user2.user,
          myId: proposal.user1.socketId,
          partnerId: proposal.user2.socketId,
          isInitiator: true,
        });

        io.to(proposal.user2.socketId).emit("matchApproved", {
          callRoomId,
          partner: proposal.user1.user,
          myId: proposal.user2.socketId,
          partnerId: proposal.user1.socketId,
          isInitiator: false,
        });

        console.log(
          `Match approved and call started: ${proposal.user1.user.name} ❤️ ${proposal.user2.user.name} (Room: ${callRoomId})`,
        );
        delete activeProposals[proposedMatchId];
      }
    },
  );

  socket.on(
    "rejectMatch",
    ({ proposedMatchId }: { proposedMatchId: string }) => {
      const proposal = activeProposals[proposedMatchId];
      if (!proposal) return;

      clearTimeout(proposal.timeout);

      // Notify both users of rejection
      io.to(proposal.user1.socketId).emit("matchRejected", {
        reason: "rejected",
      });
      io.to(proposal.user2.socketId).emit("matchRejected", {
        reason: "rejected",
      });

      // Sockets leave proposal channel
      const socket1 = io.sockets.sockets.get(proposal.user1.socketId);
      const socket2 = io.sockets.sockets.get(proposal.user2.socketId);
      if (socket1) socket1.leave(proposedMatchId);
      if (socket2) socket2.leave(proposedMatchId);

      console.log(`Match proposal rejected by user. Room: ${proposedMatchId}`);
      delete activeProposals[proposedMatchId];
    },
  );

  // WebRTC Signaling Relay (1-to-1 Calls)
  socket.on(
    "webrtc-signal",
    ({
      callRoomId,
      targetId,
      signal,
    }: {
      callRoomId: string;
      targetId: string;
      signal: any;
    }) => {
      const call = activeCalls[callRoomId];
      if (!call) return;
      const participants = [call.user1.socketId, call.user2.socketId];
      if (!participants.includes(socket.id) || !participants.includes(targetId))
        return;
      io.to(targetId).emit("webrtc-signal", {
        senderId: socket.id,
        signal,
      });
    },
  );

  // 2. ACTIVE MATCH CALLS
  socket.on("extendCall", ({ callRoomId }: { callRoomId: string }) => {
    io.to(callRoomId).emit("callExtended", { addedTime: 30 });
    console.log(`Call Extended in room: ${callRoomId}`);
  });

  socket.on("sendFriendRequest", ({ callRoomId }: { callRoomId: string }) => {
    socket.to(callRoomId).emit("friendRequestReceived");
  });

  socket.on(
    "acceptFriendRequest",
    ({ callRoomId, user }: { callRoomId: string; user: BackendUser }) => {
      socket.to(callRoomId).emit("friendRequestAccepted", { user });
    },
  );

  socket.on(
    "toggleMute",
    ({ callRoomId, isMuted }: { callRoomId: string; isMuted: boolean }) => {
      socket.to(callRoomId).emit("partnerMuteState", { isMuted });
    },
  );

  socket.on("endCall", ({ callRoomId }: { callRoomId: string }) => {
    socket.to(callRoomId).emit("callEnded");
    socket.leave(callRoomId);
    delete activeCalls[callRoomId];
    console.log(`Call ended in room: ${callRoomId}`);
  });

  // 3. VOICE ROOMS (Clubhouse-style)
  socket.on("getVoiceRooms", () => {
    const rooms = Object.values(voiceRooms)
      .map(serializeRoom)
      .sort((a, b) => b.totalCount - a.totalCount);
    socket.emit("voiceRoomsList", rooms);
  });

  socket.on(
    "createVoiceRoom",
    ({
      title,
      topic,
      topicEmoji,
      user,
    }: {
      title: string;
      topic: string;
      topicEmoji: string;
      user: BackendUser;
    }) => {
      const roomId = `room-${Date.now()}`;
      voiceRooms[roomId] = {
        id: roomId,
        title: title || `${user.name}'in Odası`,
        topic: topic || "Genel",
        topicEmoji: topicEmoji || "🎙️",
        host: user,
        speakers: [{ socketId: socket.id, user }],
        listeners: [],
        handRaises: [],
        createdAt: Date.now(),
      };

      socket.join(roomId);
      socket.voiceRoomId = roomId;

      const payload = serializeRoom(voiceRooms[roomId]);
      socket.emit("voiceRoomJoined", payload);
      io.emit("voiceRoomCreated", payload);
      console.log(`Voice room created: ${roomId} by ${user.name}`);
    },
  );

  socket.on(
    "joinVoiceRoom",
    ({ roomId, user }: { roomId: string; user: BackendUser }) => {
      const room = voiceRooms[roomId];
      if (!room) {
        socket.emit("voiceRoomError", { message: "Oda bulunamadı" });
        return;
      }

      if (socket.voiceRoomId && socket.voiceRoomId !== roomId) {
        removeUserFromRoom(socket, socket.voiceRoomId);
        socket.leave(socket.voiceRoomId);
      }

      const alreadyIn =
        room.speakers.some((s) => s.socketId === socket.id) ||
        room.listeners.some((l) => l.socketId === socket.id);

      if (!alreadyIn) {
        if (room.speakers.length === 0) {
          room.speakers.push({ socketId: socket.id, user });
        } else {
          room.listeners.push({ socketId: socket.id, user });
        }
      }

      socket.join(roomId);
      socket.voiceRoomId = roomId;

      socket.emit("voiceRoomJoined", serializeRoom(room));
      broadcastRoomState(roomId);
      console.log(`${user.name} joined voice room: ${roomId}`);
    },
  );

  socket.on("leaveVoiceRoom", ({ roomId }: { roomId: string }) => {
    if (!roomId) return;
    removeUserFromRoom(socket, roomId);
    socket.leave(roomId);
    socket.voiceRoomId = null;
    socket.emit("voiceRoomLeft");
    console.log(`User left voice room: ${roomId}`);
  });

  socket.on(
    "requestStage",
    ({ roomId, user }: { roomId: string; user: BackendUser }) => {
      const room = voiceRooms[roomId];
      if (!room) return;

      const isSpeaker = room.speakers.some((s) => s.socketId === socket.id);
      if (isSpeaker) return;

      room.listeners = room.listeners.filter((l) => l.socketId !== socket.id);
      room.handRaises = room.handRaises.filter((h) => h.socketId !== socket.id);

      if (room.speakers.length < MAX_SPEAKERS) {
        room.speakers.push({ socketId: socket.id, user });
      } else {
        room.handRaises.push({ socketId: socket.id, user });
      }

      broadcastRoomState(roomId);
    },
  );

  socket.on(
    "leaveStageSeat",
    ({ roomId, user }: { roomId: string; user: BackendUser }) => {
      const room = voiceRooms[roomId];
      if (!room) return;

      room.speakers = room.speakers.filter((s) => s.socketId !== socket.id);
      room.handRaises = room.handRaises.filter((h) => h.socketId !== socket.id);

      const alreadyListener = room.listeners.some(
        (l) => l.socketId === socket.id,
      );
      if (!alreadyListener) {
        room.listeners.push({ socketId: socket.id, user });
      }

      broadcastRoomState(roomId);
    },
  );

  socket.on(
    "approveHandRaise",
    ({ roomId, targetId }: { roomId: string; targetId: string }) => {
      const room = voiceRooms[roomId];
      if (!room) return;

      const isHost = room.speakers[0]?.socketId === socket.id;
      if (!isHost || room.speakers.length >= MAX_SPEAKERS) return;

      const handIndex = room.handRaises.findIndex(
        (h) => h.socketId === targetId,
      );
      if (handIndex === -1) return;

      const [raised] = room.handRaises.splice(handIndex, 1);
      room.listeners = room.listeners.filter((l) => l.socketId !== targetId);
      room.speakers.push(raised);
      broadcastRoomState(roomId);
    },
  );

  socket.on(
    "room-webrtc-signal",
    ({
      roomId,
      targetId,
      signal,
    }: {
      roomId: string;
      targetId: string;
      signal: any;
    }) => {
      const room = voiceRooms[roomId];
      if (!room) return;
      const inRoom =
        room.speakers.some((s) => s.socketId === socket.id) ||
        room.listeners.some((l) => l.socketId === socket.id);
      if (!inRoom) return;
      io.to(targetId).emit("room-webrtc-signal", {
        senderId: socket.id,
        signal,
      });
    },
  );

  socket.on("disconnect", () => {
    console.log(`Socket Disconnected: ${socket.id}`);
    matchQueue = matchQueue.filter((item) => item.socketId !== socket.id);

    // Clean up active proposals
    Object.keys(activeProposals).forEach((propId) => {
      const prop = activeProposals[propId];
      if (
        prop.user1.socketId === socket.id ||
        prop.user2.socketId === socket.id
      ) {
        clearTimeout(prop.timeout);
        const partnerId =
          prop.user1.socketId === socket.id
            ? prop.user2.socketId
            : prop.user1.socketId;
        io.to(partnerId).emit("matchRejected", {
          reason: "partnerDisconnected",
        });
        delete activeProposals[propId];
      }
    });

    // Clean up active calls
    Object.keys(activeCalls).forEach((callRoomId) => {
      const call = activeCalls[callRoomId];
      if (
        call.user1.socketId === socket.id ||
        call.user2.socketId === socket.id
      ) {
        socket.to(callRoomId).emit("callEnded");
        delete activeCalls[callRoomId];
        console.log(`Closed active call room: ${callRoomId} due to disconnect`);
      }
    });

    // Clean up voice rooms
    if (socket.voiceRoomId) {
      removeUserFromRoom(socket, socket.voiceRoomId);
    }
  });
});

app.get("/status", (req, res) => {
  res.json({
    status: "running",
    queueLength: matchQueue.length,
    activeCallsCount: Object.keys(activeCalls).length,
    voiceRoomsCount: Object.keys(voiceRooms).length,
  });
});

app.get("/api/rooms", (req, res) => {
  const rooms = Object.values(voiceRooms)
    .map(serializeRoom)
    .sort((a, b) => b.totalCount - a.totalCount);
  res.json({ rooms, topics: ROOM_TOPICS });
});

server.listen(Number(PORT), "0.0.0.0", () => {
  console.log(`Vadiden Server listening on 0.0.0.0:${PORT}`);
});
