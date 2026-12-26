export interface User {
  /** Generated on the device the first time the app runs; stable across reconnects. */
  id?: string;
  name: string;
  profession: string;
  bio: string;
  avatar: string;
}

export interface Friend extends User {
  addedAt?: number;
}

export interface BlockedUser {
  id: string;
  name: string;
  avatar: string;
}

export type CallEndReason = "self" | "partnerLeft" | "timeout" | "connectionLost" | "failed";

export interface CallState {
  timeLeft: number;
  isMuted: boolean;
  partnerMuted: boolean;
  status: "connecting" | "connected" | "ended";
  endReason?: CallEndReason;
  friendStatus: "none" | "requested" | "received" | "added";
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
  expiresInMs?: number;
  partnerApproved?: boolean;
}

export interface RoomParticipant {
  id: string;
  userId?: string;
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
  /** Socket id of the current moderator (first speaker). */
  hostId?: string | null;
  activeSpeakers: RoomParticipant[];
  listeners: RoomParticipant[];
  handRaises: RoomParticipant[];
  listenersCount: number;
  totalCount: number;
  maxSpeakers?: number;
  persistent?: boolean;
  createdAt?: number;
}
