import React, { createContext, useState, useContext, useEffect, useRef } from 'react';
import io from 'socket.io-client';
import Constants from 'expo-constants';

const AppContext = createContext();

const getSocketServerUrl = () => {
  const hostUri = Constants.expoConfig?.hostUri ||
                  Constants.manifest2?.extra?.expoGo?.developer?.toolUri ||
                  Constants.manifest?.hostUri;

  if (hostUri) {
    const cleanHost = hostUri.replace('exp://', '');
    const ip = cleanHost.split(':')[0];
    return `http://${ip}:3000`;
  }
  return 'http://localhost:3000';
};

export const SOCKET_SERVER_URL = getSocketServerUrl();
console.log('Connecting to Socket Server at:', SOCKET_SERVER_URL);

export const AppProvider = ({ children }) => {
  const [user, setUser] = useState({
    name: '',
    profession: 'Software Developer',
    bio: '',
    avatar: '✨',
  });
  const [isOnboarded, setIsOnboarded] = useState(false);
  const [friends, setFriends] = useState([]);

  const [socket, setSocket] = useState(null);
  const [socketId, setSocketId] = useState(null);
  const [proposalData, setProposalData] = useState(null);
  const [matchData, setMatchData] = useState(null);
  const [callState, setCallState] = useState({
    timeLeft: 45,
    isMuted: false,
    partnerMuted: false,
    status: 'connecting',
    friendStatus: 'none',
    callRoomId: null,
    partner: null,
    audioConnected: false,
  });

  const [voiceRooms, setVoiceRooms] = useState([]);
  const [roomTopics, setRoomTopics] = useState([]);
  const [currentRoom, setCurrentRoom] = useState(null);
  const [roomError, setRoomError] = useState(null);

  const webrtcSignalListenersRef = useRef(new Set());
  const roomWebRTCSignalListenersRef = useRef(new Set());

  useEffect(() => {
    if (!isOnboarded) return undefined;

    const socketClient = io(SOCKET_SERVER_URL, {
      transports: ['websocket'],
      forceNew: true,
    });

    socketClient.on('connect', () => {
      console.log('Socket Connected to Server:', socketClient.id);
      setSocketId(socketClient.id);
      socketClient.emit('getVoiceRooms');
    });

    socketClient.on('matchProposed', ({ proposedMatchId, partner, isInitiator, myId, partnerId }) => {
      setProposalData({ proposedMatchId, partner, isInitiator, myId, partnerId });
    });

    socketClient.on('matchApproved', ({ callRoomId, partner, isInitiator, myId, partnerId }) => {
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

    socketClient.on('webrtc-signal', (payload) => {
      webrtcSignalListenersRef.current.forEach((listener) => listener(payload));
    });

    socketClient.on('room-webrtc-signal', (payload) => {
      roomWebRTCSignalListenersRef.current.forEach((listener) => listener(payload));
    });

    socketClient.on('matchRejected', ({ reason }) => {
      setProposalData(null);
    });

    socketClient.on('callExtended', ({ addedTime }) => {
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

    socketClient.on('friendRequestAccepted', ({ user: partnerUser }) => {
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

    socketClient.on('partnerMuteState', ({ isMuted }) => {
      setCallState(prev => ({ ...prev, partnerMuted: isMuted }));
    });

    socketClient.on('callEnded', () => {
      setCallState(prev => ({ ...prev, status: 'ended' }));
    });

    socketClient.on('voiceRoomsList', (rooms) => {
      setVoiceRooms(rooms);
    });

    socketClient.on('voiceRoomCreated', (room) => {
      setVoiceRooms(prev => {
        const exists = prev.some(r => r.id === room.id);
        if (exists) return prev.map(r => (r.id === room.id ? room : r));
        return [room, ...prev];
      });
    });

    socketClient.on('voiceRoomJoined', (room) => {
      setCurrentRoom(room);
      setRoomError(null);
    });

    socketClient.on('roomStateUpdated', (room) => {
      setCurrentRoom(room);
      setVoiceRooms(prev => prev.map(r => (r.id === room.id ? room : r)));
    });

    socketClient.on('voiceRoomLeft', () => {
      setCurrentRoom(null);
    });

    socketClient.on('voiceRoomError', ({ message }) => {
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

  const completeOnboarding = (profileData) => {
    setUser(profileData);
    setIsOnboarded(true);
  };

  const updateProfile = (profileData) => {
    setUser(profileData);
  };

  const joinMatchQueue = (filterName) => {
    if (!socket) return;
    setMatchData(null);
    setProposalData(null);
    socket.emit('joinQueue', { user, filter: filterName });
  };

  const leaveMatchQueue = () => {
    if (!socket) return;
    socket.emit('leaveQueue');
  };

  const approveProposedMatch = (proposedMatchId) => {
    if (!socket) return;
    socket.emit('approveMatch', { proposedMatchId });
  };

  const rejectProposedMatch = (proposedMatchId) => {
    if (!socket) return;
    socket.emit('rejectMatch', { proposedMatchId });
    setProposalData(null);
  };

  const extendMatchCall = (callRoomId) => {
    if (!socket) return;
    socket.emit('extendCall', { callRoomId });
  };

  const sendFriendRequest = (callRoomId) => {
    if (!socket) return;
    setCallState(prev => ({
      ...prev,
      friendStatus: prev.friendStatus === 'received' ? 'added' : 'requested',
    }));
    socket.emit('sendFriendRequest', { callRoomId });

    if (callState.friendStatus === 'received') {
      socket.emit('acceptFriendRequest', { callRoomId, user });
      setFriends(prev => {
        if (!prev.some(f => f.name === callState.partner.name)) {
          return [...prev, callState.partner];
        }
        return prev;
      });
    }
  };

  const endMatchCall = (callRoomId) => {
    if (!socket) return;
    socket.emit('endCall', { callRoomId });
    setCallState(prev => ({ ...prev, status: 'ended' }));
  };

  const toggleMuteState = (callRoomId, isMuted) => {
    if (!socket) return;
    setCallState(prev => ({ ...prev, isMuted }));
    socket.emit('toggleMute', { callRoomId, isMuted });
  };

  const emitWebRTCSignal = (callRoomId, targetId, signal) => {
    if (!socket) return;
    socket.emit('webrtc-signal', { callRoomId, targetId, signal });
  };

  const subscribeWebRTCSignals = (callback) => {
    webrtcSignalListenersRef.current.add(callback);
    return () => webrtcSignalListenersRef.current.delete(callback);
  };

  const setAudioConnected = (connected) => {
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

  const createVoiceRoom = (title, topic, topicEmoji) => {
    if (!socket) return;
    socket.emit('createVoiceRoom', { title, topic, topicEmoji, user });
  };

  const joinVoiceRoom = (roomId) => {
    if (!socket) return;
    socket.emit('joinVoiceRoom', { roomId, user });
  };

  const leaveVoiceRoom = (roomId) => {
    if (!socket) return;
    socket.emit('leaveVoiceRoom', { roomId });
    setCurrentRoom(null);
  };

  const requestStage = (roomId) => {
    if (!socket) return;
    socket.emit('requestStage', { roomId, user });
  };

  const leaveStageSeat = (roomId) => {
    if (!socket) return;
    socket.emit('leaveStageSeat', { roomId, user });
  };

  const approveHandRaise = (roomId, targetId) => {
    if (!socket) return;
    socket.emit('approveHandRaise', { roomId, targetId });
  };

  const emitRoomWebRTCSignal = (roomId, targetId, signal) => {
    if (!socket) return;
    socket.emit('room-webrtc-signal', { roomId, targetId, signal });
  };

  const subscribeRoomWebRTCSignals = (callback) => {
    roomWebRTCSignalListenersRef.current.add(callback);
    return () => roomWebRTCSignalListenersRef.current.delete(callback);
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

export const useApp = () => useContext(AppContext);
