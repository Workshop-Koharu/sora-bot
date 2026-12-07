import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ButtonStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { MediaService } from "../services/media.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export const levelingCommands = [
  // /레벨
  {
    data: new SlashCommandBuilder()
      .setName("레벨")
      .setDescription("현재 레벨, 경험치, 서버 내 순위를 고화질 프로필 카드로 확인합니다.")
      .addUserOption((opt) => opt.setName("유저").setDescription("조회할 유저 (기본: 본인)")),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const target = interaction.options.getUser("유저") || interaction.user;
      const data = StorageManager.getGuildData(interaction.guild.id);
      const rec = data.points[target.id] || { points: 0, xp: 0, level: 1 };
      const level = rec.level || 1;
      const xp = rec.xp || 0;
      const nextXp = level * 100;

      const sorted = Object.entries(data.points).sort(
        (a, b) => ((b[1].level || 1) * 10000 + (b[1].xp || 0)) - ((a[1].level || 1) * 10000 + (a[1].xp || 0))
      );
      const rank = sorted.findIndex(([uid]) => uid === target.id) + 1 || sorted.length + 1;

      const card = await MediaService.generateRankCardPng({
        username: target.username,
        level,
        xp,
        nextXp,
        rank,
        points: rec.points || 0,
      });

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} ${target.username} 님의 레벨 프로필\n• **레벨:** Lv.${level} | **경험치:** ${xp} / ${nextXp} XP\n• **서버 순위:** #${rank} | **메시지:** ${rec.messageCount || 0}회`
          ),
          ComponentsV2Builder.mediaGallery([{ url: "attachment://rank.png" }]),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, false, [card]));
    },
  },

  // /레벨순위
  {
    data: new SlashCommandBuilder()
      .setName("레벨순위")
      .setDescription("서버 내 활동 레벨 상위 TOP 10을 확인합니다."),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const data = StorageManager.getGuildData(interaction.guild.id);
      const sorted = Object.entries(data.points)
        .sort((a, b) => ((b[1].level || 1) * 10000 + (b[1].xp || 0)) - ((a[1].level || 1) * 10000 + (a[1].xp || 0)))
        .slice(0, 10);

      const text =
        sorted.length > 0
          ? sorted.map(([uid, rec], i) => `${i + 1}. <@${uid}> — **Lv.${rec.level || 1}** (${rec.xp || 0} XP)`).join("\n")
          : "아직 레벨 기록이 없습니다.";

      const container = ComponentsV2Builder.container(
        [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.KCS} 서버 레벨 랭킹 TOP 10\n\n${text}`)],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },

  // /레벨설정 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("레벨설정")
      .setDescription("레벨링 활성화, 축하 채널, 부스터 배율, 레벨 보상 역할을 설정합니다. (관리자 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "관리자 권한이 필요합니다.", ephemeral: true });
        return;
      }
      const data = StorageManager.getGuildData(interaction.guild.id);
      const lvl = data.leveling;
      const rewardsStr =
        lvl.roleRewards.length > 0
          ? lvl.roleRewards.map((r) => `Lv.${r.level} → <@&${r.roleId}>`).join(", ")
          : "없음";

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SETTINGS} 레벨링 & 경험치 설정\n• **상태:** ${lvl.enabled ? "활성화" : "비활성"}\n• **축하 알림 채널:** ${lvl.announcementChannelId ? `<#${lvl.announcementChannelId}>` : "현재 채팅 채널"}\n• **부스터 배율:** ${lvl.boosterMultiplier}배 | **쿨다운:** ${lvl.cooldownSeconds}초\n• **레벨 역할 보상:** ${rewardsStr}`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.channelSelect("lvlcfg_channel", "레벨업 축하 알림 채널 선택")
          ),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.button(lvl.enabled ? "레벨링 끄기" : "레벨링 켜기", "lvlcfg_toggle", ButtonStyle.Primary),
            ComponentsV2Builder.button("배율/쿨다운 설정", "lvlcfg_modal", ButtonStyle.Secondary)
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // /생일
  {
    data: new SlashCommandBuilder()
      .setName("생일")
      .setDescription("내 생일을 등록하거나 다른 멤버의 생일을 확인합니다.")
      .addStringOption((opt) => opt.setName("날짜").setDescription("MM-DD 형식 (예: 05-12)"))
      .addUserOption((opt) => opt.setName("유저").setDescription("생일을 조회할 멤버")),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const dateStr = interaction.options.getString("날짜");
      const target = interaction.options.getUser("유저") || interaction.user;
      const data = StorageManager.getGuildData(interaction.guild.id);

      if (dateStr) {
        if (!/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(dateStr)) {
          await interaction.reply({ content: "날짜는 `MM-DD` 형식으로 입력해 주세요. (예: `08-15`)", ephemeral: true });
          return;
        }
        const rec = data.points[interaction.user.id] || {
          guildId: interaction.guild.id,
          userId: interaction.user.id,
          points: 0,
          attendanceStreak: 0,
          inventory: [],
        };
        rec.birthday = dateStr;
        data.points[interaction.user.id] = rec;
        StorageManager.saveGuildData(data);

        const container = ComponentsV2Builder.container(
          [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CHECK} 생일 등록 완료\n<@${interaction.user.id}> 님의 생일이 **${dateStr}** 로 등록되었습니다!`)],
          0x57f287
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      const bday = data.points[target.id]?.birthday;
      const container = ComponentsV2Builder.container(
        [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} 생일 조회\n<@${target.id}> 님의 등록된 생일: **${bday || "미등록"}**`)],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // /호감도
  {
    data: new SlashCommandBuilder()
      .setName("호감도")
      .setDescription("나와 다른 멤버 간의 대화 친밀도(호감도)를 측정합니다.")
      .addUserOption((opt) => opt.setName("유저").setDescription("상대 유저").setRequired(true)),
    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const target = interaction.options.getUser("유저", true);
      if (target.id === interaction.user.id) {
        await interaction.reply({ content: "자기 자신과의 호감도는 측정할 수 없습니다.", ephemeral: true });
        return;
      }
      const data = StorageManager.getGuildData(interaction.guild.id);
      const pair = [interaction.user.id, target.id].sort().join("_");
      const interactions = data.affinityCounts?.[pair] || 0;
      const base = (parseInt(interaction.user.id.slice(-3)) + parseInt(target.id.slice(-3))) % 51;
      const score = Math.min(100, 30 + base + interactions * 2);

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 멤버 친밀도 분석\n<@${interaction.user.id}> ↔ <@${target.id}>\n\n• **친밀도 지수:** **${score}%**\n• **누적 상호작용:** ${interactions}회`
          ),
        ],
        0xeb459e
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },

  // /발로란트상점
  {
    data: new SlashCommandBuilder()
      .setName("발로란트상점")
      .setDescription("오늘의 발로란트 일일 추천 스킨 로테이션 시뮬레이션을 확인합니다."),
    async execute(interaction: ChatInputCommandInteraction) {
      const skins = [
        "프라임 반달 (1,775 VP)",
        "약탈자 팬텀 (1,775 VP)",
        "리버 오퍼레이터 (1,775 VP)",
        "프로토콜 781-A 팬텀 (2,475 VP)",
        "에lder플레임 반달 (2,475 VP)",
        "글리치팝 대거 (4,350 VP)",
        "아락시스 반달 (2,175 VP)",
        "쿠로나미 반달 (2,375 VP)",
      ];
      const daySeed = new Date().toISOString().slice(0, 10);
      const picked: string[] = [];
      for (let i = 0; i < 4; i++) {
        const idx = (interaction.user.id.charCodeAt(i % interaction.user.id.length) + daySeed.charCodeAt(i) + i * 3) % skins.length;
        if (!picked.includes(skins[idx])) picked.push(skins[idx]);
      }

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SORA} 오늘의 발로란트 일일 상점 (${daySeed})\n<@${interaction.user.id}> 님의 오늘 로테이션:\n\n` +
              picked.map((s, i) => `${i + 1}. **${s}**`).join("\n")
          ),
        ],
        0xed4245
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },
];

