class MockModelFolderStore {
  folders: {uri: string; label: string}[] = [];
  downloadFolderUri: string | undefined = undefined;
  ignoredPaths: string[] = [];
  unreachable: string[] = [];
  addFolder = jest.fn().mockResolvedValue(undefined);
  removeFolder = jest.fn().mockResolvedValue(undefined);
  setDownloadFolder = jest.fn();
}

export const mockModelFolderStore = new MockModelFolderStore();
