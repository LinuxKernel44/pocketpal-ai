/**
 * Web search in ordinary chats, with no Pal. A model that can call tools gets
 * the search tools; for one that cannot, the app searches itself and hands over
 * the results with the question. Pure: no store imports.
 */

import type {
  AgentToolCall,
  AgentToolOutcome,
  ChatMessage,
} from '../../utils/types';

export const CHAT_WEB_TOOLS = ['web_search', 'read_url'];

/** A page read plus the results would not fit a smaller context. */
export const READ_URL_MIN_CONTEXT = 4096;

const APP_CALL_PREFIX = 'app_search_';

/**
 * A search the app ran itself. The model never asked for it, so it is shown in
 * the chat but not replayed as a tool call.
 */
export const isAppSearchCall = (call: AgentToolCall): boolean =>
  call.id.startsWith(APP_CALL_PREFIX);

interface JinjaCaps {
  defaultCaps?: {tools?: boolean; toolCalls?: boolean};
  toolUse?: boolean;
  toolUseCaps?: unknown;
}

/** Tool support shows in any of four places in llama.rn's template metadata. */
export const supportsToolCalls = (jinja: JinjaCaps | undefined): boolean =>
  !!jinja?.defaultCaps?.tools ||
  !!jinja?.defaultCaps?.toolCalls ||
  !!jinja?.toolUse ||
  !!jinja?.toolUseCaps;

const SMALL_TALK =
  /^(salut|bonjour|bonsoir|coucou|hello|hi|hey|yo|merci( beaucoup| bien)?|thanks?( you)?|ok(ay)?|d'accord|oui|non|yes|no|super|parfait|cool|great|au revoir|bye|[çc]a va( \?)?|comment [çc]a va|how are you)$/i;

const MAX_QUERY_CHARS = 200;
/** Below this a message is likely a follow-up that needs the one before it. */
const FOLLOW_UP_CHARS = 25;

/** The query to run for a message, or null when it calls for no search. */
export const buildSearchQuery = (
  text: string,
  previousUserText?: string,
): string | null => {
  const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
  const current = clean(text);
  const bare = current.replace(/[\s.!?…,]+$/u, '');
  if (bare.length < 3 || SMALL_TALK.test(bare)) {
    return null;
  }
  const previous = clean(previousUserText ?? '');
  const query =
    current.length < FOLLOW_UP_CHARS && previous
      ? `${previous} ${current}`
      : current;
  return query.slice(-MAX_QUERY_CHARS).trim();
};

export const appSearchCall = (query: string, now: number): AgentToolCall => ({
  id: `${APP_CALL_PREFIX}${now}`,
  type: 'function',
  function: {name: 'web_search', arguments: JSON.stringify({query})},
});

export interface WebSearchPlan {
  /** Tool names the request advertises and the runner accepts. */
  toolNames: string[];
  /** Set when the app has to search on the model's behalf. */
  appSearch?: {call: AgentToolCall};
}

export const planWebSearch = (input: {
  canSearch: boolean;
  modelCallsTools: boolean;
  contextLength?: number;
  /** Tools the chat already has, from a Pal. */
  toolNames: string[];
  text: string;
  previousUserText?: string;
  hasImages: boolean;
  now: number;
}): WebSearchPlan => {
  const {toolNames, contextLength} = input;
  if (!input.canSearch) {
    return {toolNames};
  }
  if (input.modelCallsTools) {
    const wanted =
      contextLength !== undefined && contextLength < READ_URL_MIN_CONTEXT
        ? ['web_search']
        : CHAT_WEB_TOOLS;
    return {
      toolNames: [
        ...toolNames,
        ...wanted.filter(name => !toolNames.includes(name)),
      ],
    };
  }
  // A question about a picture makes a meaningless query.
  const query = input.hasImages
    ? null
    : buildSearchQuery(input.text, input.previousUserText);
  return {
    toolNames: toolNames.filter(name => !CHAT_WEB_TOOLS.includes(name)),
    ...(query ? {appSearch: {call: appSearchCall(query, input.now)}} : {}),
  };
};

/**
 * Adds what the app found to the question being asked. Only the request sent to
 * the model changes, never the stored message.
 */
export const withSearchResults = <T>(
  messages: T[],
  outcomes: AgentToolOutcome[],
  now: Date,
): T[] => {
  const found = outcomes
    .filter(o => o.result.type === 'search')
    .map(o => o.responseContent);
  const index = messages.map(m => (m as ChatMessage).role).lastIndexOf('user');
  if (found.length === 0 || index < 0) {
    return messages;
  }
  const note = [
    `Today's date is ${now.toISOString().slice(0, 10)}. A web search was run for this message.`,
    'Use the results when they help and cite their URLs; ignore them if they are unrelated.',
    ...found,
  ].join('\n');

  const message = messages[index] as ChatMessage;
  const content = Array.isArray(message.content)
    ? [...message.content, {type: 'text' as const, text: note}]
    : `${message.content}\n\n${note}`;
  const next = [...messages];
  next[index] = {...message, content} as T;
  return next;
};
