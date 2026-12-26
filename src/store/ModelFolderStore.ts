import AsyncStorage from '@react-native-async-storage/async-storage';
import {makeAutoObservable, runInAction} from 'mobx';
import {makePersistable} from 'mobx-persist-store';

import {folderLabel, isSafPath, splitSafPath} from '../utils/safPath';
import * as modelFolders from '../services/modelFolders';

export interface ModelFolder {
  uri: string;
  label: string;
}

class ModelFolderStore {
  folders: ModelFolder[] = [];
  /** The folder new downloads are written to. */
  downloadFolderUri: string | undefined = undefined;
  /** Files the user removed from the list; a scan must not bring them back. */
  ignoredPaths: string[] = [];
  /** Folders whose last scan failed. Runtime only. */
  unreachable: string[] = [];

  ready: Promise<void>;

  constructor() {
    makeAutoObservable(this, {ready: false});
    this.ready = Promise.resolve(
      makePersistable(this, {
        name: 'ModelFolderStore',
        properties: ['folders', 'downloadFolderUri', 'ignoredPaths'],
        storage: AsyncStorage,
      }),
    ).then(() => {});
  }

  /** Whether `path` is inside a folder that is still granted by the user. */
  holds(path: string): boolean {
    if (!isSafPath(path)) {
      return false;
    }
    const {treeUri} = splitSafPath(path);
    return this.folders.some(folder => folder.uri === treeUri);
  }

  addFolder = async (): Promise<ModelFolder | undefined> => {
    const picked = await modelFolders.pickFolder();
    if (!picked) {
      return undefined;
    }
    const folder = {uri: picked.uri, label: folderLabel(picked.documentId)};
    runInAction(() => {
      if (!this.folders.some(other => other.uri === folder.uri)) {
        this.folders.push(folder);
      }
      this.downloadFolderUri ??= folder.uri;
      this.unreachable = this.unreachable.filter(uri => uri !== folder.uri);
    });
    return folder;
  };

  removeFolder = async (uri: string) => {
    await modelFolders.releaseFolder(uri);
    runInAction(() => {
      this.folders = this.folders.filter(folder => folder.uri !== uri);
      if (this.downloadFolderUri === uri) {
        this.downloadFolderUri = this.folders[0]?.uri;
      }
      this.ignoredPaths = this.ignoredPaths.filter(
        path => splitSafPath(path).treeUri !== uri,
      );
    });
  };

  setDownloadFolder = (uri: string) => {
    this.downloadFolderUri = uri;
  };

  ignore = (path: string) => {
    if (!this.ignoredPaths.includes(path)) {
      this.ignoredPaths.push(path);
    }
  };

  clearIgnored = () => {
    this.ignoredPaths = [];
  };

  setUnreachable = (uris: string[]) => {
    this.unreachable = uris;
  };
}

export const modelFolderStore = new ModelFolderStore();
