import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ButtonStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export function buildAutoRoleListContainer(guildId: string, filter: string, page: number) {
  const data = StorageManager.getGuildData(guildId);
  const filtered = filter === "all" ? data.autoRoles : data.autoRoles.filter((r) => r.target === filter);
  const perPage = 6;
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const slice = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const lines =
    slice.length > 0
      ? slice.map((r, i) => `${(safePage - 1) * perPage + i + 1}. <@&${r.roleId}> — 대상: \`${r.target}\` (ID: \`${r.id}\`)`)
      : ["등록된 자동 역할이 없습니다."];

  return ComponentsV2Builder.container(
    [
      ComponentsV2Builder.text(
        `# ${EMOJI_STRINGS.SETTINGS} 자동 역할 목록\n• **필터:** \`${filter}\` | **페이지:** ${safePage} / ${totalPages} (총 ${filtered.length}개)\n\n${lines.join("\n")}`
      ),
      ComponentsV2Builder.separator(true, 1),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.stringSelect(
          "autorole_list_filter",
          [
            { label: "전체", value: "all", default: filter === "all" },
            { label: "일반 유저 (human)", value: "human", default: filter === "human" },
            { label: "봇 (bot)", value: "bot", default: filter === "bot" },
            { label: "모두 (all)", value: "all_target", default: filter === "all_target" },
          ],
          "대상 필터 선택"
        )
      ),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.emojiButton("PREV", `autorole_page_${filter}_${Math.max(1, safePage - 1)}`, {
          disabled: safePage <= 1,
        }),
        ComponentsV2Builder.emojiButton("NEXT", `autorole_page_${filter}_${Math.min(totalPages, safePage + 1)}`, {
          disabled: safePage >= totalPages,
        }),
        ComponentsV2Builder.emojiButton("RELOAD", `autorole_page_${filter}_${safePage}`)
      ),
    ],
    0x5865f2
  );
}

export function buildAutoMessageListContainer(guildId: string, filter: string, page: number) {
  const data = StorageManager.getGuildData(guildId);
  const filtered =
    filter === "all"
      ? data.autoMessages
      : filter === "enabled"
      ? data.autoMessages.filter((m) => m.enabled)
      : data.autoMessages.filter((m) => !m.enabled);
  const perPage = 5;
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const slice = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const lines =
    slice.length > 0
      ? slice.map(
          (m, i) =>
            `${(safePage - 1) * perPage + i + 1}. \`${m.id}\` | <#${m.channelId}> | ${m.intervalMinutes}분 | 상태: **${
              m.enabled ? "활성" : "중지됨"
            }**\n   └ ${m.content.slice(0, 60)}${m.content.length > 60 ? "..." : ""}`
        )
      : ["등록된 자동 메시지가 없습니다."];

  return ComponentsV2Builder.container(
    [
      ComponentsV2Builder.text(
        `# ${EMOJI_STRINGS.SETTINGS} 자동 메시지 목록\n• **필터:** \`${filter}\` | **페이지:** ${safePage} / ${totalPages} (총 ${filtered.length}개)\n\n${lines.join("\n")}`
      ),
      ComponentsV2Builder.separator(true, 1),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.stringSelect(
          "automsg_list_filter",
          [
            { label: "전체", value: "all", default: filter === "all" },
            { label: "활성화됨", value: "enabled", default: filter === "enabled" },
            { label: "중지됨", value: "paused", default: filter === "paused" },
          ],
          "상태 필터 선택"
        )
      ),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.emojiButton("PREV", `automsg_page_${filter}_${Math.max(1, safePage - 1)}`, {
          disabled: safePage <= 1,
        }),
        ComponentsV2Builder.emojiButton("NEXT", `automsg_page_${filter}_${Math.min(totalPages, safePage + 1)}`, {
          disabled: safePage >= totalPages,
        }),
        ComponentsV2Builder.emojiButton("RELOAD", `automsg_page_${filter}_${safePage}`)
      ),
    ],
    0x5865f2
  );
}

