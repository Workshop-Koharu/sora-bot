export interface GuildVerificationConfig {
  enabled: boolean;
  channelId?: string;
  methods: Array<"phone" | "email" | "button" | "captcha">;
  roleMappings: Record<string, string>; // method -> roleId
  messageId?: string;
  embedTitle?: string;
  embedDescription?: string;
  embedColor?: string | number;
  embedFooter?: string;
  embedImageUrl?: string;
  embedThumbnailUrl?: string;
  showRoleSummary?: boolean;
  updatedAt: string;
}

export interface VerificationSession {
  id: string; // session ID or sendwich vrf ID
  guildId: string;
  userId: string;
  method: "phone" | "email" | "button" | "captcha";
  status: "pending" | "verified" | "expired" | "cancelled";
  roleId: string;
  code?: string; // for email or captcha
  destination?: string; // for phone
  smsText?: string; // for phone
  createdAt: string;
  expiresAt: string;
}

export interface GuildWelcomeConfig {
  enabled: boolean;
  channelId?: string;
  messageTemplate: string;
  embedTitle?: string;
  embedColor?: string | number;
  embedImageUrl?: string;
}

export interface GuildGoodbyeConfig {
  enabled: boolean;
  channelId?: string;
  messageTemplate: string;
  embedTitle?: string;
  embedColor?: string | number;
  embedImageUrl?: string;
}

export interface GuildAutoRoleConfig {
  id: string;
  roleId: string;
  roleName: string;
  target: "all" | "human" | "bot";
  createdAt: string;
}

export interface GuildAutoMessageConfig {
  id: string;
  channelId: string;
  intervalMinutes: number;
  content: string;
  enabled: boolean;
  lastSentAt?: string;
}

export interface GuildTicketConfig {
  enabled: boolean;
  channelId?: string; // panel channel
  categoryId?: string; // tickets category
  supportRoleId?: string;
  logChannelId?: string; // transcript/log channel
  maxOpenPerUser?: number;
  autoCloseHours?: number;
  welcomeMessage?: string;
  preOpenModal?: boolean;
  confirmClose?: boolean;
  allowReopen?: boolean;
  embedTitle?: string;
  embedDescription?: string;
  embedColor?: string | number;
  embedFooter?: string;
  embedImageUrl?: string;
  categories: Array<{
    id: string;
    label: string;
    description: string;
    emoji?: string;
    mentionRoleId?: string;
  }>;
}

export interface TicketSession {
  id: string;
  guildId: string;
  channelId: string;
  userId: string;
  category: string;
  status: "open" | "closed" | "claimed";
  claimedBy?: string;
  createdAt: string;
  closedAt?: string;
}

export interface WarningRecord {
  id: string;
  guildId: string;
  userId: string;
  moderatorId: string;
  reason: string;
  createdAt: string;
  active: boolean;
}

export interface ModerationAuditRecord {
  id: string;
  guildId: string;
  type: "warn" | "warn_remove" | "timeout" | "timeout_remove" | "kick" | "ban" | "unban" | "channel_lock" | "channel_unlock" | "channel_delete";
  targetId: string;
  moderatorId: string;
  reason?: string;
  createdAt: string;
}

export interface WikiDocument {
  id: string;
  guildId: string;
  slug: string;
  title: string;
  content: string;
  category: string;
  tags: string[];
  icon?: string;
  coverColor?: string;
  coverUrl?: string;
  parentId?: string;
  status?: "draft" | "review" | "published";
  starred?: boolean;
  locked?: boolean;
  archived?: boolean;
  isPublic?: boolean;
  version: number;
  authorId: string;
  createdAt: string;
  updatedAt: string;
  links: string[]; // target slugs
  backlinks: string[]; // referencing slugs
  history: Array<{
    version: number;
    editorId: string;
    updatedAt: string;
    summary: string;
    titleSnapshot?: string;
    contentSnapshot?: string;
  }>;
}

export interface UserPointRecord {
  guildId: string;
  userId: string;
  points: number;
  bankPoints?: number;
  xp?: number;
  level?: number;
  messageCount?: number;
  voiceMinutes?: number;
  lastXpAt?: string;
  lastWorkAt?: string;
  birthday?: string; // MM-DD
  lastAttendanceDate?: string;
  attendanceStreak: number;
  inventory: Array<{
    itemId: string;
    itemName: string;
    acquiredAt: string;
  }>;
}

