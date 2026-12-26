import React, {
  createContext,
  useState,
  useContext,
  useEffect,
  useMemo,
  useRef,
  ReactNode,
  useCallback,
} from "react";
import { Platform } from "react-native";
import io, { Socket } from "socket.io-client";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { User, Friend, BlockedUser, CallState, ProposalData, VoiceRoom } from "../types";

const STORAGE_KEYS = {
  user: "dialoq:user",
  isOnboarded: "dialoq:isOnboarded",
  friends: "dialoq:friends",
  blocked: "dialoq:blocked",
} as const;

const LEGACY_STORAGE_KEYS = {
  user: "vadiden:user",
  isOnboarded: "vadiden:isOnboarded",
  friends: "vadiden:friends",
} as const;

export const CALL_DURATION_SEC = 45;

const DEFAULT_CALL_STATE: CallState = {
  timeLeft: CALL_DURATION_SEC,
  isMuted: false,
  partnerMuted: false,
  status: "connecting",
  friendStatus: "none",
  callRoomId: null,
  partner: null,
  audioConnected: false,
};

export const ANY_PROFESSION = "Herhangi Biri";

export type MatchRejectionReason =
  | "timeout"
  | "rejected"
  | "partnerDisconnected"
  | "connectionLost"
  | "invalidProfile";

export interface MatchData {
  callRoomId: string;
  partner: User;
  isInitiator: boolean;
}

export interface Topic {
  id: string;
  label: string;
  emoji: string;
}

type SignalListener = (payload: any) => void;

interface AppContextType {
  user: User;
  isOnboarded: boolean;
  isHydrated: boolean;
  friends: Friend[];
  blockedUsers: BlockedUser[];
  socketId: string | null;
  socketConnected: boolean;
  proposalData: ProposalData | null;
  matchRejection: MatchRejectionReason | null;
  matchData: MatchData | null;
  setMatchData: React.Dispatch<React.SetStateAction<MatchData | null>>;
  callState: CallState;
  setCallState: React.Dispatch<React.SetStateAction<CallState>>;
  voiceRooms: VoiceRoom[];
  roomTopics: Topic[];
  currentRoom: VoiceRoom | null;
  roomError: string | null;
  completeOnboarding: (profileData: User) => void;
  updateProfile: (profileData: User) => void;
  removeFriend: (friend: Friend) => void;
  /** Reports the call partner to the server, blocks them and hangs up. */
  reportAndBlockPartner: (callRoomId: string, partner: User) => void;
  unblockUser: (id: string) => void;
  clearMatchRejection: () => void;
  resetCallState: () => void;
  joinMatchQueue: (filterName: string) => void;
  leaveMatchQueue: () => void;
  approveProposedMatch: (proposedMatchId: string) => void;
  rejectProposedMatch: (proposedMatchId: string) => void;
  extendMatchCall: (callRoomId: string) => void;
  sendFriendRequest: (callRoomId: string) => void;
  endMatchCall: (callRoomId: string, reason?: CallState["endReason"]) => void;
  toggleMuteState: (callRoomId: string, isMuted: boolean) => void;
  emitWebRTCSignal: (callRoomId: string, targetId: string, signal: any) => void;
  subscribeWebRTCSignals: (callback: SignalListener) => () => void;
  setAudioConnected: (connected: boolean) => void;
  fetchVoiceRooms: () => void;
  createVoiceRoom: (title: string, topic: string, topicEmoji: string) => Promise<VoiceRoom>;
  joinVoiceRoom: (roomId: string) => Promise<VoiceRoom>;
  leaveVoiceRoom: (roomId: string) => void;
  requestStage: (roomId: string) => void;
  lowerHand: (roomId: string) => void;
  leaveStageSeat: (roomId: string) => void;
  approveHandRaise: (roomId: string, targetId: string) => void;
  removeFromStage: (roomId: string, targetId: string) => void;
  removeFromRoom: (roomId: string, targetId: string) => void;
  emitRoomWebRTCSignal: (roomId: string, targetId: string, signal: any) => void;
  subscribeRoomWebRTCSignals: (callback: SignalListener) => () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const getSocketServerUrl = (): string => {
  const fromEnv = process.env.EXPO_PUBLIC_SOCKET_SERVER_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");

  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:3000`;
  }

  // In Expo Go the bundler host is the developer's machine, which is also
  // where the backend runs.
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants.manifest2 as any)?.extra?.expoGo?.developer?.toolUri ||
    (Constants.manifest as any)?.hostUri;

  if (hostUri) {
    const cleanHost = hostUri.replace(/^\w+:\/\//, "");
    const ip = cleanHost.split(":")[0];
    return `http://${ip}:3000`;
  }
  return "http://localhost:3000";
};

