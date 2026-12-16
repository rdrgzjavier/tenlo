type ContactRequestInput = {
  targetId: string;
  message: string;
  contactPreference: string;
  adultConfirmation: boolean;
  idempotencyKey?: string;
};

type ContactRequestResult =
  | { status: "sent"; eventId: string }
  | { status: "login" }
  | { status: "error"; error: string };

const unknownOutcome = "No hemos podido confirmar el envío. Revisa Mis solicitudes antes de volver a intentarlo.";

export async function submitContactRequest(input: ContactRequestInput, send = fetch): Promise<ContactRequestResult> {
  try {
    const response = await send("/api/connection-request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    });

    if (response.status === 401) return { status: "login" };

    const result = (await response.json().catch(() => null)) as { eventId?: unknown; error?: unknown } | null;
    if (response.ok && typeof result?.eventId === "string" && result.eventId.length > 0) {
      return { status: "sent", eventId: result.eventId };
    }
    if (!response.ok && response.status < 500 && typeof result?.error === "string" && result.error) {
      return { status: "error", error: result.error };
    }
  } catch {
    // A lost connection does not tell us whether the server saved the request.
  }

  return { status: "error", error: unknownOutcome };
}
