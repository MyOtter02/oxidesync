/** Map legacy Danish backend strings to English for display. */
const LEGACY_DANISH: Record<string, string> = {
  "Rummet er lukket af værten":
    "The room was closed by the host",
  "Rummet er lukket af værten. Du er sendt tilbage til start.":
    "The room was closed by the host. You have been sent back to home.",
  "Du blev fjernet fra rummet af værten.":
    "You were removed from the room by the host.",
  "Du er blevet udelukket fra dette rum og kan ikke tilslutte igen.":
    "You have been banned from this room and cannot join again.",
  "Ugyldig kode — rummet findes ikke":
    "Invalid code — room does not exist",
  "Kode skal være 6 tegn": "Code must be 6 characters",
  "Kunne ikke oprette rum": "Could not create room",
  "Ugyldig kode": "Invalid code",
  "Kunne ikke finde video": "Could not find video",
  "Kunne ikke sætte video": "Could not set video",
  "Kunne ikke afspille næste": "Could not play next",
  "Kunne ikke lukke rummet": "Could not close room",
  "Fil-upload er slået fra i dette rum":
    "File upload is disabled in this room",
  "Ugyldig video-URL": "Invalid video URL",
  "Tunnelen starter stadig — prøv igen om et øjeblik":
    "The tunnel is still starting — try again in a moment",
  "ngrok authtoken mangler — indsæt din nøgle i appen eller sæt NGROK_AUTHTOKEN":
    "ngrok authtoken missing — enter your key in the app or set NGROK_AUTHTOKEN",
};

const JOINED_RE = /^(.+) deltog$/;
const LEFT_RE = /^(.+) forlod rummet$/;
const REMOVED_RE = /^(.+) blev fjernet af værten$/;

export function normalizeServerMessage(message: string): string {
  const trimmed = message.trim();
  if (!trimmed) return message;

  const exact = LEGACY_DANISH[trimmed];
  if (exact) return exact;

  let m = trimmed.match(JOINED_RE);
  if (m) return `${m[1]} joined`;

  m = trimmed.match(LEFT_RE);
  if (m) return `${m[1]} left the room`;

  m = trimmed.match(REMOVED_RE);
  if (m) return `${m[1]} was removed by the host`;

  return message;
}