export const SOCKET_SERVER_URL = getSocketServerUrl();
console.log("Connecting to Socket Server at:", SOCKET_SERVER_URL);

const ROOM_JOIN_TIMEOUT_MS = 12_000;

export const OFFLINE_MESSAGE =
  "Sunucuya bağlanılamadı. İnternet bağlantını kontrol edip tekrar dene.";

const createLocalId = () =>
  `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const friendKey = (f: User) => f.id || `${f.name}|${f.profession}`;

function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function waitForVoiceRoomEvent(
  sock: Socket,
  match?: (room: VoiceRoom) => boolean,
): Promise<VoiceRoom> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("Oda bağlantısı zaman aşımına uğradı"));
    }, ROOM_JOIN_TIMEOUT_MS);

    const onJoined = (room: VoiceRoom) => {
      if (match && !match(room)) return;
      cleanup();
      resolve(room);
    };

    const onError = ({ message }: { message: string }) => {
      cleanup();
      reject(new Error(message || "Odaya katılınamadı"));
    };

    const cleanup = () => {
      clearTimeout(timeout);
      sock.off("voiceRoomJoined", onJoined);
      sock.off("voiceRoomError", onError);
    };

    sock.on("voiceRoomJoined", onJoined);
    sock.on("voiceRoomError", onError);
  });
}

interface AppProviderProps {
  children: ReactNode;
}

export const AppProvider: React.FC<AppProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User>({
    name: "",
    profession: "Software Developer",
    bio: "",
    avatar: "✨",
  });
  const [isOnboarded, setIsOnboarded] = useState<boolean>(false);
  const [isHydrated, setIsHydrated] = useState<boolean>(false);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);

  const [socketId, setSocketId] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState<boolean>(false);
  const [proposalData, setProposalData] = useState<ProposalData | null>(null);
  const [matchRejection, setMatchRejection] = useState<MatchRejectionReason | null>(null);
  const [matchData, setMatchData] = useState<MatchData | null>(null);
  const [callState, setCallState] = useState<CallState>(DEFAULT_CALL_STATE);

  const [voiceRooms, setVoiceRooms] = useState<VoiceRoom[]>([]);
  const [roomTopics, setRoomTopics] = useState<Topic[]>([]);
  const [currentRoom, setCurrentRoom] = useState<VoiceRoom | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  const webrtcSignalListenersRef = useRef<Set<SignalListener>>(new Set());
  const roomWebRTCSignalListenersRef = useRef<Set<SignalListener>>(new Set());
  const socketRef = useRef<Socket | null>(null);

  // Latest values for socket handlers, which are registered once per connection.
  const userRef = useRef(user);
  userRef.current = user;
  const blockedUsersRef = useRef(blockedUsers);
  blockedUsersRef.current = blockedUsers;
  const callStateRef = useRef(callState);
  callStateRef.current = callState;
  const proposalRef = useRef(proposalData);
  proposalRef.current = proposalData;
  const currentRoomIdRef = useRef<string | null>(null);
  /** Filter of the active queue search, so it can be resumed after a reconnect. */
  const queueFilterRef = useRef<string | null>(null);

  const emitJoinQueue = useCallback((filter: string) => {
    socketRef.current?.emit("joinQueue", {
      user: userRef.current,
      filter,
      blockedIds: blockedUsersRef.current.map((b) => b.id),
    });
  }, []);

  const addFriend = useCallback((friend: User | null | undefined) => {
    if (!friend?.name) return;
    const key = friendKey(friend);
    if (key === friendKey(userRef.current)) return;
    setFriends((prev) => {
      const existing = prev.findIndex((f) => friendKey(f) === key);
      if (existing === -1) return [...prev, { ...friend, addedAt: Date.now() }];
      const next = [...prev];
      next[existing] = { ...prev[existing], ...friend };
      return next;
    });
  }, []);

  useEffect(() => {
    async function hydrate() {
      try {
        let [userJson, onboarded, friendsJson, blockedJson] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.user),
          AsyncStorage.getItem(STORAGE_KEYS.isOnboarded),
          AsyncStorage.getItem(STORAGE_KEYS.friends),
          AsyncStorage.getItem(STORAGE_KEYS.blocked),
        ]);
        if (!userJson) {
          userJson = await AsyncStorage.getItem(LEGACY_STORAGE_KEYS.user);
        }
        if (!onboarded) {
          onboarded = await AsyncStorage.getItem(LEGACY_STORAGE_KEYS.isOnboarded);
        }
        if (!friendsJson) {
          friendsJson = await AsyncStorage.getItem(LEGACY_STORAGE_KEYS.friends);
        }
        const storedUser = parseJson<User | null>(userJson, null);
        if (storedUser?.name) {
          setUser({ ...storedUser, id: storedUser.id || createLocalId() });
          if (onboarded === "true") setIsOnboarded(true);
        }
        const storedFriends = parseJson<Friend[]>(friendsJson, []);
        if (Array.isArray(storedFriends)) {
          setFriends(storedFriends.filter((f) => f && typeof f.name === "string"));
        }
        const storedBlocked = parseJson<BlockedUser[]>(blockedJson, []);
        if (Array.isArray(storedBlocked)) {
          setBlockedUsers(storedBlocked.filter((b) => b && typeof b.id === "string"));
        }
      } catch (err) {
        console.warn("Storage hydrate failed:", err);
      } finally {
        setIsHydrated(true);
      }
    }
    hydrate();
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    AsyncStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user)).catch(() => {});
  }, [user, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    AsyncStorage.setItem(STORAGE_KEYS.isOnboarded, isOnboarded ? "true" : "false").catch(
      () => {},
    );
  }, [isOnboarded, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    AsyncStorage.setItem(STORAGE_KEYS.friends, JSON.stringify(friends)).catch(() => {});
  }, [friends, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    AsyncStorage.setItem(STORAGE_KEYS.blocked, JSON.stringify(blockedUsers)).catch(() => {});
  }, [blockedUsers, isHydrated]);

  useEffect(() => {
    if (!isOnboarded || !isHydrated) return undefined;

    const socketClient = io(SOCKET_SERVER_URL, {
      transports: ["polling", "websocket"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 5_000,
      timeout: 10_000,
    });
    socketRef.current = socketClient;
    let topicsLoaded = false;

    socketClient.on("connect", () => {
      setSocketId(socketClient.id || null);
      setSocketConnected(true);
      socketClient.emit("getVoiceRooms");

      // The server forgets everything about a socket when it drops, so
      // resume whatever the user was doing.
      if (queueFilterRef.current) emitJoinQueue(queueFilterRef.current);
      if (currentRoomIdRef.current) {
        socketClient.emit("joinVoiceRoom", {
          roomId: currentRoomIdRef.current,
          user: userRef.current,
        });
      }

      if (!topicsLoaded) {
        fetch(`${SOCKET_SERVER_URL}/api/rooms`)
          .then((res) => res.json())
          .then((data) => {
            topicsLoaded = true;
            if (Array.isArray(data.topics)) setRoomTopics(data.topics);
          })
          .catch(() => {});
      }
    });

    socketClient.on("disconnect", () => {
      setSocketConnected(false);
      const call = callStateRef.current;
      if (call.callRoomId && call.status !== "ended") {
        setCallState((prev) => ({ ...prev, status: "ended", endReason: "connectionLost" }));
      }
      if (proposalRef.current) {
        setProposalData(null);
        setMatchRejection("connectionLost");
      }
    });

    socketClient.on("connect_error", (err) => {
      console.warn("Socket connect error:", err.message);
      setSocketConnected(false);
    });

    socketClient.on("queueError", () => {
      queueFilterRef.current = null;
      setMatchRejection("invalidProfile");
    });

    socketClient.on("matchProposed", (payload: ProposalData) => {
      queueFilterRef.current = null;
      setProposalData({ ...payload, partnerApproved: false });
    });

    socketClient.on("partnerApproved", () => {
      setProposalData((prev) => (prev ? { ...prev, partnerApproved: true } : prev));
    });

    socketClient.on(
      "matchApproved",
      ({ callRoomId, partner, isInitiator, myId, partnerId }: any) => {
        setProposalData(null);
        setMatchData({ callRoomId, partner, isInitiator });
        setCallState({
          ...DEFAULT_CALL_STATE,
          callRoomId,
          partner,
          myId,
          partnerId,
          isInitiator,
        });
      },
    );

    socketClient.on("matchRejected", ({ reason }: { reason: MatchRejectionReason }) => {
      queueFilterRef.current = null;
      setProposalData(null);
      setMatchRejection(reason);
    });

    socketClient.on("webrtc-signal", (payload: any) => {
      webrtcSignalListenersRef.current.forEach((listener) => listener(payload));
    });

    socketClient.on("room-webrtc-signal", (payload: any) => {
      roomWebRTCSignalListenersRef.current.forEach((listener) => listener(payload));
    });

    socketClient.on("callExtended", ({ addedTime }: { addedTime: number }) => {
      setCallState((prev) => ({ ...prev, timeLeft: prev.timeLeft + (Number(addedTime) || 0) }));
    });

    socketClient.on("friendRequestReceived", () => {
      setCallState((prev) =>
        prev.friendStatus === "none" ? { ...prev, friendStatus: "received" } : prev,
      );
    });

    socketClient.on("friendRequestAccepted", ({ user: partnerUser }: { user: User }) => {
      setCallState((prev) => ({ ...prev, friendStatus: "added" }));
      addFriend(partnerUser);
    });

    socketClient.on("partnerMuteState", ({ isMuted }: { isMuted: boolean }) => {
      setCallState((prev) => ({ ...prev, partnerMuted: isMuted }));
    });

    socketClient.on("callEnded", () => {
      setCallState((prev) =>
        prev.status === "ended" ? prev : { ...prev, status: "ended", endReason: "partnerLeft" },
      );
    });

    socketClient.on("voiceRoomsList", (rooms: VoiceRoom[]) => {
      if (Array.isArray(rooms)) setVoiceRooms(rooms);
    });

    socketClient.on("voiceRoomJoined", (room: VoiceRoom) => {
      currentRoomIdRef.current = room.id;
      setCurrentRoom(room);
      setRoomError(null);
    });

    socketClient.on("roomStateUpdated", (room: VoiceRoom) => {
      setCurrentRoom((prev) => (prev && prev.id === room.id ? room : prev));
      setVoiceRooms((prev) => prev.map((r) => (r.id === room.id ? room : r)));
    });

    socketClient.on(
      "voiceRoomError",
      ({ message, roomId }: { message: string; roomId?: string }) => {
        // The room is closed or the moderator removed us: drop it right away so
        // the audio stops and the next reconnect does not try to rejoin.
        if (roomId && roomId === currentRoomIdRef.current) {
          currentRoomIdRef.current = null;
          setCurrentRoom(null);
        }
        setRoomError(message || "Oda hatası");
      },
    );

    return () => {
      socketClient.removeAllListeners();
      socketClient.disconnect();
      socketRef.current = null;
      setSocketId(null);
      setSocketConnected(false);
    };
  }, [isOnboarded, isHydrated, addFriend, emitJoinQueue]);

  // --- Profile -----------------------------------------------------------------

  const completeOnboarding = useCallback((profileData: User) => {
    setUser({ ...profileData, id: profileData.id || userRef.current.id || createLocalId() });
    setIsOnboarded(true);
  }, []);

  const updateProfile = useCallback((profileData: User) => {
    setUser({ ...profileData, id: userRef.current.id || createLocalId() });
  }, []);

  const removeFriend = useCallback((friend: Friend) => {
    const key = friendKey(friend);
    setFriends((prev) => prev.filter((f) => friendKey(f) !== key));
  }, []);

  const unblockUser = useCallback((id: string) => {
    setBlockedUsers((prev) => prev.filter((b) => b.id !== id));
  }, []);

  // --- Matchmaking -------------------------------------------------------------

  const clearMatchRejection = useCallback(() => setMatchRejection(null), []);

  const resetCallState = useCallback(() => {
    setCallState(DEFAULT_CALL_STATE);
    setMatchData(null);
  }, []);

  const joinMatchQueue = useCallback((filterName: string) => {
    queueFilterRef.current = filterName;
    setMatchData(null);
    setProposalData(null);
    setMatchRejection(null);
    emitJoinQueue(filterName);
  }, [emitJoinQueue]);

  const leaveMatchQueue = useCallback(() => {
    queueFilterRef.current = null;
    socketRef.current?.emit("leaveQueue");
  }, []);

  const approveProposedMatch = useCallback((proposedMatchId: string) => {
    socketRef.current?.emit("approveMatch", { proposedMatchId });
  }, []);

  const rejectProposedMatch = useCallback((proposedMatchId: string) => {
    socketRef.current?.emit("rejectMatch", { proposedMatchId });
    setProposalData(null);
  }, []);

  // --- 1-to-1 call -------------------------------------------------------------

  const extendMatchCall = useCallback((callRoomId: string) => {
    socketRef.current?.emit("extendCall", { callRoomId });
  }, []);

  const sendFriendRequest = useCallback((callRoomId: string) => {
    socketRef.current?.emit("sendFriendRequest", { callRoomId });
    // The server confirms with friendRequestAccepted once both sides asked.
    setCallState((prev) =>
      prev.friendStatus === "added" ? prev : { ...prev, friendStatus: "requested" },
    );
  }, []);

  const endMatchCall = useCallback(
    (callRoomId: string, reason: CallState["endReason"] = "self") => {
      socketRef.current?.emit("endCall", { callRoomId });
      setCallState((prev) =>
        prev.status === "ended" ? prev : { ...prev, status: "ended", endReason: reason },
      );
    },
    [],
  );

  const reportAndBlockPartner = useCallback(
    (callRoomId: string, partner: User) => {
      socketRef.current?.emit("reportUser", { callRoomId });
      const { id, name, avatar } = partner;
      if (id) {
        setBlockedUsers((prev) => [...prev.filter((b) => b.id !== id), { id, name, avatar }]);
      }
      removeFriend(partner);
      // The call may already be over by the time the user confirms.
      if (callStateRef.current.callRoomId === callRoomId) endMatchCall(callRoomId);
    },
    [endMatchCall, removeFriend],
  );

  const toggleMuteState = useCallback((callRoomId: string, isMutedVal: boolean) => {
    setCallState((prev) => ({ ...prev, isMuted: isMutedVal }));
    socketRef.current?.emit("toggleMute", { callRoomId, isMuted: isMutedVal });
  }, []);

  const emitWebRTCSignal = useCallback((callRoomId: string, targetId: string, signal: any) => {
    socketRef.current?.emit("webrtc-signal", { callRoomId, targetId, signal });
  }, []);

  const subscribeWebRTCSignals = useCallback((callback: SignalListener) => {
    webrtcSignalListenersRef.current.add(callback);
    return () => {
      webrtcSignalListenersRef.current.delete(callback);
    };
  }, []);

  const setAudioConnected = useCallback((connected: boolean) => {
    setCallState((prev) =>
      prev.status === "ended"
        ? prev
        : {
            ...prev,
            audioConnected: connected,
            status: connected ? "connected" : prev.status,
          },
    );
  }, []);

  // --- Voice rooms -------------------------------------------------------------

  const fetchVoiceRooms = useCallback(() => {
    socketRef.current?.emit("getVoiceRooms");
  }, []);

  const createVoiceRoom = useCallback(
    async (title: string, topic: string, topicEmoji: string): Promise<VoiceRoom> => {
      const sock = socketRef.current;
      if (!sock?.connected) throw new Error(OFFLINE_MESSAGE);
      setRoomError(null);
      const joined = waitForVoiceRoomEvent(sock);
      sock.emit("createVoiceRoom", { title, topic, topicEmoji, user: userRef.current });
      return joined;
    },
    [],
  );

  const joinVoiceRoom = useCallback(async (roomId: string): Promise<VoiceRoom> => {
    const sock = socketRef.current;
    if (!sock?.connected) throw new Error(OFFLINE_MESSAGE);
    setRoomError(null);
    const joined = waitForVoiceRoomEvent(sock, (room) => room.id === roomId);
    sock.emit("joinVoiceRoom", { roomId, user: userRef.current });
    return joined;
  }, []);

  const leaveVoiceRoom = useCallback((roomId: string) => {
    currentRoomIdRef.current = null;
    socketRef.current?.emit("leaveVoiceRoom", { roomId });
    setCurrentRoom(null);
    setRoomError(null);
  }, []);

  const requestStage = useCallback((roomId: string) => {
    socketRef.current?.emit("requestStage", { roomId });
  }, []);

  const lowerHand = useCallback((roomId: string) => {
    socketRef.current?.emit("lowerHand", { roomId });
  }, []);

  const leaveStageSeat = useCallback((roomId: string) => {
    socketRef.current?.emit("leaveStageSeat", { roomId });
  }, []);

  const approveHandRaise = useCallback((roomId: string, targetId: string) => {
    socketRef.current?.emit("approveHandRaise", { roomId, targetId });
  }, []);

  const removeFromStage = useCallback((roomId: string, targetId: string) => {
    socketRef.current?.emit("removeFromStage", { roomId, targetId });
  }, []);

  const removeFromRoom = useCallback((roomId: string, targetId: string) => {
    socketRef.current?.emit("removeFromRoom", { roomId, targetId });
  }, []);

  const emitRoomWebRTCSignal = useCallback((roomId: string, targetId: string, signal: any) => {
    socketRef.current?.emit("room-webrtc-signal", { roomId, targetId, signal });
  }, []);

  const subscribeRoomWebRTCSignals = useCallback((callback: SignalListener) => {
    roomWebRTCSignalListenersRef.current.add(callback);
    return () => {
      roomWebRTCSignalListenersRef.current.delete(callback);
    };
  }, []);

  const value = useMemo<AppContextType>(
    () => ({
      user,
      isOnboarded,
      isHydrated,
      friends,
      blockedUsers,
      socketId,
      socketConnected,
      proposalData,
      matchRejection,
      matchData,
      setMatchData,
      callState,
      setCallState,
      voiceRooms,
      roomTopics,
      currentRoom,
      roomError,
      completeOnboarding,
      updateProfile,
      removeFriend,
      reportAndBlockPartner,
      unblockUser,
      clearMatchRejection,
      resetCallState,
      joinMatchQueue,
      leaveMatchQueue,
      approveProposedMatch,
      rejectProposedMatch,
      extendMatchCall,
      sendFriendRequest,
      endMatchCall,
      toggleMuteState,
      emitWebRTCSignal,
      subscribeWebRTCSignals,
      setAudioConnected,
      fetchVoiceRooms,
      createVoiceRoom,
      joinVoiceRoom,
      leaveVoiceRoom,
      requestStage,
      lowerHand,
      leaveStageSeat,
      approveHandRaise,
      removeFromStage,
      removeFromRoom,
      emitRoomWebRTCSignal,
      subscribeRoomWebRTCSignals,
    }),
    [
      user,
      isOnboarded,
      isHydrated,
      friends,
      blockedUsers,
      reportAndBlockPartner,
      unblockUser,
      socketId,
      socketConnected,
      proposalData,
      matchRejection,
      matchData,
      callState,
      voiceRooms,
      roomTopics,
      currentRoom,
      roomError,
      completeOnboarding,
      updateProfile,
      removeFriend,
      clearMatchRejection,
      resetCallState,
      joinMatchQueue,
      leaveMatchQueue,
      approveProposedMatch,
      rejectProposedMatch,
      extendMatchCall,
      sendFriendRequest,
      endMatchCall,
      toggleMuteState,
      emitWebRTCSignal,
      subscribeWebRTCSignals,
      setAudioConnected,
      fetchVoiceRooms,
      createVoiceRoom,
      joinVoiceRoom,
      leaveVoiceRoom,
      requestStage,
      lowerHand,
      leaveStageSeat,
      approveHandRaise,
      removeFromStage,
      removeFromRoom,
      emitRoomWebRTCSignal,
      subscribeRoomWebRTCSignals,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
};
