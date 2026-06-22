import React, {
  createContext,
  useState,
  useContext,
  useEffect,
  useRef,
  ReactNode,
  useCallback,
} from "react";
import io, { Socket } from "socket.io-client";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { User, Friend, CallState, ProposalData, VoiceRoom } from "../types";

const STORAGE_KEYS = {
  user: "vadiden:user",
  isOnboarded: "vadiden:isOnboarded",
  friends: "vadiden:friends",
} as const;

const DEFAULT_CALL_STATE: CallState = {
  timeLeft: 45,
  isMuted: false,
  partnerMuted: false,
  status: "connecting",
  friendStatus: "none",
  callRoomId: null,
  partner: null,
  audioConnected: false,
};

export type MatchRejectionReason =
  | "timeout"
  | "rejected"
  | "partnerDisconnected";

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

interface AppContextType {
  user: User;
  isOnboarded: boolean;
  isHydrated: boolean;
  friends: Friend[];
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
  clearMatchRejection: () => void;
  resetCallState: () => void;
  joinMatchQueue: (filterName: string) => void;
  leaveMatchQueue: () => void;
  approveProposedMatch: (proposedMatchId: string) => void;
  rejectProposedMatch: (proposedMatchId: string) => void;
  extendMatchCall: (callRoomId: string) => void;
  sendFriendRequest: (callRoomId: string) => void;
  endMatchCall: (callRoomId: string) => void;
  toggleMuteState: (callRoomId: string, isMuted: boolean) => void;
  emitWebRTCSignal: (callRoomId: string, targetId: string, signal: any) => void;
  subscribeWebRTCSignals: (callback: (payload: any) => void) => () => void;
  setAudioConnected: (connected: boolean) => void;
  fetchVoiceRooms: () => void;
  createVoiceRoom: (
    title: string,
    topic: string,
    topicEmoji: string,
  ) => Promise<VoiceRoom>;
  joinVoiceRoom: (roomId: string) => Promise<VoiceRoom>;
  leaveVoiceRoom: (roomId: string) => void;
  requestStage: (roomId: string) => void;
  leaveStageSeat: (roomId: string) => void;
  approveHandRaise: (roomId: string, targetId: string) => void;
  emitRoomWebRTCSignal: (roomId: string, targetId: string, signal: any) => void;
  subscribeRoomWebRTCSignals: (callback: (payload: any) => void) => () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const getSocketServerUrl = (): string => {
  const fromEnv = process.env.EXPO_PUBLIC_SOCKET_SERVER_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");

  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants.manifest2 as any)?.extra?.expoGo?.developer?.toolUri ||
    (Constants.manifest as any)?.hostUri;

  if (hostUri) {
    const cleanHost = hostUri.replace("exp://", "");
    const ip = cleanHost.split(":")[0];
    return `http://${ip}:3000`;
  }
  return "http://localhost:3000";
};

export const SOCKET_SERVER_URL = getSocketServerUrl();
console.log("Connecting to Socket Server at:", SOCKET_SERVER_URL);

