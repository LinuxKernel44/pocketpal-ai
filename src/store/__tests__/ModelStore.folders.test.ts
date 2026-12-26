import {runInAction} from 'mobx';
import * as RNFS from '@dr.pogodin/react-native-fs';

import * as modelFolders from '../../services/modelFolders';
import {ModelOrigin, ModelType} from '../../utils/types';
import {modelStore} from '../ModelStore';
import {modelFolderStore} from '../ModelFolderStore';

jest.mock('../../services/modelFolders', () => ({
  modelFoldersSupported: () => true,
  getGrantedFolders: jest.fn(),
  listModels: jest.fn(),
  fileExistsInFolder: jest.fn(),
  releaseFolder: jest.fn(),
  folderFreeSpace: jest.fn(),
  statModelFile: jest.fn(),
  withModelFiles: jest.fn(async (paths, use) =>
    use(paths.map((path: string) => ({nativePath: path, readPath: path}))),
  ),
}));

const TREE = 'content://provider/tree/primary%3AModels';
const native = modelFolders as jest.Mocked<typeof modelFolders>;

const listing = (...paths: string[]) =>
  paths.map(relativePath => ({
    relativePath,
    size: 10,
    documentId: `primary:Models/${relativePath}`,
  }));

const folderModels = () =>
  modelStore.models.filter(m => m.origin === ModelOrigin.LOCAL);

describe('ModelStore model folders', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    native.getGrantedFolders.mockResolvedValue([TREE]);
    native.fileExistsInFolder.mockResolvedValue(true);
    runInAction(() => {
      modelStore.models = [];
      modelFolderStore.folders = [{uri: TREE, label: 'Models'}];
      modelFolderStore.downloadFolderUri = TREE;
      modelFolderStore.ignoredPaths = [];
    });
  });

  it('adds the models of a granted folder where they are', async () => {
    native.listModels.mockResolvedValue(
      listing('llm/a.gguf', 'llm/mmproj-F16.gguf'),
    );

    await modelStore.syncModelFolders();

    const [llm, projector] = folderModels();
    expect(llm).toMatchObject({
      fullPath: `${TREE}#llm/a.gguf`,
      isDownloaded: true,
      supportsMultimodal: true,
      defaultProjectionModel: projector.id,
    });
    expect(projector.modelType).toBe(ModelType.PROJECTION);
    expect(RNFS.copyFile).not.toHaveBeenCalled();
  });

  it('keeps a model and its settings across scans', async () => {
    native.listModels.mockResolvedValue(listing('a.gguf'));
    await modelStore.syncModelFolders();
    const {id} = folderModels()[0];
    modelStore.updateModelName(id, 'Renamed');

    await modelStore.syncModelFolders();

    expect(folderModels()).toHaveLength(1);
    expect(folderModels()[0]).toMatchObject({id, name: 'Renamed'});
  });

  it('drops a model whose file is gone', async () => {
    native.listModels.mockResolvedValueOnce(listing('a.gguf'));
    await modelStore.syncModelFolders();
    native.listModels.mockResolvedValue([]);

    await modelStore.syncModelFolders();

    expect(folderModels()).toEqual([]);
  });

  it('keeps the models of a folder that cannot be read', async () => {
    native.listModels.mockResolvedValueOnce(listing('a.gguf'));
    await modelStore.syncModelFolders();
    native.listModels.mockRejectedValue(new Error('card removed'));

    await modelStore.syncModelFolders();

    expect(folderModels()).toHaveLength(1);
    expect(modelFolderStore.unreachable).toEqual([TREE]);
  });

  it('removes from the list without deleting the file', async () => {
    native.listModels.mockResolvedValue(listing('a.gguf'));
    await modelStore.syncModelFolders();

    await modelStore.deleteModel(folderModels()[0]);
    await modelStore.syncModelFolders();

    expect(folderModels()).toEqual([]);
    expect(RNFS.unlink).not.toHaveBeenCalled();
    expect(modelStore.removedFolderModelCount).toBe(1);

    await modelStore.restoreRemovedFolderModels();
    expect(folderModels()).toHaveLength(1);
  });

  it('keeps a folder projector when its only model is removed', async () => {
    native.listModels.mockResolvedValue(
      listing('llm/a.gguf', 'llm/mmproj-F16.gguf'),
    );
    await modelStore.syncModelFolders();

    await modelStore.deleteModel(folderModels()[0]);

    expect(folderModels().map(m => m.modelType)).toEqual([
      ModelType.PROJECTION,
    ]);
  });

  it('forgets downloads of a folder that was taken away', async () => {
    runInAction(() => {
      modelStore.models = [
        {
          id: 'a/repo/m.gguf',
          origin: ModelOrigin.HF,
          author: 'a',
          repo: 'repo',
          filename: 'm.gguf',
          safPath: `${TREE}#a/repo/m.gguf`,
          isDownloaded: true,
        } as any,
      ];
      modelFolderStore.folders = [];
      modelFolderStore.downloadFolderUri = undefined;
    });
    (RNFS.exists as jest.Mock).mockResolvedValue(false);

    await modelStore.syncModelFolders();

    expect(modelStore.models[0].isDownloaded).toBe(false);
  });

  it('places a new download in the download folder', async () => {
    (RNFS.exists as jest.Mock).mockResolvedValue(false);
    const path = await modelStore.getModelFullPath({
      id: 'bartowski/repo/m.gguf',
      origin: ModelOrigin.HF,
      author: 'bartowski',
      repo: 'repo',
      filename: 'm.gguf',
    } as any);

    expect(path).toBe(`${TREE}#bartowski/repo/m.gguf`);
  });

  it('leaves a model already inside the app where it is', async () => {
    (RNFS.exists as jest.Mock).mockResolvedValue(true);
    const path = await modelStore.getModelFullPath({
      id: 'bartowski/repo/m.gguf',
      origin: ModelOrigin.HF,
      author: 'bartowski',
      repo: 'repo',
      filename: 'm.gguf',
    } as any);

    expect(path.startsWith(RNFS.DocumentDirectoryPath)).toBe(true);
  });
});
