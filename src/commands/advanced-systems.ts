import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ChannelType,
  TextChannel,
} from "discord.js";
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

  // 98. /보안관리 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("보안관리")
      .setDescription("서버 전체 긴급 잠금/해제 및 보안 건강 점수(100점)를 진단합니다. (관리자 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addSubcommand((sub) => sub.setName("전체잠금").setDescription("서버 내 모든 텍스트 채널 채팅을 긴급 잠금합니다."))
      .addSubcommand((sub) => sub.setName("전체해제").setDescription("잠긴 텍스트 채널들의 채팅 권한을 복구합니다."))
      .addSubcommand((sub) => sub.setName("건강점수").setDescription("현재 서버 보안 설정의 건강 점수와 개선점을 진단합니다."))
      .addSubcommand((sub) => sub.setName("웹훅점검").setDescription("서버 내 등록된 모든 웹훅 목록을 스캔합니다.")),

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
      }
    },
  },

  // 99. /커뮤니티
  {
    data: new SlashCommandBuilder()
      .setName("커뮤니티")
      .setDescription("오늘의 운세, 타로, 결정장애 해결, 닉네임 추천, 초성퀴즈, 명언을 즐깁니다.")
      .addSubcommand((sub) => sub.setName("운세").setDescription("오늘의 행운 지수와 한마디 운세를 확인합니다."))
      .addSubcommand((sub) => sub.setName("타로").setDescription("3장의 타로 카드로 오늘의 흐름을 점칩니다."))
      .addSubcommand((sub) =>
        sub.setName("결정장애").setDescription("고민되는 선택지 중 하나를 골라줍니다.").addStringOption((opt) => opt.setName("후보").setDescription("쉼표(,)로 구분된 선택지").setRequired(true))
      )
      .addSubcommand((sub) => sub.setName("닉네임추천").setDescription("재미있는 랜덤 닉네임을 추천합니다."))
      .addSubcommand((sub) => sub.setName("초성퀴즈").setDescription("랜덤 초성 퀴즈를 출제합니다."))
      .addSubcommand((sub) => sub.setName("명언").setDescription("개발자/커뮤니티 동기부여 명언을 출력합니다.")),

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
