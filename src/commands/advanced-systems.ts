import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ChannelType,
  TextChannel,
  Role,
} from "discord.js";
import crypto from "node:crypto";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { StorageManager } from "../database/storage.js";
import { UserManager } from "../database/users.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

const QUOTES = [
  "완벽한 코드보다 완성된 코드가 세상을 바꿉니다.",
  "어제의 버그는 오늘의 경험치가 됩니다.",
  "작은 커밋이 모여 거대한 시스템을 만듭니다.",
  "포기하지 않는 디버깅 끝에 반드시 답이 있습니다.",
  "좋은 설계는 미래의 나에게 주는 최고의 선물입니다.",
];

const CHOSUNG_QUIZZES = [
  { q: "ㄷㅅㅋㄷ", a: "디스코드", hint: "우리가 지금 대화하는 메신저" },
  { q: "ㅌㅇㅅㅋㄹㅌ", a: "타입스크립트", hint: "정적 타입 자바스크립트" },
  { q: "ㅋㅎㄹ", a: "코하루", hint: "KCS 서버의 이름" },
  { q: "ㅅㅍㅂㅇㅅ", a: "수파베이스", hint: "오픈소스 PostgreSQL 클라우드" },
  { q: "ㅇㄱㅈㄴ", a: "인공지능", hint: "AI" },
];

