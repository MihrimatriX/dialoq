export interface BackendUser {
  /** Client-generated stable id (survives reconnects, used to dedupe friends). */
  id?: string;
  name: string;
  avatar: string;
  profession: string;
  bio: string;
}

export interface QueueEntry {
  socketId: string;
  user: BackendUser;
  filter: string;
  /** User ids this person blocked; never matched with them. */
  blockedIds: Set<string>;
  joinedAt: number;
}

export interface Participant {
  socketId: string;
  user: BackendUser;
}

export interface ProposalParticipant extends Participant {
  approved: boolean;
}

export interface ActiveProposal {
  id: string;
  user1: ProposalParticipant;
  user2: ProposalParticipant;
  timeout: NodeJS.Timeout;
}

export interface ActiveCall {
  id: string;
  user1: Participant;
  user2: Participant;
  /** Socket ids that pressed "add friend" during this call. */
  friendRequests: Set<string>;
  friendshipConfirmed: boolean;
  startedAt: number;
}

export interface VoiceRoom {
  id: string;
  title: string;
  topic: string;
  topicEmoji: string;
  host: BackendUser;
  /** speakers[0] is the moderator who can approve raised hands. */
  speakers: Participant[];
  listeners: Participant[];
  /** Socket ids of listeners waiting to be invited on stage, oldest first. */
  handRaises: string[];
  /** People the moderator removed; they can come back once the room has emptied. */
  bannedIds: Set<string>;
  /** Seed rooms stay open even when empty. */
  persistent: boolean;
  createdAt: number;
}

export interface SocketData {
  proposalId?: string;
  callId?: string;
  /** Latest call whose partner can still be reported (once). */
  reportableCall?: { id: string; me: Participant; partner: Participant };
  voiceRoomId?: string;
}

export interface UserReport {
  at: string;
  callId: string;
  reporter: BackendUser;
  reported: BackendUser;
}

export interface Topic {
  id: string;
  label: string;
  emoji: string;
}
