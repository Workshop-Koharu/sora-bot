import { Guild, TextChannel } from "discord.js";
import { StorageManager } from "../database/storage.js";
import { LogEventType } from "../types/index.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export const LOG_EVENT_LABELS: Record<LogEventType, string> = {
  messageDelete: "메시지 삭제",
  messageUpdate: "메시지 수정",
  messageBulkDelete: "메시지 대량 삭제",
  memberJoin: "멤버 입장",
  memberLeave: "멤버 퇴장",
  memberUpdate: "멤버 프로필/타임아웃 변경",
  memberRoleUpdate: "멤버 역할 변경",
  voiceState: "음성 채널 입퇴장/상태",
  channelUpdate: "채널 생성/삭제/수정",
  roleUpdate: "역할 생성/삭제/수정",
  moderation: "제재(경고/뮤트/킥/밴/잠금)",
  verification: "보안 인증(SMS/이메일/캡챠)",
  ticket: "고객지원 티켓",
  serverUpdate: "서버 설정/부스트 변경",
  inviteUpdate: "초대 링크 생성/삭제",
  webhookUpdate: "웹훅 변경 보안",
  levelUp: "레벨업 및 역할 승급",
  economy: "포인트/송금/상점 경제",
};

export class LogService {
  public static async sendLog(
    guild: Guild,
    eventType: LogEventType,
    payload: {
      title: string;
      description: string;
      color?: number;
      thumbnailUrl?: string;
    }
  ): Promise<void> {
    try {
      const data = StorageManager.getGuildData(guild.id);
      if (!data.logging?.enabled) return;

      const channelId = data.logging.channels?.[eventType];
      if (!channelId) return;

      const channel = (await guild.channels.fetch(channelId).catch(() => null)) as TextChannel | null;
      if (!channel || !channel.isTextBased()) return;

      const timestamp = Math.floor(Date.now() / 1000);
      const label = LOG_EVENT_LABELS[eventType] || eventType;

      const textBlock = `# ${EMOJI_STRINGS.SORA} [${label}] ${payload.title}\n${payload.description}\n\n• **기록 시각:** <t:${timestamp}:F>`;
      const topComponent = payload.thumbnailUrl
        ? ComponentsV2Builder.section(textBlock, { url: payload.thumbnailUrl })
        : ComponentsV2Builder.text(textBlock);

      const container = ComponentsV2Builder.container(
        [topComponent],
        payload.color ?? 0x5865f2
      );

      await channel.send(ComponentsV2Builder.formatMessage(container)).catch(() => {});
    } catch {
      // Never break main command execution due to log dispatch failure
    }
  }
}