export const advancedSystemsCommands = [
  // 95. /자동응답 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("자동응답")
      .setDescription("특정 키워드에 자동으로 응답하는 FAQ 트리거를 관리합니다. (관리자 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addSubcommand((sub) =>
        sub
          .setName("추가")
          .setDescription("새 키워드 자동응답 규칙을 추가합니다.")
          .addStringOption((opt) => opt.setName("키워드").setDescription("감지할 단어/문구").setRequired(true))
          .addStringOption((opt) => opt.setName("응답").setDescription("자동으로 보낼 답변").setRequired(true))
          .addStringOption((opt) =>
            opt
              .setName("방식")
              .setDescription("매칭 방식")
              .addChoices({ name: "포함 시 (contains)", value: "contains" }, { name: "완전 일치 (exact)", value: "exact" })
          )
      )
      .addSubcommand((sub) => sub.setName("목록").setDescription("등록된 자동응답 목록을 조회합니다."))
      .addSubcommand((sub) =>
        sub
          .setName("삭제")
          .setDescription("자동응답 규칙을 삭제합니다.")
          .addStringOption((opt) => opt.setName("id").setDescription("규칙 ID").setRequired(true))
      ),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "관리자 권한이 필요합니다.", ephemeral: true });
        return;
      }
      const sub = interaction.options.getSubcommand();
      const data = StorageManager.getGuildData(interaction.guild.id);
      if (!data.autoResponders) data.autoResponders = [];

      if (sub === "추가") {
        const keyword = interaction.options.getString("키워드", true).trim();
        const response = interaction.options.getString("응답", true).trim();
        const matchType = (interaction.options.getString("방식") || "contains") as "contains" | "exact";
        const id = `arsp_${Date.now()}`;
        data.autoResponders.push({ id, keyword, matchType, response, enabled: true });
        StorageManager.saveGuildData(data);
        await interaction.reply({
          content: `${EMOJI_STRINGS.CHECK} 자동응답 등록 완료 (ID: \`${id}\`, 키워드: \`${keyword}\`)`,
          ephemeral: true,
        });
        return;
      }

      if (sub === "목록") {
        const list =
          data.autoResponders.length > 0
            ? data.autoResponders.map((r, i) => `${i + 1}. \`${r.id}\` | \`${r.keyword}\` (${r.matchType}) → ${r.response.slice(0, 40)}`).join("\n")
            : "등록된 자동응답이 없습니다.";
        const container = ComponentsV2Builder.container(
          [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SETTINGS} 자동응답 규칙 목록\n\n${list}`)],
          0x5865f2
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      if (sub === "삭제") {
        const id = interaction.options.getString("id", true);
        const before = data.autoResponders.length;
        data.autoResponders = data.autoResponders.filter((r) => r.id !== id);
        StorageManager.saveGuildData(data);
        await interaction.reply({
          content: before !== data.autoResponders.length ? `${EMOJI_STRINGS.TRASH} 규칙 \`${id}\` 삭제 완료.` : "해당 ID를 찾을 수 없습니다.",
          ephemeral: true,
        });
      }
    },
  },

  // 96. /예약공지 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("예약공지")
      .setDescription("지정된 시간 후 자동으로 발송되는 예약 공지를 관리합니다. (관리자 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addSubcommand((sub) =>
        sub
          .setName("등록")
          .setDescription("예약 공지를 등록합니다.")
          .addIntegerOption((opt) => opt.setName("분후").setDescription("몇 분 뒤에 전송할지 입력 (1~10080)").setRequired(true).setMinValue(1).setMaxValue(10080))
          .addStringOption((opt) => opt.setName("제목").setDescription("공지 제목").setRequired(true))
          .addStringOption((opt) => opt.setName("내용").setDescription("공지 본문").setRequired(true))
          .addChannelOption((opt) => opt.setName("채널").setDescription("대상 채널 (기본: 현재 채널)").addChannelTypes(ChannelType.GuildText))
      )
      .addSubcommand((sub) => sub.setName("목록").setDescription("예약된 공지 목록을 확인합니다."))
      .addSubcommand((sub) =>
        sub
          .setName("취소")
          .setDescription("대기 중인 예약 공지를 취소합니다.")
          .addStringOption((opt) => opt.setName("id").setDescription("예약 ID").setRequired(true))
      ),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "관리자 권한이 필요합니다.", ephemeral: true });
        return;
      }
      const sub = interaction.options.getSubcommand();
      const data = StorageManager.getGuildData(interaction.guild.id);
      if (!data.scheduledAnnouncements) data.scheduledAnnouncements = [];

      if (sub === "등록") {
        const mins = interaction.options.getInteger("분후", true);
        const title = interaction.options.getString("제목", true);
        const content = interaction.options.getString("내용", true);
        const ch = interaction.options.getChannel("채널") || interaction.channel;
        const sendAt = new Date(Date.now() + mins * 60 * 1000).toISOString();
        const id = `sched_${Date.now()}`;
        data.scheduledAnnouncements.push({ id, channelId: ch!.id, title, content, sendAt, sent: false });
        StorageManager.saveGuildData(data);
        await interaction.reply({
          content: `${EMOJI_STRINGS.CHECK} 예약 공지 등록 완료! (<t:${Math.floor(Date.parse(sendAt) / 1000)}:R> <#${ch!.id}> 발송, ID: \`${id}\`)`,
          ephemeral: true,
        });
        return;
      }

      if (sub === "목록") {
        const list =
          data.scheduledAnnouncements.length > 0
            ? data.scheduledAnnouncements
                .map((s, i) => `${i + 1}. \`${s.id}\` | **${s.title}** | <#${s.channelId}> | ${s.sent ? "발송완료" : `<t:${Math.floor(Date.parse(s.sendAt) / 1000)}:R>`}`)
                .join("\n")
            : "예약된 공지가 없습니다.";
        const container = ComponentsV2Builder.container(
          [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SETTINGS} 예약 공지 목록\n\n${list}`)],
          0x5865f2
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      if (sub === "취소") {
        const id = interaction.options.getString("id", true);
        data.scheduledAnnouncements = data.scheduledAnnouncements.filter((s) => s.id !== id);
        StorageManager.saveGuildData(data);
        await interaction.reply({ content: `${EMOJI_STRINGS.TRASH} 예약 공지 \`${id}\` 가 취소되었습니다.`, ephemeral: true });
      }
    },
  },

  // 97. /금지어 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("금지어")
      .setDescription("서버 금지어 목록 및 위반 시 자동 처벌 방식을 관리합니다. (관리자 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addSubcommand((sub) =>
        sub.setName("추가").setDescription("금지어를 추가합니다.").addStringOption((opt) => opt.setName("단어").setDescription("금지어").setRequired(true))
      )
      .addSubcommand((sub) =>
        sub.setName("제거").setDescription("금지어를 제거합니다.").addStringOption((opt) => opt.setName("단어").setDescription("금지어").setRequired(true))
      )
      .addSubcommand((sub) => sub.setName("목록").setDescription("등록된 금지어 목록을 조회합니다."))
      .addSubcommand((sub) =>
        sub
          .setName("처벌설정")
          .setDescription("금지어 감지 시 자동 조치 방식을 선택합니다.")
          .addStringOption((opt) =>
            opt
              .setName("조치")
              .setDescription("조치 유형")
              .setRequired(true)
              .addChoices(
                { name: "메시지 삭제만", value: "delete" },
                { name: "삭제 + 경고 부여", value: "warn" },
                { name: "삭제 + 5분 타임아웃", value: "timeout" }
              )
          )
      ),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "관리자 권한이 필요합니다.", ephemeral: true });
        return;
      }
      const sub = interaction.options.getSubcommand();
      const data = StorageManager.getGuildData(interaction.guild.id);
      if (!data.bannedWords) data.bannedWords = [];

      if (sub === "추가") {
        const w = interaction.options.getString("단어", true).trim().toLowerCase();
        if (!data.bannedWords.includes(w)) data.bannedWords.push(w);
        StorageManager.saveGuildData(data);
        await interaction.reply({ content: `${EMOJI_STRINGS.CHECK} 금지어 \`${w}\` 추가 완료.`, ephemeral: true });
        return;
      }
      if (sub === "제거") {
        const w = interaction.options.getString("단어", true).trim().toLowerCase();
        data.bannedWords = data.bannedWords.filter((x) => x !== w);
        StorageManager.saveGuildData(data);
        await interaction.reply({ content: `${EMOJI_STRINGS.TRASH} 금지어 \`${w}\` 제거 완료.`, ephemeral: true });
        return;
      }
      if (sub === "처벌설정") {
        data.bannedWordAction = interaction.options.getString("조치", true) as any;
        StorageManager.saveGuildData(data);
        await interaction.reply({ content: `${EMOJI_STRINGS.CHECK} 금지어 위반 시 조치: \`${data.bannedWordAction}\``, ephemeral: true });
        return;
      }
      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.EXCLAMATION} 서버 금지어 목록 (조치: \`${data.bannedWordAction || "delete"}\`)\n\n${
              data.bannedWords.length > 0 ? data.bannedWords.map((w) => `• \`${w}\``).join("\n") : "등록된 금지어가 없습니다."
            }`
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 98. /보안관리 (!!) — 관리자 통합 관리 허브
  {
    data: new SlashCommandBuilder()
      .setName("보안관리")
      .setDescription("서버 긴급 잠금, 건강 진단, 웹훅/권한 감사, 슬로우모드, 역할정리, 채널복제를 관리합니다. (관리자 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addSubcommand((sub) => sub.setName("전체잠금").setDescription("서버 내 모든 텍스트 채널 채팅을 긴급 잠금합니다."))
      .addSubcommand((sub) => sub.setName("전체해제").setDescription("잠긴 텍스트 채널들의 채팅 권한을 복구합니다."))
      .addSubcommand((sub) => sub.setName("건강점수").setDescription("현재 서버 보안 설정의 건강 점수와 개선점을 진단합니다."))
      .addSubcommand((sub) => sub.setName("웹훅점검").setDescription("서버 내 등록된 모든 웹훅 목록을 스캔합니다."))
      .addSubcommand((sub) =>
        sub
          .setName("슬로우모드")
          .setDescription("지정한 채널의 슬로우모드(초)를 설정합니다.")
          .addIntegerOption((opt) => opt.setName("초").setDescription("0(해제) ~ 21600초").setRequired(true).setMinValue(0).setMaxValue(21600))
          .addChannelOption((opt) => opt.setName("채널").setDescription("대상 채널 (기본: 현재 채널)").addChannelTypes(ChannelType.GuildText))
      )
      .addSubcommand((sub) => sub.setName("권한감사").setDescription("관리자(Administrator) 권한을 가진 역할과 멤버를 감사 보고합니다."))
      .addSubcommand((sub) => sub.setName("역할정리").setDescription("보유 멤버가 0명인 미사용 역할 목록을 스캔합니다."))
      .addSubcommand((sub) => sub.setName("이모지목록").setDescription("서버 커스텀 이모지 목록과 URL을 추출합니다."))
      .addSubcommand((sub) =>
        sub
          .setName("채널복제")
          .setDescription("현재 채널의 설정과 권한을 그대로 복제한 새 채널을 생성합니다.")
          .addStringOption((opt) => opt.setName("이름").setDescription("새 채널 이름 (선택)"))
      )
      .addSubcommand((sub) =>
        sub
          .setName("대량역할지급")
          .setDescription("모든 일반 멤버(또는 봇)에게 지정한 역할을 일괄 부여합니다.")
          .addRoleOption((opt) => opt.setName("역할").setDescription("지급할 역할").setRequired(true))
          .addStringOption((opt) =>
            opt
              .setName("대상")
              .setDescription("지급 대상")
              .addChoices({ name: "일반 유저만", value: "human" }, { name: "봇만", value: "bot" }, { name: "전체", value: "all" })
          )
      )
      .addSubcommand((sub) => sub.setName("초대링크점검").setDescription("현재 활성화된 서버 초대 링크와 사용량을 점검합니다.")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "관리자 권한이 필요합니다.", ephemeral: true });
        return;
      }
      const sub = interaction.options.getSubcommand();
      const guild = interaction.guild;
      const data = StorageManager.getGuildData(guild.id);

      if (sub === "전체잠금" || sub === "전체해제") {
        await interaction.deferReply({ ephemeral: true });
        const lock = sub === "전체잠금";
        let count = 0;
        for (const [, ch] of guild.channels.cache) {
          if (ch.type === ChannelType.GuildText) {
            await (ch as TextChannel).permissionOverwrites
              .edit(guild.roles.everyone, { SendMessages: lock ? false : null })
              .then(() => count++)
              .catch(() => {});
          }
        }
        await interaction.editReply({
          content: `${lock ? EMOJI_STRINGS.EXCLAMATION : EMOJI_STRINGS.CHECK} 텍스트 채널 **${count}개**에 대해 **${sub}** 처리를 완료했습니다.`,
        });
        return;
      }

      if (sub === "건강점수") {
        let score = 20;
        const checks: string[] = [];
        if (data.verification.enabled) { score += 25; checks.push("✅ 보안 인증 시스템 활성화 (+25)"); }
        else checks.push("❌ 보안 인증 비활성 (`/인증구성` 권장)");

        if (data.antiRaid?.enabled) { score += 25; checks.push("✅ 안티레이드 보호 가동 중 (+25)"); }
        else checks.push("❌ 안티레이드 비활성 (`/안티레이드` 권장)");

        const logCount = Object.values(data.logging?.channels || {}).filter(Boolean).length;
        if (logCount >= 5) { score += 20; checks.push(`✅ 개별 로그 채널 ${logCount}개 연결됨 (+20)`); }
        else checks.push(`⚠️ 로그 채널 ${logCount}개 (5개 이상 권장)`);

        if ((data.bannedWords?.length || 0) > 0 || data.antiRaid?.blockShortUrls) {
          score += 10; checks.push("✅ 유해 링크/금지어 필터 작동 (+10)");
        }

        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.SORA} 서버 보안 건강 진단: **${score} / 100점**\n\n${checks.join("\n")}`
            ),
          ],
          score >= 80 ? 0x57f287 : score >= 50 ? 0xfee75c : 0xed4245
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      if (sub === "웹훅점검") {
        const webhooks = await guild.fetchWebhooks().catch(() => null);
        const list = webhooks && webhooks.size > 0
          ? webhooks.map((w) => `• **${w.name}** — <#${w.channelId}> (생성: ${w.owner ? w.owner.username : "알 수 없음"})`).slice(0, 15).join("\n")
          : "등록된 웹훅이 없습니다.";
        const container = ComponentsV2Builder.container(
          [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SEARCH} 서버 웹훅 보안 스캔 (${webhooks?.size || 0}개)\n\n${list}`)],
          0x5865f2
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      if (sub === "슬로우모드") {
        const sec = interaction.options.getInteger("초", true);
        const ch = (interaction.options.getChannel("채널") || interaction.channel) as TextChannel | null;
        if (!ch || !("setRateLimitPerUser" in ch)) {
          await interaction.reply({ content: "텍스트 채널에서만 사용할 수 있습니다.", ephemeral: true });
          return;
        }
        await ch.setRateLimitPerUser(sec, `관리자(${interaction.user.tag}) 요청`);
        await interaction.reply({
          content: `${EMOJI_STRINGS.CHECK} <#${ch.id}> 슬로우모드를 **${sec === 0 ? "해제" : `${sec}초`}**로 설정했습니다.`,
          ephemeral: true,
        });
        return;
      }

      if (sub === "권한감사") {
        await interaction.deferReply({ ephemeral: true });
        await guild.members.fetch().catch(() => {});
        const adminRoles = guild.roles.cache.filter((r) => r.permissions.has(PermissionFlagsBits.Administrator));
        const adminMembers = guild.members.cache.filter((m) => m.permissions.has(PermissionFlagsBits.Administrator) && !m.user.bot);
        const roleLines = adminRoles.map((r) => `• <@&${r.id}> (${r.members.size}명)`).slice(0, 15).join("\n") || "없음";
        const memberLines = adminMembers.map((m) => `• <@${m.id}> (\`${m.user.tag}\`)`).slice(0, 20).join("\n") || "없음";
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.SETTINGS} 관리자 권한 보안 감사\n\n### Administrator 보유 역할 (${adminRoles.size}개)\n${roleLines}\n\n### Administrator 보유 유저 (${adminMembers.size}명)\n${memberLines}`
            ),
          ],
          0xfee75c
        );
        await interaction.editReply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      if (sub === "역할정리") {
        await guild.members.fetch().catch(() => {});
        const emptyRoles = guild.roles.cache.filter((r) => r.id !== guild.id && !r.managed && r.members.size === 0);
        const list = emptyRoles.map((r) => `• <@&${r.id}> (\`${r.name}\`)`).slice(0, 25).join("\n") || "미사용 역할이 없습니다.";
        const container = ComponentsV2Builder.container(
          [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.FILTER} 멤버 0명 미사용 역할 (${emptyRoles.size}개)\n\n${list}`)],
          0x5865f2
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      if (sub === "이모지목록") {
        const emojis = guild.emojis.cache;
        const list = emojis.size > 0
          ? emojis.map((e) => `• ${e.toString()} \`:${e.name}:\` — [이미지](${e.imageURL()})`).slice(0, 20).join("\n")
          : "등록된 커스텀 이모지가 없습니다.";
        const container = ComponentsV2Builder.container(
          [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} 서버 커스텀 이모지 (${emojis.size}개)\n\n${list}`)],
          0x5865f2
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      if (sub === "채널복제") {
        const ch = interaction.channel as TextChannel | null;
        if (!ch || !("clone" in ch)) {
          await interaction.reply({ content: "복제 가능한 채널이 아닙니다.", ephemeral: true });
          return;
        }
        const newName = interaction.options.getString("이름")?.trim() || `${ch.name}-copy`;
        const cloned = await ch.clone({ name: newName, reason: `관리자(${interaction.user.tag}) 채널 복제` });
        await interaction.reply({ content: `${EMOJI_STRINGS.CHECK} 새 채널 <#${cloned.id}> 로 복제 완료했습니다.`, ephemeral: true });
        return;
      }

      if (sub === "대량역할지급") {
        const role = interaction.options.getRole("역할", true) as Role;
        const target = interaction.options.getString("대상") || "human";
        await interaction.deferReply({ ephemeral: true });
        const members = await guild.members.fetch();
        let granted = 0;
        for (const [, m] of members) {
          if (target === "human" && m.user.bot) continue;
          if (target === "bot" && !m.user.bot) continue;
          if (!m.roles.cache.has(role.id)) {
            await m.roles.add(role).then(() => granted++).catch(() => {});
          }
        }
        await interaction.editReply({ content: `${EMOJI_STRINGS.CHECK} 총 **${granted}명**에게 <@&${role.id}> 역할을 지급했습니다.` });
        return;
      }

      if (sub === "초대링크점검") {
        const invites = await guild.invites.fetch().catch(() => null);
        const list = invites && invites.size > 0
          ? invites.map((inv) => `• \`${inv.code}\` (<#${inv.channelId}>) — 사용 **${inv.uses ?? 0}**회 | 생성자: ${inv.inviter ? `<@${inv.inviter.id}>` : "미상"}`).slice(0, 15).join("\n")
          : "활성 초대 링크가 없습니다.";
        const container = ComponentsV2Builder.container(
          [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SHARE} 활성 초대 링크 (${invites?.size || 0}개)\n\n${list}`)],
          0x5865f2
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
      }
    },
  },

  // 99. /커뮤니티 — 유틸리티 + 재미 올인원 허브
  {
    data: new SlashCommandBuilder()
      .setName("커뮤니티")
      .setDescription("번역, 단축URL, 비번생성, 랜덤 고양이/강아지, 타로, 운세, 주사위, 8볼 등 유틸·재미 기능")
      .addSubcommand((sub) => sub.setName("운세").setDescription("오늘의 행운 지수와 한마디 운세를 확인합니다."))
      .addSubcommand((sub) => sub.setName("타로").setDescription("3장의 타로 카드로 오늘의 흐름을 점칩니다."))
      .addSubcommand((sub) =>
        sub.setName("결정장애").setDescription("고민되는 선택지 중 하나를 골라줍니다.").addStringOption((opt) => opt.setName("후보").setDescription("쉼표(,)로 구분된 선택지").setRequired(true))
      )
      .addSubcommand((sub) => sub.setName("닉네임추천").setDescription("재미있는 랜덤 닉네임을 추천합니다."))
      .addSubcommand((sub) => sub.setName("초성퀴즈").setDescription("랜덤 초성 퀴즈를 출제합니다."))
      .addSubcommand((sub) => sub.setName("명언").setDescription("개발자/커뮤니티 동기부여 명언을 출력합니다."))
      .addSubcommand((sub) =>
        sub
          .setName("번역")
          .setDescription("MyMemory API로 문장을 실시간 번역합니다.")
          .addStringOption((opt) => opt.setName("문장").setDescription("번역할 텍스트").setRequired(true))
          .addStringOption((opt) =>
            opt
              .setName("언어")
              .setDescription("원본|대상 언어")
              .addChoices(
                { name: "한국어 → 영어", value: "ko|en" },
                { name: "영어 → 한국어", value: "en|ko" },
                { name: "한국어 → 일본어", value: "ko|ja" },
                { name: "일본어 → 한국어", value: "ja|ko" },
                { name: "한국어 → 중국어", value: "ko|zh-CN" }
              )
          )
      )
      .addSubcommand((sub) =>
        sub
          .setName("단축url")
          .setDescription("긴 URL을 실시간으로 짧게 단축합니다.")
          .addStringOption((opt) => opt.setName("주소").setDescription("https://...").setRequired(true))
      )
      .addSubcommand((sub) =>
        sub
          .setName("비밀번호생성")
          .setDescription("강력한 랜덤 보안 비밀번호를 생성합니다.")
          .addIntegerOption((opt) => opt.setName("길이").setDescription("8~64자 (기본 16)").setMinValue(8).setMaxValue(64))
      )
      .addSubcommand((sub) =>
        sub
          .setName("주사위")
          .setDescription("N면체 주사위를 굴립니다.")
          .addIntegerOption((opt) => opt.setName("면수").setDescription("기본 6면체").setMinValue(2).setMaxValue(1000))
          .addIntegerOption((opt) => opt.setName("개수").setDescription("1~10개").setMinValue(1).setMaxValue(10))
      )
      .addSubcommand((sub) => sub.setName("동전던지기").setDescription("앞면 / 뒷면 동전을 던집니다."))
      .addSubcommand((sub) =>
        sub
          .setName("8볼")
          .setDescription("마법의 8볼에게 질문을 던집니다.")
          .addStringOption((opt) => opt.setName("질문").setDescription("질문 내용").setRequired(true))
      )
      .addSubcommand((sub) =>
        sub
          .setName("궁합")
          .setDescription("두 사람(또는 이름)의 오늘의 케미 지수를 확인합니다.")
          .addStringOption((opt) => opt.setName("이름1").setDescription("첫 번째 이름/유저").setRequired(true))
          .addStringOption((opt) => opt.setName("이름2").setDescription("두 번째 이름/유저").setRequired(true))
      )
      .addSubcommand((sub) => sub.setName("랜덤고양이").setDescription("실시간 고양이 사진 API에서 귀여운 고양이를 가져옵니다."))
      .addSubcommand((sub) => sub.setName("랜덤강아지").setDescription("실시간 강아지 사진 API에서 귀여운 강아지를 가져옵니다."))
      .addSubcommand((sub) =>
        sub
          .setName("베이스64")
          .setDescription("텍스트를 Base64로 인코딩하거나 디코딩합니다.")
          .addStringOption((opt) => opt.setName("모드").setDescription("인코딩/디코딩").setRequired(true).addChoices({ name: "인코딩", value: "encode" }, { name: "디코딩", value: "decode" }))
          .addStringOption((opt) => opt.setName("텍스트").setDescription("변환할 문자열").setRequired(true))
      )
      .addSubcommand((sub) =>
        sub
          .setName("해시")
          .setDescription("문자열의 SHA-256 / MD5 해시값을 계산합니다.")
          .addStringOption((opt) => opt.setName("텍스트").setDescription("해시할 문자열").setRequired(true))
      ),

    async execute(interaction: ChatInputCommandInteraction) {
      const sub = interaction.options.getSubcommand();
      if (sub === "운세") {
        const score = ((interaction.user.id.charCodeAt(0) + new Date().getDate() * 17) % 61) + 40;
        const colors = ["인디고 블루", "벚꽃 핑크", "에메랄드 그린", "골드 옐로우", "스카이 화이트"];
        const color = colors[score % colors.length];
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.SORA} 오늘의 운세 (<@${interaction.user.id}>)\n• **행운 지수:** **${score}점 / 100점**\n• **행운의 컬러:** ${color}\n• **한마디:** 오늘은 새로운 시도나 소통에 좋은 에너지가 흐릅니다.`
            ),
          ],
          0x5865f2
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container));
        return;
      }
      if (sub === "타로") {
        const deck = ["THE FOOL (새로운 시작)", "THE MAGICIAN (창조력)", "THE STAR (희망과 영감)", "THE SUN (성공과 기쁨)", "WHEEL OF FORTUNE (행운의 전환)"];
        const picked = [...deck].sort(() => Math.random() - 0.5).slice(0, 3);
        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.KCS} 오늘의 3카드 타로\n• **과거:** ${picked[0]}\n• **현재:** ${picked[1]}\n• **미래:** ${picked[2]}`
            ),
          ],
          0xa855f7
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container));
        return;
      }
      if (sub === "결정장애") {
        const items = interaction.options.getString("후보", true).split(",").map((s) => s.trim()).filter(Boolean);
        const pick = items[Math.floor(Math.random() * items.length)] || "없음";
        await interaction.reply(
          ComponentsV2Builder.formatMessage(
            ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.CHECK} Sora의 선택!\n고민 끝에 **${pick}** 으로 결정했습니다!`)], 0x57f287)
          )
        );
        return;
      }
      if (sub === "닉네임추천") {
        const adj = ["졸린", "코딩하는", "반짝이는", "용감한", "새벽의", "행복한"];
        const noun = ["고양이", "개발자", "여우", "펭귄", "너구리", "별빛"];
        const nick = `${adj[Math.floor(Math.random() * adj.length)]} ${noun[Math.floor(Math.random() * noun.length)]}`;
        await interaction.reply({ content: `추천 닉네임: **${nick}**`, ephemeral: true });
        return;
      }
      if (sub === "초성퀴즈") {
        const q = CHOSUNG_QUIZZES[Math.floor(Math.random() * CHOSUNG_QUIZZES.length)];
        await interaction.reply(
          ComponentsV2Builder.formatMessage(
            ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.HELP} 초성 퀴즈!\n• **문제:** \`${q.q}\`\n• **힌트:** ${q.hint}\n• **정답:** ||${q.a}||`)], 0x5865f2)
          )
        );
        return;
      }
      if (sub === "번역") {
        const text = interaction.options.getString("문장", true);
        const langpair = interaction.options.getString("언어") || "ko|en";
        await interaction.deferReply({ ephemeral: true });
        const res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(langpair)}`);
        const json: any = res.ok ? await res.json() : null;
        const translated = json?.responseData?.translatedText || "번역 결과를 가져올 수 없습니다.";
        await interaction.editReply(
          ComponentsV2Builder.formatMessage(
            ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} 실시간 번역 (${langpair})\n• **원문:** ${text}\n• **번역:** **${translated}**`)], 0x5865f2),
            true
          )
        );
        return;
      }
      if (sub === "단축url") {
        const url = interaction.options.getString("주소", true).trim();
        await interaction.deferReply({ ephemeral: true });
        const res = await fetch(`https://is.gd/create.php?format=simple&url=${encodeURIComponent(url)}`);
        if (!res.ok) {
          await interaction.editReply({ content: "유효한 URL(https://...)을 입력해 주세요." });
          return;
        }
        const shortUrl = await res.text();
        await interaction.editReply(
          ComponentsV2Builder.formatMessage(
            ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SHARE} URL 단축 완료\n• **원본:** ${url}\n• **단축:** ${shortUrl}`)], 0x57f287),
            true
          )
        );
        return;
      }
      if (sub === "비밀번호생성") {
        const len = interaction.options.getInteger("길이") || 16;
        const charset = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*_-+=";
        const bytes = crypto.randomBytes(len);
        let pw = "";
        for (let i = 0; i < len; i++) pw += charset[bytes[i] % charset.length];
        await interaction.reply({ content: `🔐 생성된 보안 비밀번호 (${len}자):\n||\`${pw}\`||`, ephemeral: true });
        return;
      }
      if (sub === "주사위") {
        const sides = interaction.options.getInteger("면수") || 6;
        const count = interaction.options.getInteger("개수") || 1;
        const rolls = Array.from({ length: count }, () => Math.floor(Math.random() * sides) + 1);
        const sum = rolls.reduce((a, b) => a + b, 0);
        await interaction.reply(
          ComponentsV2Builder.formatMessage(
            ComponentsV2Builder.container([ComponentsV2Builder.text(`# 🎲 ${count}d${sides} 주사위 결과\n• **눈금:** ${rolls.map((r) => `\`${r}\``).join(", ")}\n• **합계:** **${sum}**`)], 0x5865f2)
          )
        );
        return;
      }
      if (sub === "동전던지기") {
        const head = Math.random() < 0.5;
        await interaction.reply(
          ComponentsV2Builder.formatMessage(
            ComponentsV2Builder.container([ComponentsV2Builder.text(`# 🪙 동전 던지기\n결과는 **${head ? "앞면 (HEAD)" : "뒷면 (TAIL)"}** 입니다!`)], 0xfee75c)
          )
        );
        return;
      }
      if (sub === "8볼") {
        const q = interaction.options.getString("질문", true);
        const answers = ["확실합니다!", "분명히 그럴 거예요.", "좋은 징조입니다.", "아직은 알 수 없어요.", "나중에 다시 물어보세요.", "별로 좋지 않아 보여요.", "절대 아닐 거예요."];
        const ans = answers[Math.floor(Math.random() * answers.length)];
        await interaction.reply(
          ComponentsV2Builder.formatMessage(
            ComponentsV2Builder.container([ComponentsV2Builder.text(`# 🎱 마법의 8볼\n• **질문:** ${q}\n• **답변:** **${ans}**`)], 0xa855f7)
          )
        );
        return;
      }
      if (sub === "궁합") {
        const n1 = interaction.options.getString("이름1", true);
        const n2 = interaction.options.getString("이름2", true);
        const seed = Array.from(`${n1}:${n2}:${new Date().toISOString().slice(0, 10)}`).reduce((a, c) => a + c.charCodeAt(0), 0);
        const pct = (seed * 37) % 101;
        const bar = "█".repeat(Math.floor(pct / 10)) + "░".repeat(10 - Math.floor(pct / 10));
        await interaction.reply(
          ComponentsV2Builder.formatMessage(
            ComponentsV2Builder.container([ComponentsV2Builder.text(`# 💘 오늘의 궁합\n**${n1}** ❤️ **${n2}**\n• **케미:** **${pct}%** \`[${bar}]\``)], 0xeb459e)
          )
        );
        return;
      }
      if (sub === "랜덤고양이") {
        await interaction.deferReply();
        const res = await fetch("https://api.thecatapi.com/v1/images/search");
        const json: any = res.ok ? await res.json() : [];
        const url = json?.[0]?.url;
        if (!url) {
          await interaction.editReply({ content: "고양이 이미지를 불러오지 못했습니다." });
          return;
        }
        await interaction.editReply(
          ComponentsV2Builder.formatMessage(
            ComponentsV2Builder.container([ComponentsV2Builder.text(`# 🐱 오늘의 랜덤 고양이`), { type: 12, items: [{ media: { url } }] }], 0xfee75c)
          )
        );
        return;
      }
      if (sub === "랜덤강아지") {
        await interaction.deferReply();
        const res = await fetch("https://dog.ceo/api/breeds/image/random");
        const json: any = res.ok ? await res.json() : null;
        const url = json?.message;
        if (!url) {
          await interaction.editReply({ content: "강아지 이미지를 불러오지 못했습니다." });
          return;
        }
        await interaction.editReply(
          ComponentsV2Builder.formatMessage(
            ComponentsV2Builder.container([ComponentsV2Builder.text(`# 🐶 오늘의 랜덤 강아지`), { type: 12, items: [{ media: { url } }] }], 0xfee75c)
          )
        );
        return;
      }
      if (sub === "베이스64") {
        const mode = interaction.options.getString("모드", true);
        const text = interaction.options.getString("텍스트", true);
        const out = mode === "encode" ? Buffer.from(text, "utf8").toString("base64") : Buffer.from(text, "base64").toString("utf8");
        await interaction.reply({ content: `\`\`\`\n${out.slice(0, 1900)}\n\`\`\``, ephemeral: true });
        return;
      }
      if (sub === "해시") {
        const text = interaction.options.getString("텍스트", true);
        const sha256 = crypto.createHash("sha256").update(text).digest("hex");
        const md5 = crypto.createHash("md5").update(text).digest("hex");
        await interaction.reply({ content: `• **SHA-256:** \`${sha256}\`\n• **MD5:** \`${md5}\``, ephemeral: true });
        return;
      }
      const quote = QUOTES[Math.floor(Math.random() * QUOTES.length)];
      await interaction.reply(
        ComponentsV2Builder.formatMessage(
          ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} 오늘의 명언\n> "${quote}"`)], 0x5865f2)
        )
      );
    },
  },

  // 100. /유저통계
  {
    data: new SlashCommandBuilder()
      .setName("유저통계")
      .setDescription("서버 내 메시지 랭킹, 음성 통화 랭킹, 보유 뱃지를 확인합니다.")
      .addSubcommand((sub) => sub.setName("메시지랭킹").setDescription("가장 많은 채팅을 작성한 멤버 TOP 10"))
      .addSubcommand((sub) => sub.setName("음성랭킹").setDescription("음성 채널 활성 참여 TOP 10"))
      .addSubcommand((sub) => sub.setName("내뱃지").setDescription("획득한 글로벌 뱃지를 확인합니다.")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const sub = interaction.options.getSubcommand();
      const data = StorageManager.getGuildData(interaction.guild.id);

      if (sub === "메시지랭킹") {
        const top = Object.entries(data.points)
          .sort((a, b) => (b[1].messageCount || 0) - (a[1].messageCount || 0))
          .slice(0, 10);
        const text = top.length > 0 ? top.map(([uid, r], i) => `${i + 1}. <@${uid}> — **${(r.messageCount || 0).toLocaleString()}회**`).join("\n") : "집계된 기록이 없습니다.";
        await interaction.reply(
          ComponentsV2Builder.formatMessage(ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.KCS} 메시지 활동 TOP 10\n\n${text}`)], 0x5865f2))
        );
        return;
      }
      if (sub === "음성랭킹") {
        const top = Object.entries(data.points)
          .sort((a, b) => (b[1].voiceMinutes || 0) - (a[1].voiceMinutes || 0))
          .slice(0, 10);
        const text = top.length > 0 ? top.map(([uid, r], i) => `${i + 1}. <@${uid}> — **${(r.voiceMinutes || 0).toLocaleString()}분**`).join("\n") : "집계된 기록이 없습니다.";
        await interaction.reply(
          ComponentsV2Builder.formatMessage(ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.KCS} 음성 활동 TOP 10\n\n${text}`)], 0x38bdf8))
        );
        return;
      }
      const profile = UserManager.getUser(interaction.user.id);
      await interaction.reply(
        ComponentsV2Builder.formatMessage(
          ComponentsV2Builder.container([ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SORA} 내 글로벌 뱃지\n• **보유 뱃지:** ${profile.badges.map((b) => `\`${b}\``).join(" ")}`)], 0x5865f2),
          true
        )
      );
    },
  },
];
