export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default' | null;
}

export async function sendExpoPushNotifications(messages: ExpoPushMessage[]): Promise<{
  sent: number;
}> {
  if (messages.length === 0) return { sent: 0 };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(messages),
      signal: controller.signal,
    });

    if (!res.ok) {
      return { sent: 0 };
    }
    return { sent: messages.length };
  } catch {
    return { sent: 0 };
  } finally {
    clearTimeout(timer);
  }
}
