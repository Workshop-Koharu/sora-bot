import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ChannelType,
  TextChannel,
  ButtonStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export const adminExtraCommands = [
  // 9. /공지전송 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("공지전송")
      .setDescription("지정 채널에 Discord Components V2 공식 공지사항을 전송합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) => opt.setName("제목").setDescription("공지 제목").setRequired(true))
      .addStringOption((opt) => opt.setName("내용").setDescription("공지 본문 (\\n으로 줄바꿈)").setRequired(true))
      .addChannelOption((opt) =>
        opt.setName("채널").setDescription("전송할 채널 (기본: 현재 채널)").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      )
      .addStringOption((opt) =>
        opt
          .setName("색상")
          .setDescription("강조 색상")
          .addChoices(
            { name: "인디고 (기본)", value: "5865f2" },
            { name: "에메랄드 (안내)", value: "57f287" },
            { name: "레드 (긴급)", value: "ed4245" },
            { name: "옐로우 (주의)", value: "fee75c" }
          )
      ),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const title = interaction.options.getString("제목", true);
      const body = interaction.options.getString("내용", true).replace(/\\n/g, "\n");
      const ch = (interaction.options.getChannel("채널") || interaction.channel) as TextChannel;
      const colorHex = interaction.options.getString("색상") || "5865f2";
      const accent = parseInt(colorHex, 16);

      if (!ch || !ch.isTextBased()) {
        await interaction.reply({ content: "유효한 텍스트 채널이 아닙니다.", ephemeral: true });
        return;
      }

      const panel = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(`# ${EMOJI_STRINGS.KCS} ${title}\n\n${body}`),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.text(`작성: <@${interaction.user.id}> • <t:${Math.floor(Date.now() / 1000)}:F>`),
        ],
        accent
      );

      await ch.send(ComponentsV2Builder.formatMessage(panel));
      StorageManager.recordOperation(interaction.guild.id, "announcement_send", interaction.user.id, `공지 전송: ${title}`, ch.id);
      await interaction.reply({ content: `${EMOJI_STRINGS.CHECK} <#${ch.id}> 에 공지사항을 전송했습니다.`, ephemeral: true });
    },
  },

  // 10. /역할선택패널 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("역할선택패널")
      .setDescription("멤버가 셀렉트 메뉴로 스스로 역할을 선택/해제할 수 있는 패널을 생성합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) => opt.setName("제목").setDescription("패널 제목").setRequired(true))
      .addRoleOption((opt) => opt.setName("역할1").setDescription("선택 역할 1").setRequired(true))
      .addRoleOption((opt) => opt.setName("역할2").setDescription("선택 역할 2"))
      .addRoleOption((opt) => opt.setName("역할3").setDescription("선택 역할 3"))
      .addRoleOption((opt) => opt.setName("역할4").setDescription("선택 역할 4"))
      .addChannelOption((opt) => opt.setName("채널").setDescription("게시할 채널 (기본: 현재 채널)").addChannelTypes(ChannelType.GuildText)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const title = interaction.options.getString("제목", true);
      const ch = (interaction.options.getChannel("채널") || interaction.channel) as TextChannel;
      const roles = [
        interaction.options.getRole("역할1", true),
        interaction.options.getRole("역할2"),
        interaction.options.getRole("역할3"),
        interaction.options.getRole("역할4"),
      ].filter((r): r is NonNullable<typeof r> => Boolean(r));

      const panelId = `rp_${Date.now()}`;
      const data = StorageManager.getGuildData(interaction.guild.id);
      if (!data.rolePanels) data.rolePanels = [];
      data.rolePanels.push({
        id: panelId,
        channelId: ch.id,
        title,
        roleIds: roles.map((r) => r.id),
      });
      StorageManager.saveGuildData(data);

      const panel = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} ${title}\n아래 메뉴에서 원하는 역할을 선택하면 즉시 지급되거나(미보유 시) 해제됩니다(보유 시).\n\n` +
              roles.map((r) => `• <@&${r.id}>`).join("\n")
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.stringSelect(
              `selfrole_select_${panelId}`,
              roles.map((r) => ({ label: r.name, value: r.id, description: `${r.name} 역할 토글` })),
              "지급/해제할 역할을 선택하세요",
              1,
              roles.length
            )
          ),
        ],
        0x5865f2
      );

      await ch.send(ComponentsV2Builder.formatMessage(panel));
      await interaction.reply({ content: `${EMOJI_STRINGS.CHECK} <#${ch.id}> 에 역할 선택 패널을 생성했습니다.`, ephemeral: true });
    },
  },

  // 11. /음성방생성 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("음성방생성")
      .setDescription("입장 시 개인 임시 음성 채널을 자동 생성·삭제하는 Voice Hub를 설정합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addChannelOption((opt) =>
        opt.setName("로비채널").setDescription("'방 만들기'용 음성 채널").addChannelTypes(ChannelType.GuildVoice)
      )
      .addBooleanOption((opt) => opt.setName("활성화").setDescription("Voice Hub 활성화 여부")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const lobby = interaction.options.getChannel("로비채널");
      const enabled = interaction.options.getBoolean("활성화");
      const data = StorageManager.getGuildData(interaction.guild.id);
      if (!data.voiceHub) data.voiceHub = { enabled: false, nameTemplate: "{user}의 음성방" };

      if (lobby) {
        data.voiceHub.lobbyChannelId = lobby.id;
        data.voiceHub.categoryId = (lobby as any).parentId || undefined;
        data.voiceHub.enabled = enabled ?? true;
      } else if (enabled !== null) {
        data.voiceHub.enabled = enabled;
      }
      StorageManager.saveGuildData(data);

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SETTINGS} 임시 음성 채널(Voice Hub) 설정\n` +
              `• **상태:** ${data.voiceHub.enabled ? "활성화됨" : "비활성"}\n` +
              `• **방 만들기 로비 채널:** ${data.voiceHub.lobbyChannelId ? `<#${data.voiceHub.lobbyChannelId}>` : "미지정"}\n` +
              `• **동작:** 로비 입장 시 개인 방 자동 생성, 0명이 되면 자동 삭제`
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 12. /서버백업 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("서버백업")
      .setDescription("현재 서버의 채널, 역할, Sora 설정 스냅샷을 생성하거나 목록을 확인합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) =>
        opt
          .setName("동작")
          .setDescription("생성 또는 목록")
          .setRequired(true)
          .addChoices({ name: "새 스냅샷 백업 생성", value: "create" }, { name: "백업 목록 조회", value: "list" })
      ),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const action = interaction.options.getString("동작", true);
      const data = StorageManager.getGuildData(interaction.guild.id);
      if (!data.backups) data.backups = [];

      if (action === "create") {
        const snapshot = {
          name: interaction.guild.name,
          channels: interaction.guild.channels.cache.map((c) => ({ id: c.id, name: c.name, type: c.type })),
          roles: interaction.guild.roles.cache.map((r) => ({ id: r.id, name: r.name, color: r.hexColor })),
          verification: data.verification,
          logging: data.logging,
          tickets: data.tickets,
        };
        const backupId = `bk_${Date.now()}`;
        data.backups.unshift({
          id: backupId,
          createdBy: interaction.user.id,
          createdAt: new Date().toISOString(),
          channelCount: snapshot.channels.length,
          roleCount: snapshot.roles.length,
          snapshot,
        });
        if (data.backups.length > 10) data.backups = data.backups.slice(0, 10);
        StorageManager.saveGuildData(data);
        StorageManager.recordOperation(interaction.guild.id, "server_backup", interaction.user.id, `서버 백업 생성 (${backupId})`);

        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.CHECK} 서버 백업 스냅샷 생성 완료\n• **백업 ID:** \`${backupId}\`\n• **포함된 채널:** ${snapshot.channels.length}개 | **역할:** ${snapshot.roles.length}개\n• **Supabase DB에 안전하게 보관되었습니다.**`
            ),
          ],
          0x57f287
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      const listText =
        data.backups.length > 0
          ? data.backups
              .map((b, i) => `${i + 1}. \`${b.id}\` — 채널 ${b.channelCount}개 · 역할 ${b.roleCount}개 (<t:${Math.floor(new Date(b.createdAt).getTime() / 1000)}:R>)`)
              .join("\n")
          : "생성된 백업이 없습니다.";

      const container = ComponentsV2Builder.container(
        [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SETTINGS} 서버 백업 스냅샷 목록\n\n${listText}`)],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },
];
