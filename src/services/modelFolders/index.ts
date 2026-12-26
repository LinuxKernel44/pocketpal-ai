import NativeModelFolders from '../../specs/NativeModelFolders';
import {isSafPath, splitSafPath} from '../../utils/safPath';

export const modelFoldersSupported = (): boolean => !!NativeModelFolders;

const native = () => {
  if (!NativeModelFolders) {
    throw new Error('Model folders are only available on Android');
  }
  return NativeModelFolders;
};

export const pickFolder = () => native().pickFolder();
export const getGrantedFolders = () => native().getGrantedFolders();
export const releaseFolder = (uri: string) => native().releaseFolder(uri);
export const listModels = (treeUri: string) => native().listModels(treeUri);
export const statModelFile = (path: string) => native().statFile(path);

export const fileExistsInFolder = async (path: string): Promise<boolean> =>
  !!(await statModelFile(path));

/** Free bytes behind the folder holding `path`, or undefined when unknown. */
export const folderFreeSpace = async (
  path: string,
): Promise<number | undefined> => {
  const free = await native().getFreeSpace(splitSafPath(path).treeUri);
  return free >= 0 ? free : undefined;
};

export interface ModelFile {
  /** What llama.cpp can open. */
  nativePath: string;
  /** What RNFS can read. */
  readPath: string;
}

/**
 * Calls `run` with paths the native side can open. A file of a granted folder is
 * only open for the duration of the call: llama.cpp keeps its own descriptor
 * for whatever it needs afterwards.
 */
export async function withModelFiles<T>(
  paths: (string | undefined)[],
  run: (files: (ModelFile | undefined)[]) => Promise<T>,
): Promise<T> {
  const handles: string[] = [];
  try {
    const files: (ModelFile | undefined)[] = [];
    for (const path of paths) {
      if (path === undefined) {
        files.push(undefined);
      } else if (!isSafPath(path)) {
        files.push({nativePath: path, readPath: path});
      } else {
        const opened = await native().openFile(path);
        handles.push(opened.handle);
        files.push({nativePath: opened.path, readPath: opened.uri});
      }
    }
    return await run(files);
  } finally {
    for (const handle of handles) {
      await native()
        .closeFile(handle)
        .catch(error =>
          console.warn('[modelFolders] could not close a file:', error),
        );
    }
  }
}
