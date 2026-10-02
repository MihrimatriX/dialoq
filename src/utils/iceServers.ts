export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/**
 * STUN is enough on most home networks. Mobile carriers and corporate NATs
 * usually need a TURN relay; configure one with the EXPO_PUBLIC_TURN_* vars.
 */
export function getIceServers(): IceServer[] {
  const servers: IceServer[] = [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  ];

  const turnUrl: string | undefined = process.env.EXPO_PUBLIC_TURN_URL;
  if (turnUrl) {
    servers.push({
      urls: turnUrl.split(",").map((url) => url.trim()).filter(Boolean),
      username: process.env.EXPO_PUBLIC_TURN_USERNAME,
      credential: process.env.EXPO_PUBLIC_TURN_CREDENTIAL,
    });
  }
  return servers;
}
