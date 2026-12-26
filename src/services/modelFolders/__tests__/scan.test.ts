import {pairProjections, toFolderModels} from '../scan';
import {folderLabel, joinSafPath, splitSafPath} from '../../../utils/safPath';

const TREE = 'content://provider/tree/primary%3AModels';

const files = (...names: (string | [string, number])[]) =>
  names.map(entry => {
    const [relativePath, size] = Array.isArray(entry) ? entry : [entry, 10];
    return {relativePath, size, documentId: `primary:Models/${relativePath}`};
  });

const pairsOf = (...names: string[]) => {
  const pairs = pairProjections(toFolderModels(TREE, files(...names)));
  return Object.fromEntries(
    [...pairs].map(([llm, pair]) => [
      splitSafPath(llm).relativePath,
      pair.projections.map(path => splitSafPath(path).relativePath),
    ]),
  );
};

describe('toFolderModels', () => {
  it('keeps the folder and relative path of each model', () => {
    const [model] = toFolderModels(TREE, files(['a/b/Model-Q4_0.gguf', 42]));

    expect(model).toMatchObject({
      path: joinSafPath(TREE, 'a/b/Model-Q4_0.gguf'),
      directory: joinSafPath(TREE, 'a/b/'),
      filename: 'Model-Q4_0.gguf',
      size: 42,
      isProjection: false,
    });
  });

  it('lists a split model once, with the size of all its parts', () => {
    const models = toFolderModels(
      TREE,
      files(['m-00001-of-00002.gguf', 5], ['m-00002-of-00002.gguf', 7]),
    );

    expect(models.map(m => [m.filename, m.size])).toEqual([
      ['m-00001-of-00002.gguf', 12],
    ]);
  });

  it('skips a split model with a missing part', () => {
    expect(toFolderModels(TREE, files('m-00001-of-00002.gguf'))).toEqual([]);
  });
});

describe('pairProjections', () => {
  it('pairs the only model of a folder with its projector', () => {
    expect(pairsOf('v/gemma-Q4_0.gguf', 'v/mmproj-F16.gguf')).toEqual({
      'v/gemma-Q4_0.gguf': ['v/mmproj-F16.gguf'],
    });
  });

  it('matches by name when several models share a folder', () => {
    expect(
      pairsOf(
        'SmolVLM-500M-Q8_0.gguf',
        'mmproj-SmolVLM-500M-f16.gguf',
        'qwen-7b-Q4_K_M.gguf',
      ),
    ).toEqual({
      'SmolVLM-500M-Q8_0.gguf': ['mmproj-SmolVLM-500M-f16.gguf'],
    });
  });

  it('leaves unrelated models without vision', () => {
    expect(pairsOf('a.gguf', 'b.gguf', 'mmproj-F16.gguf')).toEqual({});
  });

  it('does not reach into another folder', () => {
    expect(pairsOf('a/model.gguf', 'b/mmproj-F16.gguf')).toEqual({});
  });
});

describe('folderLabel', () => {
  it('shows the path on the device and keeps the name of other volumes', () => {
    expect(folderLabel('primary:AI/Models')).toBe('AI/Models');
    expect(folderLabel('1A2B-3C4D:Models')).toBe('1A2B-3C4D/Models');
  });
});