const ROOM_JOIN_TIMEOUT_MS = 12_000;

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

  const [socket, setSocket] = useState<Socket | null>(null);
  const [socketId, setSocketId] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState<boolean>(false);
  const [proposalData, setProposalData] = useState<ProposalData | null>(null);
  const [matchRejection, setMatchRejection] =
    useState<MatchRejectionReason | null>(null);
  const [matchData, setMatchData] = useState<MatchData | null>(null);
  const [callState, setCallState] = useState<CallState>(DEFAULT_CALL_STATE);

  const [voiceRooms, setVoiceRooms] = useState<VoiceRoom[]>([]);
  const [roomTopics, setRoomTopics] = useState<Topic[]>([]);
  const [currentRoom, setCurrentRoom] = useState<VoiceRoom | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  const webrtcSignalListenersRef = useRef<Set<(payload: any) => void>>(
    new Set(),
  );
  const roomWebRTCSignalListenersRef = useRef<Set<(payload: any) => void>>(
    new Set(),
  );
  const socketRef = useRef<Socket | null>(null);
  const socketIdRef = useRef<string | null>(null);
  const userRef = useRef(user);
  userRef.current = user;

  useEffect(() => {
    async function hydrate() {
      try {
        const [userJson, onboarded, friendsJson] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.user),
          AsyncStorage.getItem(STORAGE_KEYS.isOnboarded),
          AsyncStorage.getItem(STORAGE_KEYS.friends),
        ]);
        if (userJson) setUser(JSON.parse(userJson));
        if (onboarded === "true") setIsOnboarded(true);
        if (friendsJson) setFriends(JSON.parse(friendsJson));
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
    AsyncStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user)).catch(
      () => {},
    );
  }, [user, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    AsyncStorage.setItem(
      STORAGE_KEYS.isOnboarded,
      isOnboarded ? "true" : "false",
    ).catch(() => {});
  }, [isOnboarded, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    AsyncStorage.setItem(STORAGE_KEYS.friends, JSON.stringify(friends)).catch(
      () => {},
    );
  }, [friends, isHydrated]);

  const clearMatchRejection = useCallback(() => setMatchRejection(null), []);

  const resetCallState = useCallback(() => {
    setCallState(DEFAULT_CALL_STATE);
    setMatchData(null);
  }, []);

  useEffect(() => {
    if (!isOnboarded || !isHydrated) return undefined;

    const socketClient = io(SOCKET_SERVER_URL, {
      transports: ["polling", "websocket"],
      reconnection: true,
      reconnectionAttempts: 8,
      timeout: 10_000,
    });

    socketRef.current = socketClient;

    socketClient.on("connect", () => {
      console.log("Socket Connected to Server:", socketClient.id);
      socketIdRef.current = socketClient.id || null;
      setSocketId(socketClient.id || null);
      setSocketConnected(true);
      socketClient.emit("getVoiceRooms");
    });

    socketClient.on("disconnect", () => {
      setSocketConnected(false);
    });

    socketClient.on("connect_error", (err) => {
      console.warn("Socket connect error:", err.message);
      setSocketConnected(false);
    });

    socketClient.on(
      "matchProposed",
      ({ proposedMatchId, partner, isInitiator, myId, partnerId }: any) => {
        setProposalData({
          proposedMatchId,
          partner,
          isInitiator,
          myId,
          partnerId,
        });
      },
    );

    socketClient.on(
      "matchApproved",
      ({ callRoomId, partner, isInitiator, myId, partnerId }: any) => {
        setProposalData(null);
        setMatchData({ callRoomId, partner, isInitiator });
        setCallState({
          timeLeft: 45,
          isMuted: false,
          partnerMuted: false,
          status: "connecting",
          friendStatus: "none",
          callRoomId,
          partner,
          myId,
          partnerId,
          isInitiator,
          audioConnected: false,
        });
      },
    );

    socketClient.on("webrtc-signal", (payload: any) => {
      webrtcSignalListenersRef.current.forEach((listener) => listener(payload));
    });

    socketClient.on("room-webrtc-signal", (payload: any) => {
      roomWebRTCSignalListenersRef.current.forEach((listener) =>
        listener(payload),
      );
    });

    socketClient.on(
      "matchRejected",
      ({ reason }: { reason: MatchRejectionReason }) => {
        setProposalData(null);
        setMatchRejection(reason);
      },
    );

    socketClient.on("callExtended", ({ addedTime }: any) => {
      setCallState((prev) => ({
        ...prev,
        timeLeft: prev.timeLeft + addedTime,
      }));
    });

    socketClient.on("friendRequestReceived", () => {
      setCallState((prev) => ({
        ...prev,
        friendStatus: prev.friendStatus === "requested" ? "added" : "received",
      }));
    });

    socketClient.on("friendRequestAccepted", ({ user: partnerUser }: any) => {
      setCallState((prev) => ({ ...prev, friendStatus: "added" }));
      if (partnerUser) {
        setFriends((prev) => {
          if (!prev.some((f) => f.name === partnerUser.name)) {
            return [...prev, partnerUser];
          }
          return prev;
        });
      }
    });

    socketClient.on("partnerMuteState", ({ isMuted }: any) => {
      setCallState((prev) => ({ ...prev, partnerMuted: isMuted }));
    });

    socketClient.on("callEnded", () => {
      setCallState((prev) => ({ ...prev, status: "ended" }));
    });

    socketClient.on("voiceRoomsList", (rooms: VoiceRoom[]) => {
      setVoiceRooms(rooms);
    });

    socketClient.on("voiceRoomCreated", (room: VoiceRoom) => {
      setVoiceRooms((prev) => {
        const exists = prev.some((r) => r.id === room.id);
        if (exists) return prev.map((r) => (r.id === room.id ? room : r));
        return [room, ...prev];
      });
    });

    socketClient.on("voiceRoomJoined", (room: VoiceRoom) => {
      setCurrentRoom(room);
      setRoomError(null);
    });

    socketClient.on("roomStateUpdated", (room: VoiceRoom) => {
      setCurrentRoom(room);
      setVoiceRooms((prev) => prev.map((r) => (r.id === room.id ? room : r)));
    });

    socketClient.on("voiceRoomLeft", () => {
      setCurrentRoom(null);
    });

    socketClient.on("voiceRoomError", ({ message }: any) => {
      setRoomError(message);
    });

    setSocket(socketClient);

    fetch(`${SOCKET_SERVER_URL}/api/rooms`)
      .then((res) => res.json())
      .then((data) => {
        if (data.rooms) setVoiceRooms(data.rooms);
        if (data.topics) setRoomTopics(data.topics);
      })
      .catch(() => {});

    return () => {
      socketClient.disconnect();
      socketRef.current = null;
      socketIdRef.current = null;
      setSocket(null);
      setSocketId(null);
      setSocketConnected(false);
    };
  }, [isOnboarded, isHydrated]);

  const completeOnboarding = (profileData: User) => {
    setUser(profileData);
    setIsOnboarded(true);
  };

  const updateProfile = (profileData: User) => {
    setUser(profileData);
  };

  const joinMatchQueue = (filterName: string) => {
    const sock = socketRef.current;
    if (!sock) return;
    setMatchData(null);
    setProposalData(null);
    setMatchRejection(null);
    sock.emit("joinQueue", { user: userRef.current, filter: filterName });
  };

  const leaveMatchQueue = () => {
    const sock = socketRef.current;
    if (!sock) return;
    sock.emit("leaveQueue");
  };

  const approveProposedMatch = (proposedMatchId: string) => {
    socketRef.current?.emit("approveMatch", { proposedMatchId });
  };

  const rejectProposedMatch = (proposedMatchId: string) => {
    socketRef.current?.emit("rejectMatch", { proposedMatchId });
    setProposalData(null);
  };

  const extendMatchCall = (callRoomId: string) => {
    socketRef.current?.emit("extendCall", { callRoomId });
  };

  const sendFriendRequest = (callRoomId: string) => {
    const sock = socketRef.current;
    if (!sock) return;
    setCallState((prev) => {
      if (prev.friendStatus === "received") {
        sock.emit("acceptFriendRequest", { callRoomId, user: userRef.current });
        if (prev.partner) {
          setFriends((f) =>
            f.some((x) => x.name === prev.partner!.name)
              ? f
              : [...f, prev.partner!],
          );
        }
        sock.emit("sendFriendRequest", { callRoomId });
        return { ...prev, friendStatus: "added" };
      }
      sock.emit("sendFriendRequest", { callRoomId });
      return { ...prev, friendStatus: "requested" };
    });
  };

  const endMatchCall = (callRoomId: string) => {
    socketRef.current?.emit("endCall", { callRoomId });
    setCallState((prev) => ({ ...prev, status: "ended" }));
  };

  const toggleMuteState = (callRoomId: string, isMutedVal: boolean) => {
    setCallState((prev) => ({ ...prev, isMuted: isMutedVal }));
    socketRef.current?.emit("toggleMute", { callRoomId, isMuted: isMutedVal });
  };

  const emitWebRTCSignal = (
    callRoomId: string,
    targetId: string,
    signal: any,
  ) => {
    socketRef.current?.emit("webrtc-signal", { callRoomId, targetId, signal });
  };

  const subscribeWebRTCSignals = (callback: (payload: any) => void) => {
    webrtcSignalListenersRef.current.add(callback);
    return () => {
      webrtcSignalListenersRef.current.delete(callback);
    };
  };

  const setAudioConnected = (connected: boolean) => {
    setCallState((prev) => ({
      ...prev,
      audioConnected: connected,
      status: connected ? "connected" : prev.status,
    }));
  };

  const fetchVoiceRooms = () => {
    socketRef.current?.emit("getVoiceRooms");
  };

  const createVoiceRoom = useCallback(
    async (
      title: string,
      topic: string,
      topicEmoji: string,
    ): Promise<VoiceRoom> => {
      const sock = socketRef.current;
      if (!sock?.connected) {
        throw new Error("Sunucuya bağlanılamadı. Backend çalışıyor mu?");
      }
      setRoomError(null);
      const joined = waitForVoiceRoomEvent(sock);
      sock.emit("createVoiceRoom", {
        title,
        topic,
        topicEmoji,
        user: userRef.current,
      });
      return joined;
    },
    [],
  );

  const joinVoiceRoom = useCallback(
    async (roomId: string): Promise<VoiceRoom> => {
      const sock = socketRef.current;
      if (!sock?.connected) {
        throw new Error("Sunucuya bağlanılamadı. Backend çalışıyor mu?");
      }
      setRoomError(null);
      const joined = waitForVoiceRoomEvent(sock, (room) => room.id === roomId);
      sock.emit("joinVoiceRoom", { roomId, user: userRef.current });
      return joined;
    },
    [],
  );

  const leaveVoiceRoom = (roomId: string) => {
    socketRef.current?.emit("leaveVoiceRoom", { roomId });
    setCurrentRoom(null);
  };

  const requestStage = (roomId: string) => {
    socketRef.current?.emit("requestStage", { roomId, user: userRef.current });
  };

  const leaveStageSeat = (roomId: string) => {
    socketRef.current?.emit("leaveStageSeat", {
      roomId,
      user: userRef.current,
    });
  };

  const approveHandRaise = (roomId: string, targetId: string) => {
    socketRef.current?.emit("approveHandRaise", { roomId, targetId });
  };

  const emitRoomWebRTCSignal = (
    roomId: string,
    targetId: string,
    signal: any,
  ) => {
    socketRef.current?.emit("room-webrtc-signal", { roomId, targetId, signal });
  };

  const subscribeRoomWebRTCSignals = (callback: (payload: any) => void) => {
    roomWebRTCSignalListenersRef.current.add(callback);
    return () => {
      roomWebRTCSignalListenersRef.current.delete(callback);
    };
  };

  return (
    <AppContext.Provider
      value={{
        user,
        isOnboarded,
        isHydrated,
        friends,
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
        leaveStageSeat,
        approveHandRaise,
        emitRoomWebRTCSignal,
        subscribeRoomWebRTCSignals,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
};
