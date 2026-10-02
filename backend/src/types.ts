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
  /** Seed rooms stay open even when empty. */
  persistent: boolean;
  createdAt: number;
}

export interface SocketData {
  proposalId?: string;
  callId?: string;
  voiceRoomId?: string;
}

export interface Topic {
  id: string;
  label: string;
  emoji: string;
}