export const automationCommands = [
  // 1. /가입안내설정 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("가입안내설정")
      .setDescription("셀렉트와 모달로 가입 안내 채널/문구/상태를 설정하고 미리보기 후 저장합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const data = StorageManager.getGuildData(interaction.guild.id);
      const w = data.welcome;

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SETTINGS} 가입 안내 설정\n• **현재 상태:** ${w.enabled ? "활성" : "비활성"}\n• **현재 채널:** ${w.channelId ? `<#${w.channelId}>` : "미지정"}\n• **현재 문구:**\n> ${w.messageTemplate}\n\n채널을 선택하고 모달로 문구를 입력하면 **변경 전/후 비교 화면**을 거쳐 완료 버튼을 눌렀을 때만 DB에 저장됩니다.`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.channelSelect("welcome_cfg_channel", "가입 안내 채널 선택")
          ),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.button("환영 문구/활성여부 입력", "welcome_cfg_modal", ButtonStyle.Primary),
            ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 2. /가입환영문구 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("가입환영문구")
      .setDescription("현재 가입 환영 문구와 비교한 뒤 새 문구를 적용합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) =>
        opt.setName("문구").setDescription("새 환영 문구 ({user}, {server}, {count} 치환 지원)").setRequired(true)
      ),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const nextMsg = interaction.options.getString("문구", true).trim();
      const data = StorageManager.getGuildData(interaction.guild.id);
      const prevMsg = data.welcome.messageTemplate;

      if (nextMsg.length > 1500) {
        await interaction.reply({ content: "환영 문구는 1500자를 초과할 수 없습니다.", ephemeral: true });
        return;
      }

      if (nextMsg === prevMsg) {
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.EXCLAMATION} 변경된 내용이 없습니다\n현재 설정된 환영 문구와 동일합니다.`
            ),
          ],
          0xfee75c
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      data.welcome.messageTemplate = nextMsg;
      StorageManager.saveGuildData(data);
      StorageManager.recordOperation(interaction.guild.id, "welcome_msg_update", interaction.user.id, "가입 환영 문구 변경");

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.CHECK} 가입 환영 문구 변경 완료\n• **변경 전:** ${prevMsg}\n• **변경 후:** ${nextMsg}`
          ),
        ],
        0x57f287
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 3. /퇴장안내설정 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("퇴장안내설정")
      .setDescription("셀렉트와 모달로 퇴장 안내 채널/문구/상태를 설정하고 미리보기 후 저장합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const data = StorageManager.getGuildData(interaction.guild.id);
      const g = data.goodbye;

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SETTINGS} 퇴장 안내 설정\n• **현재 상태:** ${g.enabled ? "활성" : "비활성"}\n• **현재 채널:** ${g.channelId ? `<#${g.channelId}>` : "미지정"}\n• **현재 문구:**\n> ${g.messageTemplate}\n\n채널을 선택하고 모달로 문구를 입력하면 **변경 전/후 비교 화면**을 거쳐 완료 버튼을 눌렀을 때만 DB에 저장됩니다.`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.channelSelect("goodbye_cfg_channel", "퇴장 안내 채널 선택")
          ),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.button("퇴장 문구/활성여부 입력", "goodbye_cfg_modal", ButtonStyle.Primary),
            ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 4. /자동역할설정 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("자동역할설정")
      .setDescription("입장 시 자동 지급할 역할과 대상을 선택해 미리보기 후 저장합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.ADD} 자동 역할 설정\n1. 아래에서 자동 지급할 **역할**을 선택하세요.\n2. 이어서 적용 대상(전체/일반유저/봇)을 선택하고 변경 내역을 확인한 뒤 **완료**를 누르면 저장됩니다.`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.roleSelect("autorole_cfg_role", "자동 지급할 역할 선택")
          ),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.stringSelect(
              "autorole_cfg_target",
              [
                { label: "일반 멤버만 (human)", value: "human", default: true },
                { label: "봇만 (bot)", value: "bot" },
                { label: "모든 멤버 (all)", value: "all" },
              ],
              "적용 대상 선택"
            )
          ),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.emojiButton("NEXT", "autorole_cfg_preview"),
            ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 5. /자동역할목록 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("자동역할목록")
      .setDescription("등록된 자동 역할을 조건별로 페이지 단위 조회합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const container = buildAutoRoleListContainer(interaction.guild.id, "all", 1);
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 6. /자동역할삭제 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("자동역할삭제")
      .setDescription("대상 자동 역할의 연결 기능과 영향 멤버 수를 확인한 뒤 삭제합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addRoleOption((opt) => opt.setName("역할").setDescription("삭제할 자동 역할").setRequired(true)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const role = interaction.options.getRole("역할", true);
      const data = StorageManager.getGuildData(interaction.guild.id);
      const existing = data.autoRoles.find((r) => r.roleId === role.id);

      if (!existing) {
        await interaction.reply({ content: `<@&${role.id}> 역할은 자동 역할에 등록되어 있지 않습니다.`, ephemeral: true });
        return;
      }

      const linkedVerify = Object.entries(data.verification.roleMappings || {})
        .filter(([, rid]) => rid === role.id)
        .map(([m]) => m);
      const affectedMembers = interaction.guild.members.cache.filter((m) => m.roles.cache.has(role.id)).size;

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.EXCLAMATION} 자동 역할 삭제 확인\n\n` +
              `• **삭제 대상:** <@&${role.id}> (규칙 ID: \`${existing.id}\`)\n` +
              `• **적용 대상:** \`${existing.target}\`\n` +
              `• **현재 역할 보유 멤버:** ${affectedMembers}명\n` +
              `• **연결된 기능:** ${linkedVerify.length > 0 ? `인증 수단(${linkedVerify.join(", ")})` : "없음"}\n\n` +
              `확인 버튼을 누르기 전에는 실제 데이터가 변경되지 않습니다.`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.emojiButton("CHECK", `confirm_autorole_del_${role.id}`, { style: ButtonStyle.Danger }),
            ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
          ),
        ],
        0xed4245
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 7. /자동메시지설정 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("자동메시지설정")
      .setDescription("정기 자동 메시지를 채널/간격/내용으로 설정하고 미리보기 후 저장합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.ADD} 자동 메시지 설정\n1. 전송할 채널을 선택하세요.\n2. 아래 버튼을 눌러 전송 간격(분)과 메시지 본문을 입력하면 **변경 전/후 비교 미리보기**로 이동합니다.`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.channelSelect("automsg_cfg_channel", "메시지를 전송할 채널 선택")
          ),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.button("간격/본문 입력", "automsg_cfg_modal", ButtonStyle.Primary),
            ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 8. /자동메시지목록 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("자동메시지목록")
      .setDescription("등록된 자동 메시지를 상태별로 페이지 단위 조회합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const container = buildAutoMessageListContainer(interaction.guild.id, "all", 1);
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 9. /자동메시지중지 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("자동메시지중지")
      .setDescription("자동 메시지의 현재 상태를 비교한 뒤 중지하거나 재개합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) => opt.setName("메시지id").setDescription("대상 자동 메시지 ID").setRequired(true)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const msgId = interaction.options.getString("메시지id", true);
      const data = StorageManager.getGuildData(interaction.guild.id);
      const target = data.autoMessages.find((m) => m.id === msgId);

      if (!target) {
        await interaction.reply({ content: `ID \`${msgId}\` 에 해당하는 자동 메시지를 찾을 수 없습니다.`, ephemeral: true });
        return;
      }

      if (!target.enabled) {
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.EXCLAMATION} 이미 중지된 메시지입니다\n\`${msgId}\` 자동 메시지는 이미 중지 상태입니다.`
            ),
          ],
          0xfee75c
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      target.enabled = false;
      StorageManager.saveGuildData(data);
      StorageManager.recordOperation(interaction.guild.id, "automessage_pause", interaction.user.id, `자동메시지 중지 (${msgId})`, msgId);

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.CHECK} 자동 메시지 중지 완료\n• **메시지 ID:** \`${msgId}\`\n• **상태 변경:** \`활성\` → \`중지됨\``
          ),
        ],
        0x57f287
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },
];
