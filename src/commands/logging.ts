import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ButtonStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";
import { LOG_EVENT_LABELS } from "../services/logging.js";
import { LogEventType } from "../types/index.js";

export function buildLoggingConfigContainer(guildId: string) {
  const data = StorageManager.getGuildData(guildId);
  const logCfg = data.logging || { enabled: true, channels: {} };
  const keys = Object.keys(LOG_EVENT_LABELS) as LogEventType[];

  const lines = keys.map((k) => {
    const chId = logCfg.channels?.[k];
    return `• **${LOG_EVENT_LABELS[k]}:** ${chId ? `<#${chId}>` : "미지정"}`;
  });

  return ComponentsV2Builder.container(
    [
      ComponentsV2Builder.text(
        `# ${EMOJI_STRINGS.SETTINGS} 개별 이벤트 로그 채널 설정\n• **전체 로깅:** ${logCfg.enabled ? "활성화됨" : "비활성"}\n\n${lines.join("\n")}\n\n아래 메뉴에서 **로그 유형**을 선택한 뒤 전송할 채널을 지정하세요.`
      ),
      ComponentsV2Builder.separator(true, 1),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.stringSelect(
          "logcfg_event_select",
          keys.map((k) => ({
            label: LOG_EVENT_LABELS[k],
            value: k,
            description: logCfg.channels?.[k] ? `현재: #${logCfg.channels[k]}` : "채널 미지정",
          })),
          "채널을 지정할 로그 이벤트를 선택하세요"
        )
      ),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.button(logCfg.enabled ? "로깅 끄기" : "로깅 켜기", "logcfg_toggle_all", ButtonStyle.Secondary),
        ComponentsV2Builder.button("현재 채널에 전체 일괄 지정", "logcfg_bind_all_here", ButtonStyle.Primary),
        ComponentsV2Builder.emojiButton("RELOAD", "logcfg_refresh")
      ),
    ],
    0x5865f2
  );
}

export const loggingCommands = [
  // 1. /로그설정 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("로그설정")
      .setDescription("18종 서버 이벤트별 개별 로그 채널을 지정하고 관리합니다. (관리자 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "관리자 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const container = buildLoggingConfigContainer(interaction.guild.id);
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 2. /안티레이드 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("안티레이드")
      .setDescription("신규 계정 격리, 동시 입장 락다운, 단축URL/피싱/욕설 필터를 설정합니다. (관리자 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "관리자 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const data = StorageManager.getGuildData(interaction.guild.id);
      const ar = data.antiRaid;

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.EXCLAMATION} 안티레이드 & 보안 방어 설정\n` +
              `• **안티레이드 보호:** ${ar.enabled ? "활성화" : "비활성"}\n` +
              `• **신규 계정 최소 가입일:** ${ar.minAccountAgeDays}일 미만 차단/격리\n` +
              `• **대규모 테러 감지:** ${ar.raidWindowSeconds}초 내 ${ar.raidJoinThreshold}명 입장 시 경보\n` +
              `• **단축URL/피싱 차단:** ${ar.blockShortUrls ? "ON" : "OFF"} | **초대링크 차단:** ${ar.blockInvites ? "ON" : "OFF"}\n` +
              `• **변형 욕설 필터:** ${ar.profanityFilter ? "ON" : "OFF"} | **고스트 핑 로그:** ${ar.ghostPingLog ? "ON" : "OFF"}\n` +
              `• **정규식 블랙리스트:** ${ar.regexBlacklist?.length || 0}개 등록`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.button(ar.enabled ? "안티레이드 끄기" : "안티레이드 켜기", "antiraid_toggle_main", ButtonStyle.Primary),
            ComponentsV2Builder.button("임계치/정규식 설정", "antiraid_modal", ButtonStyle.Secondary),
            ComponentsV2Builder.button("피싱/욕설/고스트핑 토글", "antiraid_toggle_filters", ButtonStyle.Secondary)
          ),
        ],
        0xed4245
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },
];

