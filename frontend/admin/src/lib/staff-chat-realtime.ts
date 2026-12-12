import { io, type Socket } from "socket.io-client";

const SOCKET_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000"
).replace(/\/+$/, "");

export function createStaffChatRealtimeSocket(accessToken: string): Socket {
  return io(SOCKET_URL, {
    autoConnect: false,
    auth: { accessToken },
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1_000,
    reconnectionDelayMax: 10_000,
    timeout: 10_000,
  });
}

type JoinAcknowledgement = {
  ok: boolean;
  error?: string;
  conversationId?: string;
};

export function joinStaffChatRealtimeConversation(
  socket: Socket,
  conversationId: string,
): Promise<JoinAcknowledgement> {
  return new Promise(resolve => {
    socket.timeout(10_000).emit(
      "chat:conversation:join",
      { conversationId },
      (error: Error | null, acknowledgement?: JoinAcknowledgement) => {
        if (error) {
          resolve({ ok: false, error: "Joining the conversation timed out" });
          return;
        }

        resolve(acknowledgement ?? {
          ok: false,
          error: "No acknowledgement received",
        });
      },
    );
  });
}

export function leaveStaffChatRealtimeConversation(
  socket: Socket,
  conversationId: string,
): void {
  if (socket.connected) {
    socket.emit("chat:conversation:leave", { conversationId });
  }
}
