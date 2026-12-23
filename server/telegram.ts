export function isTelegramConfigured(chatIdOverride?: string): boolean {
  return Boolean(
    process.env.TELEGRAM_BOT_TOKEN && (chatIdOverride?.trim() || process.env.TELEGRAM_CHAT_ID)
  );
}

export interface DiscoveredTelegramChat {
  chatId: string;
  type: string;
  label: string;
  username?: string;
}

export async function discoverTelegramChats(botTokenOverride?: string): Promise<{
  ok: boolean;
  botUsername?: string;
  botId?: string;
  chats: DiscoveredTelegramChat[];
  reason?: string;
}> {
  const token = botTokenOverride?.trim() || process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return {
      ok: false,
      chats: [],
      reason: 'Bot Token이 설정되지 않았습니다. 테스트용 Bot Token을 입력하거나 환경변수에 설정하세요.',
    };
  }

  try {
    const meRes = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    const meJson = (await meRes.json()) as {
      ok: boolean;
      description?: string;
      result?: { id: number; username?: string; first_name?: string };
    };
    if (!meRes.ok || !meJson.ok || !meJson.result) {
      return {
        ok: false,
        chats: [],
        reason: `Bot Token 확인 실패: ${meJson.description ?? meRes.status}`,
      };
    }

    const botUsername = meJson.result.username;
    const botId = String(meJson.result.id);

    interface TelegramChatInfo {
      id: number;
      type: string;
      first_name?: string;
      last_name?: string;
      username?: string;
      title?: string;
    }

    const updRes = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=25`);
    const updJson = (await updRes.json()) as {
      ok: boolean;
      description?: string;
      result?: Array<{
        message?: { chat?: TelegramChatInfo };
        my_chat_member?: { chat?: TelegramChatInfo };
        channel_post?: { chat?: TelegramChatInfo };
      }>;
    };

    if (!updRes.ok || !updJson.ok) {
      return {
        ok: false,
        botUsername,
        botId,
        chats: [],
        reason: `getUpdates 조회 실패: ${updJson.description ?? updRes.status}`,
      };
    }

    const chatMap = new Map<string, DiscoveredTelegramChat>();
    for (const u of updJson.result ?? []) {
      const chat = u.message?.chat ?? u.my_chat_member?.chat ?? u.channel_post?.chat;
      if (!chat) continue;
      const idStr = String(chat.id);
      if (idStr === botId) continue;
      const nameParts = [chat.title, chat.first_name, chat.last_name].filter(Boolean).join(' ');
      chatMap.set(idStr, {
        chatId: idStr,
        type: chat.type,
        label: nameParts || (chat.username ? `@${chat.username}` : idStr),
        username: chat.username,
      });
    }

    return {
      ok: true,
      botUsername,
      botId,
      chats: Array.from(chatMap.values()),
    };
  } catch (err) {
    return {
      ok: false,
      chats: [],
      reason: `네트워크 오류: ${err instanceof Error ? err.message : '알 수 없는 오류'}`,
    };
  }
}

export async function sendTelegramAlert(
  text: string,
  override?: { botToken?: string; chatId?: string }
): Promise<{ sent: boolean; reason?: string }> {
  const token = override?.botToken?.trim() || process.env.TELEGRAM_BOT_TOKEN;
  const chatId = override?.chatId?.trim() || process.env.TELEGRAM_CHAT_ID;
  if (!token) {
    return {
      sent: false,
      reason: 'TELEGRAM_BOT_TOKEN이 설정되지 않았습니다. 테스트용 Bot Token을 입력하거나 .env에 설정하세요.',
    };
  }
  if (!chatId) {
    return {
      sent: false,
      reason: '텔레그램 Chat ID가 비어 있습니다. 숫자 Chat ID를 입력하거나 "Chat ID 자동 조회"를 눌러보세요.',
    };
  }
  if (chatId.startsWith('@')) {
    return {
      sent: false,
      reason:
        '개인 채팅에는 @아이디 대신 숫자 Chat ID가 필요합니다. 봇에게 메시지를 보낸 뒤 "Chat ID 자동 조회" 버튼을 눌러 숫자 ID를 찾으세요.',
    };
  }
  if (chatId === token.split(':')[0]) {
    return {
      sent: false,
      reason:
        '입력한 ID는 봇 자신의 ID입니다. 본인 계정의 Chat ID를 입력하거나 "Chat ID 자동 조회" 버튼을 눌러주세요.',
    };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: false,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      if (errText.includes('chat not found')) {
        return {
          sent: false,
          reason: `Telegram API 오류 (400): chat not found — 텔레그램에서 먼저 해당 봇과 대화를 1회 시작(/start)한 뒤 "Chat ID 자동 조회"를 눌러 숫자 ID를 선택하세요.`,
        };
      }
      return { sent: false, reason: `Telegram API 오류 (${res.status}): ${errText}` };
    }
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      reason: `네트워크 오류: ${err instanceof Error ? err.message : '알 수 없는 오류'}`,
    };
  }
}
