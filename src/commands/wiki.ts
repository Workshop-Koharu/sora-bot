import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  ButtonStyle,
} from "discord.js";
import { ComponentsV2Builder } from "../components-v2/builder.js";
import { WikiService } from "../services/wiki.js";
import { StorageManager } from "../database/storage.js";
import { EMOJI_STRINGS } from "../constants/emojis.js";

export function buildWikiListContainer(guildId: string, categoryFilter: string, page: number) {
  const data = StorageManager.getGuildData(guildId);
  const activeDocs = data.wikiDocuments.filter((d) => !d.archived);
  const docs =
    categoryFilter && categoryFilter !== "all"
      ? activeDocs.filter((d) => d.category.toLowerCase() === categoryFilter.toLowerCase())
      : activeDocs;

  const perPage = 6;
  const totalPages = Math.max(1, Math.ceil(docs.length / perPage));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const slice = docs.slice((safePage - 1) * perPage, safePage * perPage);

  const lines =
    slice.length > 0
      ? slice.map(
          (d, i) =>
            `${(safePage - 1) * perPage + i + 1}. ${d.starred ? "⭐ " : ""}${d.icon || "📄"} **${d.title}** (\`${d.slug}\`) — v${d.version} | \`${d.status || "published"}\` | 분류: \`${d.category}\` | 갱신: <t:${Math.floor(new Date(d.updatedAt).getTime() / 1000)}:R>`
        )
      : ["조건에 맞는 독스(위키) 문서가 없습니다. 웹 워크스페이스에서도 작성할 수 있습니다."];

  const categories = Array.from(new Set(["all", ...activeDocs.map((d) => d.category)])).slice(0, 25);

  return ComponentsV2Builder.container(
    [
      ComponentsV2Builder.text(
        `# ${EMOJI_STRINGS.KCS} Sora 독스 (Notion 워크스페이스)\n• **분류:** \`${categoryFilter || "all"}\` | **페이지:** ${safePage} / ${totalPages} (총 ${docs.length}개)\n• **웹 노션 에디터:** https://sora.koharu.live/docs?guild=${guildId}\n\n${lines.join("\n")}`
      ),
      ComponentsV2Builder.separator(true, 1),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.stringSelect(
          "wiki_list_filter",
          categories.map((c) => ({
            label: c === "all" ? "전체 분류" : c,
            value: c,
            default: (categoryFilter || "all") === c,
          })),
          "분류 필터 선택"
        )
      ),
      ComponentsV2Builder.actionRow(
        ComponentsV2Builder.emojiButton("PREV", `wiki_page_${encodeURIComponent(categoryFilter || "all")}_${Math.max(1, safePage - 1)}`, {
          disabled: safePage <= 1,
        }),
        ComponentsV2Builder.emojiButton("NEXT", `wiki_page_${encodeURIComponent(categoryFilter || "all")}_${Math.min(totalPages, safePage + 1)}`, {
          disabled: safePage >= totalPages,
        }),
        ComponentsV2Builder.emojiButton("RELOAD", `wiki_page_${encodeURIComponent(categoryFilter || "all")}_${safePage}`)
      ),
    ],
    0x5865f2
  );
}

