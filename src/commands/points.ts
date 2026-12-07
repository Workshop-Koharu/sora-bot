import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ButtonStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { PointsService } from "../services/points.js";
import { StorageManager } from "../database/storage.js";
import { MediaService } from "../services/media.js";
import { LogService } from "../services/logging.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export const pointsCommands = [
  // 59. /출석체크
  {
    data: new SlashCommandBuilder()
      .setName("출석체크")
      .setDescription("하루 한 번 출석을 기록하고 연속 출석 일수와 포인트 보상을 받습니다."),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const guildId = interaction.guild.id;
      const res = PointsService.checkAttendance(guildId, interaction.user.id);
      const userRec = PointsService.getUserRecord(guildId, interaction.user.id);
      const data = StorageManager.getGuildData(guildId);
      const coin = data.economy?.coinSymbol || "P";

      const card = await MediaService.generateWalletCardPng({
        username: interaction.user.username,
        points: userRec.points,
        streak: userRec.attendanceStreak,
        coinName: data.economy?.coinName || "포인트",
      });

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${res.success ? EMOJI_STRINGS.CHECK : EMOJI_STRINGS.EXCLAMATION} 출석체크 ${res.success ? "완료!" : "안내"}\n<@${interaction.user.id}> 님, ${res.message}\n\n• **연속 출석:** ${userRec.attendanceStreak}일 연속\n• **현재 잔액:** **${userRec.points.toLocaleString()}${coin}**`
          ),
          ComponentsV2Builder.mediaGallery([{ url: "attachment://wallet.png" }]),
        ],
        res.success ? 0x57f287 : 0xfee75c
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, false, [card]));
    },
  },

  // 60. /지갑
  {
    data: new SlashCommandBuilder()
      .setName("지갑")
      .setDescription("보유 포인트, 은행 잔고, 서버 내 랭킹을 카드 이미지와 함께 확인합니다.")
      .addUserOption((opt) => opt.setName("유저").setDescription("조회할 유저 (기본: 본인)")),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const target = interaction.options.getUser("유저") || interaction.user;
      const guildId = interaction.guild.id;
      const record = PointsService.getUserRecord(guildId, target.id);
      const lb = PointsService.getLeaderboard(guildId, 100);
      const rankIdx = lb.findIndex((u) => u.userId === target.id);
      const rankStr = rankIdx !== -1 ? `#${rankIdx + 1}` : "순위권 밖";
      const data = StorageManager.getGuildData(guildId);
      const coin = data.economy?.coinSymbol || "P";

      const card = await MediaService.generateWalletCardPng({
        username: target.username,
        points: record.points,
        streak: record.attendanceStreak,
        coinName: data.economy?.coinName || "포인트",
      });

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 디지털 지갑\n• **소유자:** <@${target.id}>\n• **보유 잔액:** **${record.points.toLocaleString()}${coin}**\n• **서버 순위:** ${rankStr}\n• **연속 출석:** ${record.attendanceStreak}일 | **보유 아이템:** ${record.inventory.length}개`
          ),
          ComponentsV2Builder.mediaGallery([{ url: "attachment://wallet.png" }]),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, false, [card]));
    },
  },

  // 61. /송금
  {
    data: new SlashCommandBuilder()
      .setName("송금")
      .setDescription("다른 유저에게 포인트를 안전하게 이체합니다.")
      .addUserOption((opt) => opt.setName("받는유저").setDescription("송금받을 유저").setRequired(true))
      .addIntegerOption((opt) => opt.setName("금액").setDescription("송금할 포인트").setRequired(true).setMinValue(1)),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const receiver = interaction.options.getUser("받는유저", true);
      const amount = interaction.options.getInteger("금액", true);

      if (receiver.id === interaction.user.id || receiver.bot) {
        await interaction.reply({ content: "본인 또는 봇에게는 송금할 수 없습니다.", ephemeral: true });
        return;
      }

      const res = PointsService.transferPoints(interaction.guild.id, interaction.user.id, receiver.id, amount);
      if (!res.success) {
        await interaction.reply({ content: res.error || "보유 포인트가 부족합니다.", ephemeral: true });
        return;
      }

      await LogService.sendLog(interaction.guild, "economy", {
        title: "포인트 송금",
        description: `• **보낸이:** <@${interaction.user.id}>\n• **받는이:** <@${receiver.id}>\n• **금액:** ${amount.toLocaleString()}P`,
        color: 0x57f287,
      });

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.CHECK} 송금 완료 영수증\n<@${interaction.user.id}> → <@${receiver.id}>\n• **이체 금액:** **${amount.toLocaleString()}P**`
          ),
        ],
        0x57f287
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },

  // 62. /상점
  {
    data: new SlashCommandBuilder()
      .setName("상점")
      .setDescription("서버 상점에서 역할이나 아이템을 포인트로 구매합니다."),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const data = StorageManager.getGuildData(interaction.guild.id);
      const userRec = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);

      const itemsList =
        data.shopItems.length > 0
          ? data.shopItems
              .map((item, idx) => `${idx + 1}. **${item.name}** — **${item.price.toLocaleString()}P**\n   └ ${item.description}`)
              .join("\n")
          : "등록된 상점 상품이 없습니다.";

      const children: any[] = [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.KCS} 서버 포인트 상점\n• **내 잔액:** **${userRec.points.toLocaleString()}P**\n\n${itemsList}`
        ),
      ];

      if (data.shopItems.length > 0) {
        children.push(ComponentsV2Builder.separator(true, 1));
        children.push(
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.stringSelect(
              "shop_buy_select",
              data.shopItems.slice(0, 25).map((item) => ({
                label: `${item.name} (${item.price.toLocaleString()}P)`,
                value: item.id,
                description: item.description.slice(0, 80),
              })),
              "구매할 아이템을 선택하세요"
            )
          )
        );
      }

      const container = ComponentsV2Builder.container(children, 0x5865f2);
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 63. /가방
  {
    data: new SlashCommandBuilder()
      .setName("가방")
      .setDescription("구매하거나 획득한 내 아이템 인벤토리를 확인합니다."),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const record = PointsService.getUserRecord(interaction.guild.id, interaction.user.id);
      const itemsText =
        record.inventory.length > 0
          ? record.inventory.map((i, idx) => `${idx + 1}. **${i.itemName}** (<t:${Math.floor(new Date(i.acquiredAt).getTime() / 1000)}:R>)`).join("\n")
          : "보유 중인 아이템이 없습니다.";

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 내 인벤토리\n• **소유자:** <@${interaction.user.id}>\n• **보유 아이템:** ${record.inventory.length}개\n\n${itemsText}`
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 64. /포인트순위
  {
    data: new SlashCommandBuilder()
      .setName("포인트순위")
      .setDescription("서버 내 포인트 보유 상위 랭킹을 조회합니다."),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const lb = PointsService.getLeaderboard(interaction.guild.id, 10);
      const listStr =
        lb.length > 0
          ? lb.map((u, idx) => `${idx + 1}. <@${u.userId}> — **${u.points.toLocaleString()}P**`).join("\n")
          : "아직 포인트 기록이 없습니다.";

      const container = ComponentsV2Builder.container(
        [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.KCS} 서버 포인트 TOP 10\n\n${listStr}`)],
        0xfee75c
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },

  // 65. /포인트관리 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("포인트관리")
      .setDescription("관리자 권한으로 포인트를 지급하거나 차감합니다. (관리자 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addUserOption((opt) => opt.setName("유저").setDescription("대상 유저").setRequired(true))
      .addIntegerOption((opt) => opt.setName("금액").setDescription("지급(+) 또는 차감(-) 포인트").setRequired(true))
      .addStringOption((opt) => opt.setName("사유").setDescription("사유")),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "관리자 권한이 필요합니다.", ephemeral: true });
        return;
      }
      const target = interaction.options.getUser("유저", true);
      const amount = interaction.options.getInteger("금액", true);
      const reason = interaction.options.getString("사유") || "관리자 조정";
      const prev = PointsService.getUserRecord(interaction.guild.id, target.id).points;
      const next = PointsService.addPoints(interaction.guild.id, target.id, amount).points;

      await LogService.sendLog(interaction.guild, "economy", {
        title: "관리자 포인트 조정",
        description: `• **대상:** <@${target.id}>\n• **변동:** ${prev.toLocaleString()}P → ${next.toLocaleString()}P (${amount >= 0 ? "+" : ""}${amount.toLocaleString()}P)\n• **사유:** ${reason}\n• **담당자:** <@${interaction.user.id}>`,
        color: 0x5865f2,
      });

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.CHECK} 포인트 조정 완료\n• **대상:** <@${target.id}>\n• **잔액 변화:** ${prev.toLocaleString()}P → **${next.toLocaleString()}P**\n• **사유:** ${reason}`
          ),
        ],
        0x57f287
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },
];
