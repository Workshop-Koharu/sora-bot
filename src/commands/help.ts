import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ButtonStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export const helpCommand = {
  data: new SlashCommandBuilder()
    .setName("도움말")
    .setDescription("Sora 봇 도움말 안내 설정을 비교·변경하고 전체 명령어를 확인합니다. (관리자 전용)")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((opt) => opt.setName("제목").setDescription("새 도움말 제목"))
    .addStringOption((opt) => opt.setName("설명").setDescription("새 도움말 안내 문구"))
    .addStringOption((opt) => opt.setName("서포트링크").setDescription("서포트 서버 URL")),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      await interaction.reply({ content: "관리자 권한이 부족합니다.", ephemeral: true });
      return;
    }

    const data = StorageManager.getGuildData(interaction.guild.id);
    const current = data.helpConfig || {
      title: "Sora 봇 안내 및 명령어 도움말",
      description: "Discord Components V2 기반 서버 관리·보안·커뮤니티 올인원 봇입니다.",
      supportUrl: "https://sora.koharu.live/server",
    };

    const newTitle = interaction.options.getString("제목");
    const newDesc = interaction.options.getString("설명");
    const newUrl = interaction.options.getString("서포트링크");

    if (newTitle || newDesc || newUrl) {
      const nextTitle = newTitle ?? current.title;
      const nextDesc = newDesc ?? current.description;
      const nextUrl = newUrl ?? current.supportUrl;

      if (nextTitle === current.title && nextDesc === current.description && nextUrl === current.supportUrl) {
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.EXCLAMATION} 변경된 내용이 없습니다\n현재 도움말 설정과 동일한 값이 입력되어 적용하지 않았습니다.`
            ),
          ],
          0xfee75c
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      data.helpConfig = {
        title: nextTitle,
        description: nextDesc,
        supportUrl: nextUrl,
      };
      StorageManager.saveGuildData(data);
      StorageManager.recordOperation(
        interaction.guild.id,
        "help_config_update",
        interaction.user.id,
        "도움말 안내 설정 변경"
      );

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.CHECK} 도움말 설정 변경 완료\n\n• **제목:** \`${current.title}\` → \`${nextTitle}\`\n• **설명:** \`${current.description}\` → \`${nextDesc}\`\n• **서포트:** \`${current.supportUrl}\` → \`${nextUrl}\``
          ),
        ],
        0x57f287
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
      return;
    }

    const container = ComponentsV2Builder.container(
      [
        ComponentsV2Builder.text(
          `# ${EMOJI_STRINGS.SORA} ${current.title}\n${current.description}\n\n아래 버튼을 눌러 기능별 명령어 목록을 확인하거나 웹 대시보드로 이동할 수 있습니다.`
        ),
        ComponentsV2Builder.separator(true, 1),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.stringSelect(
            "help_category_select",
            [
              { label: "인증 · 보안 · 로그", value: "security", description: "/인증구성, /로그설정, /안티레이드, /채널잠금" },
              { label: "서버 관리 · 중재", value: "moderation", description: "/경고, /타임아웃, /킥, /밴, /문의구성" },
              { label: "위키 · 자동화 · 요약", value: "wiki_auto", description: "/위키문서*, /자동역할*, /자동메시지*, /일일요약" },
              { label: "포인트 · 게임 · 레벨", value: "economy", description: "/출석체크, /지갑, /돌림판, /슬롯머신, /레벨" },
              { label: "유틸리티 도구", value: "utility", description: "/계산기, /날씨, /환율, /qr생성, /d데이 등" },
            ],
            "카테고리를 선택해 명령어를 확인하세요"
          )
        ),
        ComponentsV2Builder.actionRow(
          ComponentsV2Builder.linkButton("웹 대시보드", "https://sora.koharu.live/dashboard"),
          ComponentsV2Builder.linkButton("서포트 서버", current.supportUrl),
          ComponentsV2Builder.emojiButton("HELP", "help_refresh", { style: ButtonStyle.Primary })
        ),
      ],
      0x5865f2
    );

    await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
  },
};
