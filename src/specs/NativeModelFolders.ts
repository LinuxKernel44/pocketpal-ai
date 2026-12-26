import type {TurboModule} from 'react-native';
import {Platform, TurboModuleRegistry} from 'react-native';

export interface PickedFolder {
  uri: string;
  documentId: string;
}

export interface FolderFile {
  relativePath: string;
  documentId: string;
  size: number;
}

export interface FileStat {
  uri: string;
  size: number;
}

export interface OpenedFile {
  handle: string;
  path: string;
  uri: string;
}

export interface Spec extends TurboModule {
  pickFolder(): Promise<PickedFolder | null>;
  getGrantedFolders(): Promise<string[]>;
  releaseFolder(uri: string): Promise<void>;
  listModels(treeUri: string): Promise<FolderFile[]>;
  statFile(path: string): Promise<FileStat | null>;
  openFile(path: string): Promise<OpenedFile>;
  closeFile(handle: string): Promise<void>;
  getFreeSpace(treeUri: string): Promise<number>;
}

// Storage Access Framework folders only exist on Android
export default Platform.OS === 'android'
  ? TurboModuleRegistry.getEnforcing<Spec>('ModelFolders')
  : null;
