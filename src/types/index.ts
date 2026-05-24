export interface User {
  name: string;
  profession: string;
  bio: string;
  avatar: string;
}

export interface Friend extends User {}

export interface CallState {
  timeLeft: number;
  isMuted: boolean;
  partnerMuted: boolean;
  status: 'connecting' | 'connected' | 'ended';
  friendStatus: 'none' | 'requested' | 'received' | 'added';
  callRoomId: string | null;
  partner: User | null;
  audioConnected: boolean;
  myId?: string;
  partnerId?: string;
  isInitiator?: boolean;
}

export interface ProposalData {
  proposedMatchId: string;
  partner: User;
  isInitiator: boolean;
  myId: string;
  partnerId: string;
}

export interface RoomParticipant {
  id: string;
  name: string;
  avatar: string;
  profession: string;
}

export interface VoiceRoom {
  id: string;
  title: string;
  topic: string;
  topicEmoji: string;
  host: User | RoomParticipant;
  activeSpeakers: RoomParticipant[];
  listeners: RoomParticipant[];
  handRaises: RoomParticipant[];
  listenersCount: number;
  totalCount: number;
  createdAt?: number;
}
