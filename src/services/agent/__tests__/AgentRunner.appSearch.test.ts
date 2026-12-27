import {runAgent} from '../AgentRunner';
import type {AgentEvent, AgentRunOptions} from '../AgentRunner.types';
import {appSearchCall} from '../../search/chatSearch';
import type {
  ApiCompletionParams,
  CompletionEngine,
  CompletionResult,
} from '../../../utils/completionTypes';
import type {TalentEngine} from '../../talents/types';

const search: TalentEngine = {
  name: 'web_search',
  execute: async ({query}) => ({
    type: 'search',
    query,
    results: [],
    summary: 'THE RESULTS',
  }),
  toToolDefinition: () => ({
    type: 'function',
    function: {name: 'web_search', description: '', parameters: {}},
  }),
};

const answer = {text: 'ok', content: 'ok'} as CompletionResult;

const params = (extra: object = {}) =>
  ({
    messages: [{role: 'user', content: 'question'}],
    ...extra,
  }) as unknown as ApiCompletionParams;

const run = async (
  completion: jest.Mock,
  options: Partial<AgentRunOptions>,
): Promise<AgentEvent[]> => {
  const events: AgentEvent[] = [];
  for await (const event of runAgent({
    engine: {completion} as unknown as CompletionEngine,
    initialParams: params(),
    allowedTalentNames: [],
    talentLookup: name => (name === 'web_search' ? search : undefined),
    triggerMarkers: [],
    messageId: 'm',
    ...options,
  })) {
    events.push(event);
  }
  return events;
};

const types = (events: AgentEvent[]) => events.map(e => e.type);
const sent = (completion: jest.Mock, i = 0) =>
  completion.mock.calls[i][0].messages;

describe('runAgent with a search the app runs itself', () => {
  const appSearch = {call: appSearchCall('question', 1)};

  it('searches first, as its own step, and hands over the results', async () => {
    const completion = jest.fn().mockResolvedValue(answer);

    const events = await run(completion, {appSearch});

    expect(types(events)).toEqual([
      'run_started',
      'step_started',
      'step_finished',
      'tool_call_started',
      'tool_call_finished',
      'step_started',
      'step_finished',
      'run_finished',
    ]);
    expect(completion).toHaveBeenCalledTimes(1);
    expect(sent(completion)).toHaveLength(1);
    expect(sent(completion)[0].content).toContain('THE RESULTS');
  });

  it('retries without tools when a server refuses them', async () => {
    const completion = jest
      .fn()
      .mockRejectedValueOnce(new Error('model does not support tools'))
      .mockResolvedValue(answer);
    const fallback = jest.fn(() => ({initialParams: params(), appSearch}));

    const events = await run(completion, {
      initialParams: params({tools: [search.toToolDefinition()]}),
      toolsRejectedFallback: fallback,
    });

    expect(types(events)).toEqual([
      'run_started',
      // The refused turn's step is the one the search fills.
      'step_started',
      'step_finished',
      'tool_call_started',
      'tool_call_finished',
      'step_started',
      'step_finished',
      'run_finished',
    ]);
    expect(completion.mock.calls[1][0].tools).toBeUndefined();
    expect(sent(completion, 1)[0].content).toContain('THE RESULTS');
  });

  it('reuses the open step when the retry has nothing to search', async () => {
    const completion = jest
      .fn()
      .mockRejectedValueOnce(new Error('tools are not supported'))
      .mockResolvedValue(answer);

    const events = await run(completion, {
      toolsRejectedFallback: () => ({initialParams: params()}),
    });

    expect(types(events)).toEqual([
      'run_started',
      'step_started',
      'step_finished',
      'run_finished',
    ]);
  });

  it('does not retry an unrelated failure', async () => {
    const completion = jest.fn().mockRejectedValue(new Error('network down'));
    const fallback = jest.fn(() => ({initialParams: params()}));

    const events = await run(completion, {toolsRejectedFallback: fallback});

    expect(fallback).not.toHaveBeenCalled();
    expect(types(events)).toContain('run_failed');
  });

  it('retries only once', async () => {
    const completion = jest.fn().mockRejectedValue(new Error('tool error'));

    const events = await run(completion, {
      toolsRejectedFallback: () => ({initialParams: params()}),
    });

    expect(completion).toHaveBeenCalledTimes(2);
    expect(types(events)).toContain('run_failed');
  });
});
