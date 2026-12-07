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

  // /발로란트상점 (Valorant API + Riot Storefront + HenrikDev 실시간 연동)
  {
    data: new SlashCommandBuilder()
      .setName("발로란트상점")
      .setDescription("실시간 발로란트 API 기반 상점·번들·스킨검색·요원정보·전적을 조회합니다.")
      .addSubcommand((sub) =>
        sub
          .setName("일일상점")
          .setDescription("오늘의 스킨 로테이션(Riot 토큰 입력 시 본인 실상점)을 조회합니다.")
          .addStringOption((opt) => opt.setName("puuid").setDescription("Riot PUUID (본인 실상점 조회 시)"))
          .addStringOption((opt) => opt.setName("액세스토큰").setDescription("Riot Access Token (Bearer)"))
          .addStringOption((opt) => opt.setName("엔타이틀먼트").setDescription("Riot Entitlements JWT"))
          .addStringOption((opt) =>
            opt
              .setName("리전")
              .setDescription("서버 리전 (기본: kr)")
              .addChoices(
                { name: "한국 (kr)", value: "kr" },
                { name: "아시아태평양 (ap)", value: "ap" },
                { name: "북미 (na)", value: "na" },
                { name: "유럽 (eu)", value: "eu" }
              )
          )
      )
      .addSubcommand((sub) =>
        sub
          .setName("스킨검색")
          .setDescription("Valorant-API에서 실제 스킨 이름·등급·이미지를 검색합니다.")
          .addStringOption((opt) => opt.setName("검색어").setDescription("예: 반달, 쿠로나미, 프라임, 팬텀").setRequired(true))
      )
      .addSubcommand((sub) =>
        sub
          .setName("번들")
          .setDescription("Valorant-API에서 최신/인기 스킨 번들을 조회합니다.")
          .addStringOption((opt) => opt.setName("검색어").setDescription("번들명 필터 (선택)"))
      )
      .addSubcommand((sub) =>
        sub
          .setName("요원정보")
          .setDescription("Valorant-API에서 요원 스킬과 역할을 조회합니다.")
          .addStringOption((opt) => opt.setName("요원명").setDescription("예: 제트, 레이나, 오멘, 클로브").setRequired(true))
      )
      .addSubcommand((sub) =>
        sub
          .setName("전적")
          .setDescription("Riot ID(닉네임#태그)로 실시간 발로란트 랭크와 MMR을 조회합니다.")
          .addStringOption((opt) => opt.setName("닉네임").setDescription("Riot 닉네임").setRequired(true))
          .addStringOption((opt) => opt.setName("태그").setDescription("Riot 태그 (# 제외)").setRequired(true))
      ),
    async execute(interaction: ChatInputCommandInteraction) {
      const sub = interaction.options.getSubcommand();
      await interaction.deferReply({ ephemeral: true });

      const TIER_VP: Record<string, string> = {
        "12683d76-48d7-84a3-4e09-6985794f0445": "875 VP (Select)",
        "0cebb8be-46d7-c12a-d306-e9907bfc5a25": "1,275 VP (Deluxe)",
        "60bca009-4182-7998-dee7-b8a2558dc369": "1,775 VP (Premium)",
        "e046854e-406c-37f4-6607-19a9ba8426fc": "2,175 VP (Exclusive)",
        "411e4a55-4e59-7757-41f0-86a53f101bb5": "2,475 VP (Ultra)",
      };

      try {
        if (sub === "일일상점") {
          const puuid = interaction.options.getString("puuid")?.trim();
          const accessToken = interaction.options.getString("액세스토큰")?.trim();
          const entitlements = interaction.options.getString("엔타이틀먼트")?.trim();
          const region = interaction.options.getString("리전") || "kr";

          const skinsRes = await fetch("https://valorant-api.com/v1/weapons/skins?language=ko-KR");
          const skinsJson: any = await skinsRes.json();
          const allSkins: any[] = Array.isArray(skinsJson?.data) ? skinsJson.data : [];

          if (puuid && accessToken && entitlements) {
            const storeRes = await fetch(`https://pd.${region}.a.pvp.net/store/v3/storefront/${puuid}`, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${accessToken}`,
                "X-Riot-Entitlements-JWT": entitlements,
                "X-Riot-ClientPlatform": "ew0KCSJwbGF0Zm9ybVR5cGUiOiAiUEMiLA0KCSJwbGF0Zm9ybU9TIjogIldpbmRvd3MiLA0KCSJwbGF0Zm9ybU9TVmVyc2lvbiI6ICIxMC4wLjE5MDQyLjEuMjU2LjY0Yml0IiwNCgkicGxhdGZvcm1DaGlwc2V0IjogIlVua25vd24iDQp9",
                "X-Riot-ClientVersion": "release-09.08-shipping-7-2854572",
                "Content-Type": "application/json",
              },
              body: "{}",
            });
            if (!storeRes.ok) {
              throw new Error(`Riot 상점 API 오류 (${storeRes.status}): 토큰 또는 PUUID를 확인해 주세요.`);
            }
            const storeData: any = await storeRes.json();
            const offerIds: string[] = storeData?.SkinsPanelLayout?.SingleItemOffers || [];
            const remainSec: number = storeData?.SkinsPanelLayout?.SingleItemOffersRemainingDurationInSeconds || 0;
            const remainH = Math.floor(remainSec / 3600);
            const remainM = Math.floor((remainSec % 3600) / 60);

            const matched = offerIds.map((oid) => {
              const found = allSkins.find((s) => s.levels?.some((lv: any) => lv.uuid === oid));
              const vp = found?.contentTierUuid ? TIER_VP[found.contentTierUuid] || "VP 미상" : "VP 미상";
              return {
                name: found?.displayName || oid,
                vp,
                icon: found?.displayIcon || found?.levels?.[0]?.displayIcon || "",
              };
            });

            const children: any[] = [
              ComponentsV2Builder.text(
                `# ${EMOJI_STRINGS.SORA} 실시간 Riot 개인 일일 상점\n• **리전:** \`${region.toUpperCase()}\` | **남은 시간:** ${remainH}시간 ${remainM}분\n\n` +
                  matched.map((m, i) => `${i + 1}. **${m.name}** — ${m.vp}`).join("\n")
              ),
            ];
            const mediaItems = matched.filter((m) => m.icon).slice(0, 4).map((m) => ({ media: { url: m.icon } }));
            if (mediaItems.length > 0) children.push({ type: 12, items: mediaItems });

            await interaction.editReply(ComponentsV2Builder.formatMessage(ComponentsV2Builder.container(children, 0xed4245), true));
            return;
          }

          // Live Valorant-API daily rotation (premium+ skins from live API)
          const premiumSkins = allSkins.filter(
            (s) => s.contentTierUuid && TIER_VP[s.contentTierUuid] && s.displayIcon && !s.displayName.includes("기본")
          );
          const daySeed = new Date().toISOString().slice(0, 10);
          const picked: any[] = [];
          const seedNum = Array.from(interaction.user.id + daySeed).reduce((a, c) => a + c.charCodeAt(0), 0);
          for (let i = 0; i < 4 && premiumSkins.length > 0; i++) {
            const idx = (seedNum + i * 7919) % premiumSkins.length;
            picked.push(premiumSkins[idx]);
          }

          const children: any[] = [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.SORA} 발로란트 일일 상점 (Valorant-API 실시간 DB)\n• **날짜:** ${daySeed} | **대상:** <@${interaction.user.id}>\n• **참고:** 본인 실상점 조회는 \`puuid\`, \`액세스토큰\`, \`엔타이틀먼트\` 옵션을 함께 입력하세요.\n\n` +
                picked.map((s, i) => `${i + 1}. **${s.displayName}** — ${TIER_VP[s.contentTierUuid] || "스킨"}`).join("\n")
            ),
          ];
          const mediaItems = picked.filter((s) => s.displayIcon).slice(0, 4).map((s) => ({ media: { url: s.displayIcon } }));
          if (mediaItems.length > 0) children.push({ type: 12, items: mediaItems });

          await interaction.editReply(ComponentsV2Builder.formatMessage(ComponentsV2Builder.container(children, 0xed4245), true));
          return;
        }

        if (sub === "스킨검색") {
          const query = interaction.options.getString("검색어", true).trim().toLowerCase();
          const res = await fetch("https://valorant-api.com/v1/weapons/skins?language=ko-KR");
          const json: any = await res.json();
          const matches = (json?.data || [])
            .filter((s: any) => s.displayName?.toLowerCase().includes(query) && s.displayIcon)
            .slice(0, 8);

          if (matches.length === 0) {
            await interaction.editReply({ content: `'${query}'와 일치하는 스킨을 찾지 못했습니다.` });
            return;
          }
          const children: any[] = [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.SORA} 발로란트 스킨 검색: '${query}'\n` +
                matches.map((s: any, i: number) => `${i + 1}. **${s.displayName}** — ${TIER_VP[s.contentTierUuid] || "일반/배틀패스"}`).join("\n")
            ),
          ];
          const imgs = matches.slice(0, 4).map((s: any) => ({ media: { url: s.displayIcon } }));
          if (imgs.length > 0) children.push({ type: 12, items: imgs });
          await interaction.editReply(ComponentsV2Builder.formatMessage(ComponentsV2Builder.container(children, 0xed4245), true));
          return;
        }

        if (sub === "번들") {
          const query = (interaction.options.getString("검색어") || "").trim().toLowerCase();
          const res = await fetch("https://valorant-api.com/v1/bundles?language=ko-KR");
          const json: any = await res.json();
          const list = (json?.data || []).filter((b: any) => b.displayIcon);
          const filtered = query ? list.filter((b: any) => b.displayName?.toLowerCase().includes(query)) : list.slice(-5).reverse();
          const picks = filtered.slice(0, 4);
          if (picks.length === 0) {
            await interaction.editReply({ content: "조건에 맞는 번들이 없습니다." });
            return;
          }
          const children: any[] = [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.SORA} 발로란트 번들 목록 (Valorant-API)\n` +
                picks.map((b: any, i: number) => `${i + 1}. **${b.displayName}**${b.extraDescription ? ` — ${b.extraDescription}` : ""}`).join("\n")
            ),
            { type: 12, items: picks.map((b: any) => ({ media: { url: b.displayIcon } })) },
          ];
          await interaction.editReply(ComponentsV2Builder.formatMessage(ComponentsV2Builder.container(children, 0xed4245), true));
          return;
        }

        if (sub === "요원정보") {
          const name = interaction.options.getString("요원명", true).trim().toLowerCase();
          const res = await fetch("https://valorant-api.com/v1/agents?isPlayableCharacter=true&language=ko-KR");
          const json: any = await res.json();
          const agent = (json?.data || []).find((a: any) => a.displayName?.toLowerCase().includes(name));
          if (!agent) {
            await interaction.editReply({ content: `'${name}' 요원을 찾을 수 없습니다.` });
            return;
          }
          const abilities = (agent.abilities || [])
            .filter((ab: any) => ab.displayName)
            .map((ab: any) => `• **${ab.slot} - ${ab.displayName}:** ${(ab.description || "").slice(0, 90)}`)
            .join("\n");
          const children: any[] = [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.SORA} 요원 정보: ${agent.displayName}\n• **역할군:** ${agent.role?.displayName || "미상"}\n• **소개:** ${agent.description}\n\n### 스킬\n${abilities}`
            ),
          ];
          if (agent.fullPortrait || agent.displayIcon) {
            children.push({ type: 12, items: [{ media: { url: agent.fullPortrait || agent.displayIcon } }] });
          }
          await interaction.editReply(ComponentsV2Builder.formatMessage(ComponentsV2Builder.container(children, 0xed4245), true));
          return;
        }

        if (sub === "전적") {
          const name = interaction.options.getString("닉네임", true).trim();
          const tag = interaction.options.getString("태그", true).trim().replace(/^#/, "");
          const headers: Record<string, string> = {};
          if (process.env.HENRIK_API_KEY) headers.Authorization = process.env.HENRIK_API_KEY;

          const accRes = await fetch(`https://api.henrikdev.xyz/valorant/v1/account/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`, { headers });
          if (!accRes.ok) {
            throw new Error(`전적 API 조회 실패 (${accRes.status}): Riot ID 또는 API 키(HENRIK_API_KEY)를 확인하세요.`);
          }
          const accJson: any = await accRes.json();
          const acc = accJson?.data;
          const region = acc?.region || "kr";
          const mmrRes = await fetch(`https://api.henrikdev.xyz/valorant/v2/mmr/${region}/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`, { headers });
          const mmrJson: any = mmrRes.ok ? await mmrRes.json() : null;
          const cur = mmrJson?.data?.current_data;

          const children: any[] = [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.SORA} 발로란트 전적: ${acc?.name}#${acc?.tag}\n` +
                `• **리전:** \`${region.toUpperCase()}\` | **계정 레벨:** Lv.${acc?.account_level ?? "-"}\n` +
                `• **현재 티어:** **${cur?.currenttierpatched || "언랭크"}** (${cur?.ranking_in_tier ?? 0} RR)\n` +
                `• **최고 티어:** ${mmrJson?.data?.highest_rank?.patched_tier || "-"} (${mmrJson?.data?.highest_rank?.season || "-"})`
            ),
          ];
          if (acc?.card?.wide || acc?.card?.small) {
            children.push({ type: 12, items: [{ media: { url: acc.card.wide || acc.card.small } }] });
          }
          await interaction.editReply(ComponentsV2Builder.formatMessage(ComponentsV2Builder.container(children, 0xed4245), true));
          return;
        }
      } catch (err: any) {
        await interaction.editReply({ content: `발로란트 API 오류: ${err.message}` });
      }
    },
  },
];

