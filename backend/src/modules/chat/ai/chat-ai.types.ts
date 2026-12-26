export type ChatAiHistoryRole = "CUSTOMER" | "BOT" | "AGENT";

export interface ChatAiHistoryMessage {
  role: ChatAiHistoryRole;
  content: string;
}

export interface ChatAiAttachmentInput {
  name: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  /** Base64-encoded bytes retrieved from private attachment storage. */
  data: string;
}

export interface ChatAiGenerateInput {
  message: string;
  history: ChatAiHistoryMessage[];
  knowledgeContext: string;
  attachments?: ChatAiAttachmentInput[];
}

export interface ChatAiHandoffRecommendation {
  recommended: boolean;
  reason: string | null;
}

export interface ChatAiTokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export class ChatAiProviderResponseError extends Error {
  constructor(
    message: string,
    readonly usage: ChatAiTokenUsage,
  ) {
    super(message);
    this.name = "ChatAiProviderResponseError";
  }
}

export interface ChatAiGenerateResult {
  reply: string;
  resolutionLikely?: boolean;
  handoff: ChatAiHandoffRecommendation;
  usage: ChatAiTokenUsage;
}

export interface ChatAiProvider {
  readonly name: string;
  readonly model: string;

  generateReply(
    input: ChatAiGenerateInput,
  ): Promise<ChatAiGenerateResult>;
  generateHandoverSummary?(input: { transcript: ChatAiHistoryMessage[]; orderContext?: string }): Promise<string>;
}