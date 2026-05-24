import React, { createContext, useState, useContext, useEffect, useRef, ReactNode } from 'react';
import io, { Socket } from 'socket.io-client';
import Constants from 'expo-constants';
import { User, Friend, CallState, ProposalData, VoiceRoom } from '../types';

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
  friends: Friend[];
  socketId: string | null;
  proposalData: ProposalData | null;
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
  createVoiceRoom: (title: string, topic: string, topicEmoji: string) => void;
  joinVoiceRoom: (roomId: string) => void;
  leaveVoiceRoom: (roomId: string) => void;
  requestStage: (roomId: string) => void;
  leaveStageSeat: (roomId: string) => void;
  approveHandRaise: (roomId: string, targetId: string) => void;
  emitRoomWebRTCSignal: (roomId: string, targetId: string, signal: any) => void;
  subscribeRoomWebRTCSignals: (callback: (payload: any) => void) => () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const getSocketServerUrl = (): string => {
  const hostUri = Constants.expoConfig?.hostUri ||
                  (Constants.manifest2 as any)?.extra?.expoGo?.developer?.toolUri ||
                  (Constants.manifest as any)?.hostUri;

  if (hostUri) {
    const cleanHost = hostUri.replace('exp://', '');
    const ip = cleanHost.split(':')[0];
    return `http://${ip}:3000`;
  }
  return 'http://localhost:3000';
};

export const SOCKET_SERVER_URL = getSocketServerUrl();
console.log('Connecting to Socket Server at:', SOCKET_SERVER_URL);

interface AppProviderProps {
  children: ReactNode;
}