export type LogEventType =
  | "messageDelete"
  | "messageUpdate"
  | "messageBulkDelete"
  | "memberJoin"
  | "memberLeave"
  | "memberUpdate"
  | "memberRoleUpdate"
  | "voiceState"
  | "channelUpdate"
  | "roleUpdate"
  | "moderation"
  | "verification"
  | "ticket"
  | "serverUpdate"
  | "inviteUpdate"
  | "webhookUpdate"
  | "levelUp"
  | "economy";

export interface GuildLoggingConfig {
  enabled: boolean;
  channels: Partial<Record<LogEventType, string>>;
}

export interface GuildLevelingConfig {
  enabled: boolean;
  announcementChannelId?: string;
  boosterMultiplier: number;
  cooldownSeconds: number;
  roleRewards: Array<{ level: number; roleId: string }>;
  channelMultipliers: Record<string, number>;
}

export interface GuildAntiRaidConfig {
  enabled: boolean;
  minAccountAgeDays: number;
  raidJoinThreshold: number;
  raidWindowSeconds: number;
  blockShortUrls: boolean;
  blockInvites: boolean;
  profanityFilter: boolean;
  regexBlacklist: string[];
  ghostPingLog: boolean;
  quarantineRoleId?: string;
}

export interface GuildEconomyConfig {
  coinName: string;
  coinSymbol: string;
  dailyReward: number;
  workCooldownMinutes: number;
}

export interface GuildHelpConfig {
  title: string;
  description: string;
  supportUrl: string;
}

export interface WikiCategory {
  name: string;
  parent?: string;
}

export interface OperationalHistoryRecord {
  id: string;
  type: string;
  actorId: string;
  targetId?: string;
  summary: string;
  createdAt: string;
}

export interface ShopItem {
  id: string;
  guildId: string;
  name: string;
  price: number;
  description: string;
  roleId?: string;
  stock?: number;
}

export interface CommandStatsRecord {
  commandName: string;
  totalCalls: number;
  successCalls: number;
  failCalls: number;
  avgDurationMs: number;
  lastUsedAt: string;
}

export interface GuildDataStore {
  guildId: string;
  verification: GuildVerificationConfig;
  welcome: GuildWelcomeConfig;
  goodbye: GuildGoodbyeConfig;
  autoRoles: GuildAutoRoleConfig[];
  autoMessages: GuildAutoMessageConfig[];
  tickets: GuildTicketConfig;
  ticketSessions: TicketSession[];
  warnings: WarningRecord[];
  moderationAudit: ModerationAuditRecord[];
  wikiDocuments: WikiDocument[];
  wikiCategories: WikiCategory[];
  points: Record<string, UserPointRecord>; // userId -> data
  shopItems: ShopItem[];
  verificationSessions: VerificationSession[];
  logging: GuildLoggingConfig;
  leveling: GuildLevelingConfig;
  antiRaid: GuildAntiRaidConfig;
  economy: GuildEconomyConfig;
  helpConfig: GuildHelpConfig;
  operationalHistory: OperationalHistoryRecord[];
  affinityCounts: Record<string, number>; // "userA_userB" -> interaction count
  voiceHub?: {
    enabled: boolean;
    lobbyChannelId?: string;
    categoryId?: string;
    nameTemplate: string;
  };
  confessionChannelId?: string;
  rolePanels?: Array<{
    id: string;
    channelId: string;
    title: string;
    roleIds: string[];
  }>;
  backups?: Array<{
    id: string;
    createdBy: string;
    createdAt: string;
    channelCount: number;
    roleCount: number;
    snapshot: any;
  }>;
  questProgress?: Record<string, { date: string; claimed: boolean }>;
  autoResponders?: Array<{
    id: string;
    keyword: string;
    matchType: "contains" | "exact";
    response: string;
    enabled: boolean;
  }>;
  scheduledAnnouncements?: Array<{
    id: string;
    channelId: string;
    title: string;
    content: string;
    sendAt: string;
    sent: boolean;
  }>;
  bannedWords?: string[];
  bannedWordAction?: "delete" | "warn" | "timeout";
}