export const wikiCommands = [
  // 31. /위키문서작성 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("위키문서작성")
      .setDescription("새 위키 문서를 작성하고 고유 식별자, 생성자, 버전을 저장합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) => opt.setName("슬러그").setDescription("고유 식별자 (영문/한글)").setRequired(true))
      .addStringOption((opt) => opt.setName("제목").setDescription("문서 제목").setRequired(true))
      .addStringOption((opt) => opt.setName("내용").setDescription("문서 본문 (Markdown)").setRequired(true))
      .addStringOption((opt) => opt.setName("분류").setDescription("분류 (기본: 일반)"))
      .addStringOption((opt) => opt.setName("태그").setDescription("쉼표(,) 구분 태그"))
      .addStringOption((opt) => opt.setName("아이콘").setDescription("이모지 아이콘 (예: 📘, ⚡, 🛡️)"))
      .addStringOption((opt) => opt.setName("상위문서").setDescription("하위 페이지로 넣을 상위 문서 슬러그"))
      .addStringOption((opt) =>
        opt
          .setName("상태")
          .setDescription("문서 상태")
          .addChoices(
            { name: "게시됨 (published)", value: "published" },
            { name: "검토중 (review)", value: "review" },
            { name: "초안 (draft)", value: "draft" }
          )
      ),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const slug = interaction.options.getString("슬러그", true).trim();
      const title = interaction.options.getString("제목", true).trim();
      const content = interaction.options.getString("내용", true).trim();
      const category = interaction.options.getString("분류")?.trim() || "일반";
      const tagsRaw = interaction.options.getString("태그") || "";
      const tags = Array.from(new Set(tagsRaw.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean)));
      const icon = interaction.options.getString("아이콘")?.trim() || "📄";
      const parentSlug = interaction.options.getString("상위문서")?.trim();
      const status = (interaction.options.getString("상태") as "draft" | "review" | "published") || "published";

      if (!slug || !title || !content) {
        await interaction.reply({ content: "슬러그, 제목, 내용은 필수 입력 항목입니다.", ephemeral: true });
        return;
      }

      try {
        const parentDoc = parentSlug ? WikiService.getDocument(interaction.guild.id, parentSlug) : undefined;
        const doc = WikiService.createDocument(interaction.guild.id, interaction.user.id, slug, title, content, category, tags, {
          icon,
          parentId: parentDoc?.id || "",
          status,
        });
        StorageManager.recordOperation(interaction.guild.id, "wiki_create", interaction.user.id, `독스 작성: ${doc.slug}`, doc.id);

        const container = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.CHECK} 독스(Notion) 문서 작성 완료\n• **문서:** ${doc.icon} **${doc.title}** (\`${doc.slug}\`)\n• **상태:** \`${doc.status}\` | **버전:** v${doc.version}\n• **웹 에디터:** https://sora.koharu.live/docs?guild=${interaction.guild.id}&doc=${doc.slug}`
            ),
          ],
          0x57f287
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
      } catch (err: any) {
        await interaction.reply({ content: `작성 실패: ${err.message}`, ephemeral: true });
      }
    },
  },

  // 32. /위키문서편집 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("위키문서편집")
      .setDescription("기존 문서를 편집하며 버전 충돌을 감지하고 변경 이력을 남깁니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) => opt.setName("슬러그").setDescription("문서 슬러그").setRequired(true))
      .addStringOption((opt) => opt.setName("새내용").setDescription("새 본문 내용").setRequired(true))
      .addStringOption((opt) => opt.setName("새제목").setDescription("새 제목 (선택)"))
      .addIntegerOption((opt) => opt.setName("기준버전").setDescription("충돌 방지용 현재 버전 번호"))
      .addStringOption((opt) => opt.setName("수정사유").setDescription("수정 요약")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const slug = interaction.options.getString("슬러그", true);
      const newContent = interaction.options.getString("새내용", true);
      const newTitle = interaction.options.getString("새제목") || undefined;
      const expectedVer = interaction.options.getInteger("기준버전");
      const summary = interaction.options.getString("수정사유") || "문서 편집";

      const existing = WikiService.getDocument(interaction.guild.id, slug);
      if (!existing) {
        await interaction.reply({ content: `슬러그 \`${slug}\` 문서를 찾을 수 없습니다.`, ephemeral: true });
        return;
      }

      if (expectedVer !== null && expectedVer !== existing.version) {
        const conflict = ComponentsV2Builder.container(
          [
            ComponentsV2Builder.text(
              `# ${EMOJI_STRINGS.EXCLAMATION} 편집 충돌 감지!\n입력하신 기준 버전(**v${expectedVer}**)과 현재 최신 버전(**v${existing.version}**)이 일치하지 않습니다.\n최신 내용을 먼저 확인한 뒤 다시 편집해 주세요.`
            ),
          ],
          0xed4245
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(conflict, true));
        return;
      }

      const updated = WikiService.updateDocument(
        interaction.guild.id,
        interaction.user.id,
        slug,
        newTitle,
        newContent,
        undefined,
        undefined,
        summary
      );
      StorageManager.recordOperation(interaction.guild.id, "wiki_edit", interaction.user.id, `위키 편집: ${updated.slug} (v${updated.version})`, updated.id);

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.CHECK} 위키 문서 편집 완료\n• **슬러그:** \`${updated.slug}\`\n• **버전 갱신:** v${updated.version - 1} → **v${updated.version}**\n• **변경 요약:** ${summary}`
          ),
        ],
        0x57f287
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 33. /위키문서검색
  {
    data: new SlashCommandBuilder()
      .setName("위키문서검색")
      .setDescription("키워드, 분류, 태그 조건을 조합해 위키 문서를 검색합니다.")
      .addStringOption((opt) => opt.setName("검색어").setDescription("제목/본문 검색어"))
      .addStringOption((opt) => opt.setName("분류").setDescription("분류 필터"))
      .addStringOption((opt) => opt.setName("태그").setDescription("태그 필터")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const query = interaction.options.getString("검색어") || "";
      const category = interaction.options.getString("분류") || undefined;
      const tag = interaction.options.getString("태그") || undefined;

      const results = WikiService.searchDocuments(interaction.guild.id, query, category, tag);
      const lines =
        results.length > 0
          ? results.slice(0, 8).map((d, i) => `${i + 1}. **${d.title}** (\`${d.slug}\`) — \`${d.category}\` | v${d.version}`)
          : ["검색 조건과 일치하는 문서가 없습니다."];

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SEARCH} 위키 검색 결과 (${results.length}건)\n• **조건:** 검색어=\`${query || "없음"}\`, 분류=\`${category || "전체"}\`, 태그=\`${tag || "전체"}\`\n\n${lines.join("\n")}`
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },

  // 34. /위키문서목록
  {
    data: new SlashCommandBuilder()
      .setName("위키문서목록")
      .setDescription("등록된 위키 문서를 분류 필터와 페이지네이션으로 열람합니다.")
      .addStringOption((opt) => opt.setName("분류").setDescription("특정 분류만 필터링")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const cat = interaction.options.getString("분류") || "all";
      const container = buildWikiListContainer(interaction.guild.id, cat, 1);
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },

  // 35. /위키문서이동 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("위키문서이동")
      .setDescription("문서의 분류 또는 슬러그를 참조 관계 손실 없이 트랜잭션으로 이동합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) => opt.setName("슬러그").setDescription("이동할 문서 슬러그").setRequired(true))
      .addStringOption((opt) => opt.setName("새분류").setDescription("이동할 대상 분류").setRequired(true)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const slug = interaction.options.getString("슬러그", true);
      const newCategory = interaction.options.getString("새분류", true).trim();
      const doc = WikiService.getDocument(interaction.guild.id, slug);
      if (!doc) {
        await interaction.reply({ content: `문서 \`${slug}\` 를 찾을 수 없습니다.`, ephemeral: true });
        return;
      }

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SETTINGS} 위키 문서 이동 미리보기\n• **대상 문서:** ${doc.title} (\`${doc.slug}\`)\n• **현재 분류:** \`${doc.category}\`\n• **이동할 분류:** \`${newCategory}\`\n• **연결된 참조/역참조:** ${doc.links.length}개 / ${doc.backlinks.length}개 (모두 유지됨)\n\n확인을 누르면 트랜잭션 단위로 이동을 완료합니다.`
          ),
          ComponentsV2Builder.separator(true, 1),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.emojiButton("CHECK", `confirm_wiki_move_${doc.slug}_${encodeURIComponent(newCategory)}`, {
              style: ButtonStyle.Primary,
            }),
            ComponentsV2Builder.emojiButton("CANCEL", "cancel_action")
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 36. /위키문서분류
  {
    data: new SlashCommandBuilder()
      .setName("위키문서분류")
      .setDescription("위키 분류 체계(상위/하위)를 조회하거나 추가/삭제합니다.")
      .addStringOption((opt) =>
        opt
          .setName("동작")
          .setDescription("목록 / 추가 / 삭제")
          .setRequired(true)
          .addChoices({ name: "목록 조회", value: "list" }, { name: "분류 추가", value: "add" }, { name: "분류 삭제", value: "delete" })
      )
      .addStringOption((opt) => opt.setName("분류명").setDescription("대상 분류 이름"))
      .addStringOption((opt) => opt.setName("상위분류").setDescription("상위 분류 이름 (추가 시)")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const action = interaction.options.getString("동작", true);
      const name = interaction.options.getString("분류명")?.trim();
      const parent = interaction.options.getString("상위분류")?.trim();
      const data = StorageManager.getGuildData(interaction.guild.id);
      if (!data.wikiCategories) data.wikiCategories = [{ name: "일반" }];

      if (action === "list") {
        const text = data.wikiCategories
          .map((c) => {
            const count = data.wikiDocuments.filter((d) => d.category === c.name).length;
            return `• **${c.name}**${c.parent ? ` (상위: \`${c.parent}\`)` : ""} — 문서 ${count}개`;
          })
          .join("\n");
        const container = ComponentsV2Builder.container(
          [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.FILTER} 위키 분류 체계\n\n${text || "등록된 분류가 없습니다."}`)],
          0x5865f2
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
        return;
      }

      if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "분류 편집은 관리자만 가능합니다.", ephemeral: true });
        return;
      }
      if (!name) {
        await interaction.reply({ content: "분류명을 입력해 주세요.", ephemeral: true });
        return;
      }

      if (action === "add") {
        if (parent && parent === name) {
          await interaction.reply({ content: "자기 자신을 상위 분류로 지정할 수 없습니다.", ephemeral: true });
          return;
        }
        if (parent && !data.wikiCategories.some((c) => c.name === parent)) {
          await interaction.reply({ content: `상위 분류 \`${parent}\` 이(가) 존재하지 않습니다.`, ephemeral: true });
          return;
        }
        if (data.wikiCategories.some((c) => c.name === name)) {
          await interaction.reply({ content: `이미 존재하는 분류입니다: \`${name}\``, ephemeral: true });
          return;
        }
        data.wikiCategories.push({ name, parent });
        StorageManager.saveGuildData(data);
        await interaction.reply({ content: `분류 \`${name}\` 이(가) 추가되었습니다.`, ephemeral: true });
        return;
      }

      if (action === "delete") {
        const linkedDocs = data.wikiDocuments.filter((d) => d.category === name);
        if (linkedDocs.length > 0) {
          const alternatives = data.wikiCategories.filter((c) => c.name !== name);
          if (alternatives.length === 0) {
            await interaction.reply({ content: "문서가 남아있는 마지막 분류는 삭제할 수 없습니다.", ephemeral: true });
            return;
          }
          const container = ComponentsV2Builder.container(
            [
              ComponentsV2Builder.text(
                `# ${EMOJI_STRINGS.EXCLAMATION} 분류 삭제 전 대체 분류 선택\n\`${name}\` 분류에 **${linkedDocs.length}개**의 문서가 속해 있습니다.\n문서들을 이동시킬 대체 분류를 선택하면 안전하게 분류가 삭제됩니다.`
              ),
              ComponentsV2Builder.separator(true, 1),
              ComponentsV2Builder.actionRow(
                ComponentsV2Builder.stringSelect(
                  `wiki_cat_replace_${encodeURIComponent(name)}`,
                  alternatives.slice(0, 25).map((c) => ({ label: c.name, value: c.name })),
                  "문서를 이동할 대체 분류 선택"
                )
              ),
            ],
            0xfee75c
          );
          await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
          return;
        }

        data.wikiCategories = data.wikiCategories.filter((c) => c.name !== name);
        StorageManager.saveGuildData(data);
        await interaction.reply({ content: `분류 \`${name}\` 이(가) 삭제되었습니다.`, ephemeral: true });
      }
    },
  },

  // 37. /위키문서태그
  {
    data: new SlashCommandBuilder()
      .setName("위키문서태그")
      .setDescription("정규화된 태그별 사용 빈도와 연결된 위키 문서를 조회합니다.")
      .addStringOption((opt) => opt.setName("태그").setDescription("조회할 특정 태그 (미입력 시 전체 빈도)")),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const rawTag = interaction.options.getString("태그");
      const normTag = rawTag ? rawTag.trim().toLowerCase().replace(/\s+/g, "-") : null;
      const data = StorageManager.getGuildData(interaction.guild.id);

      if (normTag) {
        const docs = data.wikiDocuments.filter((d) => d.tags.includes(normTag));
        const lines = docs.length > 0 ? docs.map((d) => `• **${d.title}** (\`${d.slug}\`)`) : ["해당 태그가 연결된 문서가 없습니다."];
        const container = ComponentsV2Builder.container(
          [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.SEARCH} 태그 \`#${normTag}\` 연결 문서 (${docs.length}건)\n\n${lines.join("\n")}`)],
          0x5865f2
        );
        await interaction.reply(ComponentsV2Builder.formatMessage(container));
        return;
      }

      const freq: Record<string, number> = {};
      for (const doc of data.wikiDocuments) {
        for (const t of doc.tags) {
          const clean = t.trim().toLowerCase();
          if (clean) freq[clean] = (freq[clean] || 0) + 1;
        }
      }
      const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]);
      const lines = sorted.length > 0 ? sorted.slice(0, 20).map(([t, c]) => `• \`#${t}\` — **${c}회**`) : ["등록된 태그가 없습니다."];

      const container = ComponentsV2Builder.container(
        [ComponentsV2Builder.text(`# ${EMOJI_STRINGS.FILTER} 위키 태그 사용 빈도\n\n${lines.join("\n")}`)],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },

  // 38. /위키문서연결 (!!)
  {
    data: new SlashCommandBuilder()
      .setName("위키문서연결")
      .setDescription("두 위키 문서를 연결하며 자기 자신/순환 참조 및 접근 권한을 검증합니다. (운영진 전용)")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addStringOption((opt) => opt.setName("원본슬러그").setDescription("출발 문서 슬러그").setRequired(true))
      .addStringOption((opt) => opt.setName("대상슬러그").setDescription("연결할 문서 슬러그").setRequired(true)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "운영진 권한이 필요합니다.", ephemeral: true });
        return;
      }

      const src = interaction.options.getString("원본슬러그", true);
      const dst = interaction.options.getString("대상슬러그", true);
      const res = WikiService.linkDocuments(interaction.guild.id, src, dst);

      if (!res.success) {
        await interaction.reply({ content: `연결 차단: ${res.error}`, ephemeral: true });
        return;
      }

      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.CHECK} 위키 문서 연결 완료\n\`${src}\` ──▶ \`${dst}\` 관계가 안전하게 연결되었습니다.`
          ),
        ],
        0x57f287
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container, true));
    },
  },

  // 39. /위키문서링크
  {
    data: new SlashCommandBuilder()
      .setName("위키문서링크")
      .setDescription("문서의 영구 링크 및 본문 요약을 제공합니다.")
      .addStringOption((opt) => opt.setName("슬러그").setDescription("문서 슬러그").setRequired(true)),

    async execute(interaction: ChatInputCommandInteraction) {
      if (!interaction.guild) return;
      const slug = interaction.options.getString("슬러그", true);
      const doc = WikiService.getDocument(interaction.guild.id, slug);
      const isAdmin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);

      // Hide existence of private/non-existent items uniformly for unauthorized users
      if (!doc || ((doc as any).isPrivate && !isAdmin)) {
        await interaction.reply({ content: "요청하신 문서를 찾을 수 없거나 열람 권한이 없습니다.", ephemeral: true });
        return;
      }

      const permaLink = `https://sora.koharu.live/wiki/${interaction.guild.id}/${doc.slug}`;
      const container = ComponentsV2Builder.container(
        [
          ComponentsV2Builder.text(
            `# ${EMOJI_STRINGS.SHARE} ${doc.title}\n• **고유 식별자:** \`${doc.id}\` | **버전:** v${doc.version}\n• **영구 링크:** \`${permaLink}\`\n\n${doc.content.slice(0, 600)}`
          ),
          ComponentsV2Builder.actionRow(
            ComponentsV2Builder.linkButton("웹에서 열기", permaLink)
          ),
        ],
        0x5865f2
      );
      await interaction.reply(ComponentsV2Builder.formatMessage(container));
    },
  },
];