export const AppProvider: React.FC<AppProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User>({
    name: '',
    profession: 'Software Developer',
    bio: '',
    avatar: '✨',
  });
  const [isOnboarded, setIsOnboarded] = useState<boolean>(false);
  const [friends, setFriends] = useState<Friend[]>([]);

  const [socket, setSocket] = useState<Socket | null>(null);
  const [socketId, setSocketId] = useState<string | null>(null);
  const [proposalData, setProposalData] = useState<ProposalData | null>(null);
  const [matchData, setMatchData] = useState<MatchData | null>(null);
  const [callState, setCallState] = useState<CallState>({
    timeLeft: 45,
    isMuted: false,
    partnerMuted: false,
    status: 'connecting',
    friendStatus: 'none',
    callRoomId: null,
    partner: null,
    audioConnected: false,
  });

  const [voiceRooms, setVoiceRooms] = useState<VoiceRoom[]>([]);
  const [roomTopics, setRoomTopics] = useState<Topic[]>([]);
  const [currentRoom, setCurrentRoom] = useState<VoiceRoom | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  const webrtcSignalListenersRef = useRef<Set<(payload: any) => void>>(new Set());
  const roomWebRTCSignalListenersRef = useRef<Set<(payload: any) => void>>(new Set());

  useEffect(() => {
    if (!isOnboarded) return undefined;

    const socketClient = io(SOCKET_SERVER_URL, {
      transports: ['websocket'],
      forceNew: true,
    });

    socketClient.on('connect', () => {
      console.log('Socket Connected to Server:', socketClient.id);
      setSocketId(socketClient.id || null);
      socketClient.emit('getVoiceRooms');
    });

    socketClient.on('matchProposed', ({ proposedMatchId, partner, isInitiator, myId, partnerId }: any) => {
      setProposalData({ proposedMatchId, partner, isInitiator, myId, partnerId });
    });

    socketClient.on('matchApproved', ({ callRoomId, partner, isInitiator, myId, partnerId }: any) => {
      setProposalData(null);
      setMatchData({ callRoomId, partner, isInitiator });
      setCallState({
        timeLeft: 45,
        isMuted: false,
        partnerMuted: false,
        status: 'connecting',
        friendStatus: 'none',
        callRoomId,
        partner,
        myId,
        partnerId,
        isInitiator,
        audioConnected: false,
      });
    });

    socketClient.on('webrtc-signal', (payload: any) => {
      webrtcSignalListenersRef.current.forEach((listener) => listener(payload));
    });

    socketClient.on('room-webrtc-signal', (payload: any) => {
      roomWebRTCSignalListenersRef.current.forEach((listener) => listener(payload));
    });

    socketClient.on('matchRejected', ({ reason }: any) => {
      setProposalData(null);
    });

    socketClient.on('callExtended', ({ addedTime }: any) => {
      setCallState(prev => ({
        ...prev,
        timeLeft: prev.timeLeft + addedTime,
      }));
    });

    socketClient.on('friendRequestReceived', () => {
      setCallState(prev => ({
        ...prev,
        friendStatus: prev.friendStatus === 'requested' ? 'added' : 'received',
      }));
    });

    socketClient.on('friendRequestAccepted', ({ user: partnerUser }: any) => {
      setCallState(prev => ({ ...prev, friendStatus: 'added' }));
      if (partnerUser) {
        setFriends(prev => {
          if (!prev.some(f => f.name === partnerUser.name)) {
            return [...prev, partnerUser];
          }
          return prev;
        });
      }
    });

    socketClient.on('partnerMuteState', ({ isMuted }: any) => {
      setCallState(prev => ({ ...prev, partnerMuted: isMuted }));
    });

    socketClient.on('callEnded', () => {
      setCallState(prev => ({ ...prev, status: 'ended' }));
    });

    socketClient.on('voiceRoomsList', (rooms: VoiceRoom[]) => {
      setVoiceRooms(rooms);
    });

    socketClient.on('voiceRoomCreated', (room: VoiceRoom) => {
      setVoiceRooms(prev => {
        const exists = prev.some(r => r.id === room.id);
        if (exists) return prev.map(r => (r.id === room.id ? room : r));
        return [room, ...prev];
      });
    });

    socketClient.on('voiceRoomJoined', (room: VoiceRoom) => {
      setCurrentRoom(room);
      setRoomError(null);
    });

    socketClient.on('roomStateUpdated', (room: VoiceRoom) => {
      setCurrentRoom(room);
      setVoiceRooms(prev => prev.map(r => (r.id === room.id ? room : r)));
    });

    socketClient.on('voiceRoomLeft', () => {
      setCurrentRoom(null);
    });

    socketClient.on('voiceRoomError', ({ message }: any) => {
      setRoomError(message);
    });

    setSocket(socketClient);

    fetch(`${SOCKET_SERVER_URL}/api/rooms`)
      .then(res => res.json())
      .then(data => {
        if (data.rooms) setVoiceRooms(data.rooms);
        if (data.topics) setRoomTopics(data.topics);
      })
      .catch(() => {});

    return () => {
      socketClient.disconnect();
      setSocketId(null);
    };
  }, [isOnboarded]);

  const completeOnboarding = (profileData: User) => {
    setUser(profileData);
    setIsOnboarded(true);
  };

  const updateProfile = (profileData: User) => {
    setUser(profileData);
  };

  const joinMatchQueue = (filterName: string) => {
    if (!socket) return;
    setMatchData(null);
    setProposalData(null);
    socket.emit('joinQueue', { user, filter: filterName });
  };

  const leaveMatchQueue = () => {
    if (!socket) return;
    socket.emit('leaveQueue');
  };

  const approveProposedMatch = (proposedMatchId: string) => {
    if (!socket) return;
    socket.emit('approveMatch', { proposedMatchId });
  };

  const rejectProposedMatch = (proposedMatchId: string) => {
    if (!socket) return;
    socket.emit('rejectMatch', { proposedMatchId });
    setProposalData(null);
  };

  const extendMatchCall = (callRoomId: string) => {
    if (!socket) return;
    socket.emit('extendCall', { callRoomId });
  };

  const sendFriendRequest = (callRoomId: string) => {
    if (!socket) return;
    setCallState(prev => ({
      ...prev,
      friendStatus: prev.friendStatus === 'received' ? 'added' : 'requested',
    }));
    socket.emit('sendFriendRequest', { callRoomId });

    if (callState.friendStatus === 'received') {
      socket.emit('acceptFriendRequest', { callRoomId, user });
      setFriends(prev => {
        if (callState.partner && !prev.some(f => f.name === (callState.partner as User).name)) {
          return [...prev, callState.partner];
        }
        return prev;
      });
    }
  };

  const endMatchCall = (callRoomId: string) => {
    if (!socket) return;
    socket.emit('endCall', { callRoomId });
    setCallState(prev => ({ ...prev, status: 'ended' }));
  };

  const toggleMuteState = (callRoomId: string, isMutedVal: boolean) => {
    if (!socket) return;
    setCallState(prev => ({ ...prev, isMuted: isMutedVal }));
    socket.emit('toggleMute', { callRoomId, isMuted: isMutedVal });
  };

  const emitWebRTCSignal = (callRoomId: string, targetId: string, signal: any) => {
    if (!socket) return;
    socket.emit('webrtc-signal', { callRoomId, targetId, signal });
  };

  const subscribeWebRTCSignals = (callback: (payload: any) => void) => {
    webrtcSignalListenersRef.current.add(callback);
    return () => {
      webrtcSignalListenersRef.current.delete(callback);
    };
  };

  const setAudioConnected = (connected: boolean) => {
    setCallState(prev => ({
      ...prev,
      audioConnected: connected,
      status: connected ? 'connected' : prev.status,
    }));
  };

  const fetchVoiceRooms = () => {
    if (!socket) return;
    socket.emit('getVoiceRooms');
  };

  const createVoiceRoom = (title: string, topic: string, topicEmoji: string) => {
    if (!socket) return;
    socket.emit('createVoiceRoom', { title, topic, topicEmoji, user });
  };

  const joinVoiceRoom = (roomId: string) => {
    if (!socket) return;
    socket.emit('joinVoiceRoom', { roomId, user });
  };

  const leaveVoiceRoom = (roomId: string) => {
    if (!socket) return;
    socket.emit('leaveVoiceRoom', { roomId });
    setCurrentRoom(null);
  };

  const requestStage = (roomId: string) => {
    if (!socket) return;
    socket.emit('requestStage', { roomId, user });
  };

  const leaveStageSeat = (roomId: string) => {
    if (!socket) return;
    socket.emit('leaveStageSeat', { roomId, user });
  };

  const approveHandRaise = (roomId: string, targetId: string) => {
    if (!socket) return;
    socket.emit('approveHandRaise', { roomId, targetId });
  };

  const emitRoomWebRTCSignal = (roomId: string, targetId: string, signal: any) => {
    if (!socket) return;
    socket.emit('room-webrtc-signal', { roomId, targetId, signal });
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
        friends,
        socketId,
        proposalData,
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
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
