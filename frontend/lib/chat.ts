import type { RoomMember } from "@/types";

export function formatRoomMembersMessage(members: RoomMember[] | null | undefined): string {
  if (!members || members.length === 0) return "No one in the room.";
  if (members.length === 1) return "You are alone in the room right now.";

  const names = members.map((member) =>
    member.is_host ? `${member.username} (host)` : member.username
  );

  return `In the room: ${names.join(", ")}`;
}
