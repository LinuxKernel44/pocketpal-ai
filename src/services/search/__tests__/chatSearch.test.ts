import {
  appSearchCall,
  buildSearchQuery,
  isAppSearchCall,
  planWebSearch,
  supportsToolCalls,
  withSearchResults,
} from '../chatSearch';
import {convertToChatMessages} from '../../../utils/chat';
import {assistant, user} from '../../../utils/chat';
import type {AgentToolOutcome, MessageType} from '../../../utils/types';

const found: AgentToolOutcome = {
  callId: 'app_search_1',
  toolName: 'web_search',
  result: {type: 'search', query: 'q', results: [], summary: 'THE RESULTS'},
  responseContent: 'THE RESULTS',
};

describe('supportsToolCalls', () => {
  it('accepts any of the four signals and nothing else', () => {
    expect(supportsToolCalls(undefined)).toBe(false);
    expect(supportsToolCalls({defaultCaps: {tools: false}})).toBe(false);
    expect(supportsToolCalls({defaultCaps: {tools: true}})).toBe(true);
    expect(supportsToolCalls({defaultCaps: {toolCalls: true}})).toBe(true);
    expect(supportsToolCalls({toolUse: true})).toBe(true);
    expect(supportsToolCalls({toolUseCaps: {}})).toBe(true);
  });
});

describe('buildSearchQuery', () => {
  it.each(['Bonjour !', 'merci beaucoup', 'ok', '??', 'ça va ?'])(
    'searches nothing for %p',
    text => {
      expect(buildSearchQuery(text)).toBeNull();
    },
  );

  it('gives a short follow-up the question before it', () => {
    expect(buildSearchQuery('et demain ?', 'météo à Lyon')).toBe(
      'météo à Lyon et demain ?',
    );
  });

  it('keeps a full question on its own, within the length limit', () => {
    expect(
      buildSearchQuery('qui a gagné le prix Nobel de physique ?', 'météo'),
    ).toBe('qui a gagné le prix Nobel de physique ?');
    expect(buildSearchQuery('a '.repeat(300))!.length).toBeLessThanOrEqual(200);
  });
});

describe('planWebSearch', () => {
  const input = {
    canSearch: true,
    modelCallsTools: true,
    toolNames: [] as string[],
    text: 'latest llama.cpp release',
    hasImages: false,
    now: 1,
  };

  it('changes nothing until search is enabled', () => {
    expect(
      planWebSearch({...input, canSearch: false, toolNames: ['calculate']}),
    ).toEqual({toolNames: ['calculate']});
  });

  it('gives a tool-calling model the web tools once', () => {
    expect(
      planWebSearch({...input, toolNames: ['calculate', 'web_search']}),
    ).toEqual({toolNames: ['calculate', 'web_search', 'read_url']});
  });

  it('leaves page reading out of a small context', () => {
    expect(planWebSearch({...input, contextLength: 2048}).toolNames).toEqual([
      'web_search',
    ]);
  });

  it('searches for a model that cannot call tools', () => {
    const plan = planWebSearch({
      ...input,
      modelCallsTools: false,
      toolNames: ['calculate', 'web_search'],
    });

    expect(plan.toolNames).toEqual(['calculate']);
    expect(plan.appSearch?.call).toEqual(
      appSearchCall('latest llama.cpp release', 1),
    );
  });

  it('does not search for a question about a picture', () => {
    expect(
      planWebSearch({...input, modelCallsTools: false, hasImages: true})
        .appSearch,
    ).toBeUndefined();
  });
});

describe('withSearchResults', () => {
  const now = new Date('2026-12-27T10:00:00Z');

  it('adds the results to the last question only', () => {
    const messages = [
      {role: 'user', content: 'first'},
      {role: 'assistant', content: 'a'},
      {role: 'user', content: 'second'},
    ];
    const next = withSearchResults(messages, [found], now);

    expect(next[0]).toBe(messages[0]);
    expect(next[2].content).toMatch(/^second\n\nToday's date is 2026-12-27/);
    expect(next[2].content).toContain('THE RESULTS');
    expect(messages[2].content).toBe('second');
  });

  it('adds a text part to a multi-part question', () => {
    const [next] = withSearchResults(
      [{role: 'user', content: [{type: 'text', text: 'x'}]}],
      [found],
      now,
    );

    expect(next.content).toHaveLength(2);
  });

  it('adds nothing after a failed search', () => {
    const messages = [{role: 'user', content: 'q'}];
    const failed: AgentToolOutcome = {
      ...found,
      result: {type: 'error', summary: 'x', errorMessage: 'x'},
    };

    expect(withSearchResults(messages, [failed], now)).toBe(messages);
  });
});

describe('replaying a chat with a search the app ran', () => {
  it('sends the answer without any tool message', () => {
    const call = appSearchCall('q', 1);
    const turn: MessageType.AssistantTurn = {
      author: assistant,
      createdAt: 2,
      id: '2',
      type: 'assistant_turn',
      steps: [{toolCalls: [call], toolOutcomes: [found]}, {content: 'answer'}],
    };
    const question: MessageType.Text = {
      author: user,
      createdAt: 1,
      id: '1',
      type: 'text',
      text: 'q',
    };

    expect(isAppSearchCall(call)).toBe(true);
    expect(convertToChatMessages([turn, question])).toEqual([
      {role: 'user', content: 'q'},
      {role: 'assistant', content: 'answer'},
    ]);
  });
});
