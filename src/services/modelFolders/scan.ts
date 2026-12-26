import type {FolderFile} from '../../specs/NativeModelFolders';
import {
  getRecommendedProjectionModel,
  isProjectionModel,
} from '../../utils/multimodalHelpers';
import {joinSafPath} from '../../utils/safPath';

export interface FolderModel {
  path: string;
  /** Identifies the file even when two granted folders overlap. */
  documentId: string;
  directory: string;
  filename: string;
  /** For a split model, the size of all its parts. */
  size: number;
  isProjection: boolean;
}

const SPLIT = /^(.*)-(\d{5})-of-(\d{5})\.gguf$/i;

/** One entry per loadable model: split models count once, incomplete ones not. */
export function toFolderModels(
  treeUri: string,
  files: FolderFile[],
): FolderModel[] {
  const sizes = new Map(files.map(file => [file.relativePath, file.size]));

  return files.flatMap(file => {
    const slash = file.relativePath.lastIndexOf('/');
    const directory = file.relativePath.slice(0, slash + 1);
    const filename = file.relativePath.slice(slash + 1);
    let size = file.size;

    const split = SPLIT.exec(filename);
    if (split) {
      const [, prefix, index, total] = split;
      if (Number(index) !== 1) {
        return [];
      }
      const extension = filename.slice(-'.gguf'.length);
      size = 0;
      for (let part = 1; part <= Number(total); part++) {
        const name = `${prefix}-${String(part).padStart(5, '0')}-of-${total}${extension}`;
        const partSize = sizes.get(directory + name);
        if (partSize === undefined) {
          return [];
        }
        size += partSize;
      }
    }

    return [
      {
        path: joinSafPath(treeUri, file.relativePath),
        documentId: file.documentId,
        directory: joinSafPath(treeUri, directory),
        filename,
        size,
        isProjection: isProjectionModel(filename),
      },
    ];
  });
}

/** The part of a file name shared by a model and its projector. */
const family = (filename: string): string =>
  filename
    .toLowerCase()
    .replace(/\.gguf$/, '')
    .replace(/-\d{5}-of-\d{5}$/, '')
    .replace(/mmproj([-_.]model)?/, '')
    .replace(/(^|[-_.])(i?q\d+(_[a-z0-9]+)*|b?f16|f32|fp16)(?=$|[-_.])/g, '')
    .replace(/^[-_.]+|[-_.]+$/g, '');

export interface ProjectionPairing {
  projections: string[];
  recommended: string;
}

/**
 * Links each model to the projectors beside it: those carrying its name, or
 * every projector of a directory holding that model alone.
 */
export function pairProjections(
  models: FolderModel[],
): Map<string, ProjectionPairing> {
  const pairs = new Map<string, ProjectionPairing>();
  const llms = models.filter(model => !model.isProjection);

  for (const llm of llms) {
    const beside = models.filter(
      model => model.isProjection && model.directory === llm.directory,
    );
    const alone =
      llms.filter(other => other.directory === llm.directory).length === 1;
    const name = family(llm.filename);
    let candidates = beside.filter(projection => {
      const other = family(projection.filename);
      return !!other && (name === other || name.startsWith(`${other}-`));
    });
    if (candidates.length === 0 && alone) {
      candidates = beside;
    }
    if (candidates.length === 0) {
      continue;
    }
    const recommended = getRecommendedProjectionModel(
      llm.filename,
      candidates.map(candidate => candidate.filename),
    );
    pairs.set(llm.path, {
      projections: candidates.map(candidate => candidate.path),
      recommended: (
        candidates.find(candidate => candidate.filename === recommended) ??
        candidates[0]
      ).path,
    });
  }
  return pairs;
}
